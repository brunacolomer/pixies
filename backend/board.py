import math
import random

TILE_SPACING = 1.7
MIN_TILE_DISTANCE = 1.45
EDGE_CLEARANCE = 0.85


def generate_board(
    player_ids: list[str],
    branch_length: int = 10,
    *,
    intersection_density: float = 0.85,
    overlap_probability: float = 0.8,
    min_segment_length: int = 2,
    max_segment_length: int = 6,
    max_branches: int = 5,
    branching_probability: float = 0.75,
    route_length_variation: float = 0.65,
    seed: int | None = None,
) -> dict:
    """Build a planar graph of irregular junctions and locally rejoining routes.

    Coordinates are final display units, not grid cells. branch_length controls
    the main route's spans (at least six); segment lengths count their intermediate
    tiles. Local detours have independent lengths. A seed reproduces the full graph.
    """
    if not player_ids:
        raise ValueError('At least one player is required.')
    if len(set(player_ids)) != len(player_ids):
        raise ValueError('Player IDs must be unique.')
    if type(branch_length) is not int or branch_length < 1:
        raise ValueError('Branch length must be a positive integer.')
    for name, value in (
        ('intersection_density', intersection_density),
        ('overlap_probability', overlap_probability),
        ('branching_probability', branching_probability),
        ('route_length_variation', route_length_variation),
    ):
        if not isinstance(value, (int, float)) or not 0 <= value <= 1:
            raise ValueError(f'{name} must be between 0 and 1.')
    if (type(min_segment_length) is not int or type(max_segment_length) is not int
            or not 2 <= min_segment_length <= max_segment_length):
        raise ValueError('Segment lengths must be integers with 2 <= min <= max.')

    if type(max_branches) is not int or max_branches < 2:
        raise ValueError('max_branches must be an integer of at least 2.')
    if seed is not None and type(seed) is not int:
        raise ValueError('seed must be an integer or None.')

    rng = random.Random(seed)
    points, kinds, edges, degrees = [], [], [], []
    starts = {}

    def add_tile(point, kind='normal'):
        points.append(tuple(round(value, 4) for value in point))
        kinds.append(kind)
        degrees.append(0)
        return len(points) - 1

    def route_between(source, target, bends=()):
        vertices = [points[source], *bends, points[target]]
        route = [points[source]]
        for a, b in zip(vertices, vertices[1:]):
            steps = max(1, round(math.dist(a, b) / TILE_SPACING))
            for step in range(1, steps + 1):
                route.append(tuple(round(a[axis] + (b[axis] - a[axis]) * step / steps, 4)
                                   for axis in (0, 1)))
        return route

    def connect_route(source, target, route):
        previous = source
        for point in route[1:-1]:
            current = add_tile(point)
            edges.append((previous, current))
            degrees[previous] += 1
            degrees[current] += 1
            previous = current
        edges.append((previous, target))
        degrees[previous] += 1
        degrees[target] += 1

    def route_is_clear(source, target, route):
        # Check the actual playable tiles, including clearance around junctions.
        for index, point in enumerate(route[1:-1], 1):
            if any(math.dist(point, other) < MIN_TILE_DISTANCE for other in points):
                return False
            if any(math.dist(point, other) < MIN_TILE_DISTANCE for other in route[index + 1:]):
                return False
            if any(_point_segment_distance(point, points[a], points[b]) < EDGE_CLEARANCE
                   for a, b in edges):
                return False
        for index, (a, b) in enumerate(zip(route, route[1:])):
            shared = {source} if index == 0 else set()
            if index == len(route) - 2:
                shared.add(target)
            if any(node not in shared and _point_segment_distance(point, a, b) < EDGE_CLEARANCE
                   for node, point in enumerate(points)):
                return False
            if any(not shared.intersection((u, v)) and _crosses(a, b, points[u], points[v])
                   for u, v in edges):
                return False
        return True

    # Merge adjacent groups, rather than crowding every player's entrance into one hub.
    count = len(player_ids)

    def arrivals(low, high):
        size = high - low
        x = -(count - size) * 3 + rng.uniform(-0.15, 0.15)
        y = ((low + high - 1) / 2 - (count - 1) / 2) * 3.5 + rng.uniform(-0.15, 0.15)
        node = add_tile((x, y), 'start' if size == 1 else 'normal')
        if size == 1:
            starts[player_ids[low]] = node
        else:
            middle = (low + high) // 2
            for child in (arrivals(low, middle), arrivals(middle, high)):
                connect_route(child, node, route_between(child, node))
        return node

    root = arrivals(0, count)
    current = root
    span_count = max(6, branch_length)
    base_length = rng.randint(min_segment_length, max_segment_length)
    for _ in range(span_count):
        length = base_length
        if rng.random() < route_length_variation:
            length = rng.randint(min_segment_length, max_segment_length)
        distance = (length + 1) * TILE_SPACING
        angle = rng.uniform(-0.45, 0.45)
        x, y = points[current]
        following = add_tile((x + distance * math.cos(angle), y + distance * math.sin(angle)))
        connect_route(current, following, route_between(current, following))
        current = following
    finish = add_tile((points[current][0] + 3 * TILE_SPACING,
                       points[current][1] + rng.uniform(-0.5, 0.5)), 'finish')
    connect_route(current, finish, route_between(current, finish))

    # Add local alternatives to the growing graph, including existing detours.
    # Each route moves right, so its interval adds exactly one simultaneous path.
    intervals = []
    target_count = max(2, round(span_count * branching_probability))
    for _ in range(target_count * 60):
        if len(intervals) >= target_count:
            break
        candidates = [node for node, point in enumerate(points)
                      if point[0] >= points[root][0] and kinds[node] == 'normal' and degrees[node] < 4]
        junctions = [node for node in candidates if degrees[node] == 3]
        source = rng.choice(junctions if junctions and rng.random() < overlap_probability * 0.3
                            else candidates)
        a = points[source]
        # Higher intersection density favors nearby reunions, not a shared column.
        span = (max_segment_length + 4) * TILE_SPACING * (1.6 - 0.6 * intersection_density)
        destinations = [node for node in candidates
                        if 3 * TILE_SPACING <= points[node][0] - a[0] <= span
                        and abs(points[node][1] - a[1]) < (points[node][0] - a[0]) * 0.45]
        if not destinations:
            continue
        target = rng.choice(destinations)
        b = points[target]
        events = sorted([(a[0], 1), (b[0], -1)]
                        + [(x, change) for low, high in intervals for x, change in ((low, 1), (high, -1))])
        active = 1
        for _, change in events:
            active += change
            if active > max_branches:
                break
        else:
            dx, dy = b[0] - a[0], b[1] - a[1]
            offset = rng.choice((-1, 1)) * rng.uniform(0.38, 0.48)
            first_fraction = rng.uniform(0.2, 0.25)
            second_fraction = rng.uniform(0.75, 0.8)
            second_offset = offset * rng.uniform(0.88, 1.12)
            first = (a[0] + dx * first_fraction - dy * offset,
                     a[1] + dy * first_fraction + dx * offset)
            second = (a[0] + dx * second_fraction - dy * second_offset,
                      a[1] + dy * second_fraction + dx * second_offset)
            if not a[0] < first[0] < second[0] < b[0]:
                continue
            route = route_between(source, target, (first, second))
            if route_is_clear(source, target, route):
                connect_route(source, target, route)
                intervals.append((a[0], b[0]))

    return {
        'tiles': [{'id': f'tile_{node}', 'x': point[0], 'y': point[1], 'type': kinds[node]}
                  for node, point in enumerate(points)],
        'edges': [{'source': f'tile_{a}', 'target': f'tile_{b}'} for a, b in edges],
        'starts': {player: f'tile_{node}' for player, node in starts.items()},
    }


def _point_segment_distance(point, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    fraction = max(0, min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    return math.hypot(point[0] - a[0] - fraction * dx, point[1] - a[1] - fraction * dy)


def _crosses(a, b, c, d):
    if max(a[0], b[0]) < min(c[0], d[0]) or max(c[0], d[0]) < min(a[0], b[0]):
        return False
    if max(a[1], b[1]) < min(c[1], d[1]) or max(c[1], d[1]) < min(a[1], b[1]):
        return False

    def side(p, q, r):
        return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])

    return side(a, b, c) * side(a, b, d) <= 0 and side(c, d, a) * side(c, d, b) <= 0
