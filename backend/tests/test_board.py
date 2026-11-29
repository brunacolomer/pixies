import math
import unittest
from dataclasses import replace
from itertools import combinations

from board import generate_board
from definition import DEFAULT_DEFINITION


def adjacency(board):
    neighbors = {tile['id']: set() for tile in board['tiles']}
    for edge in board['edges']:
        neighbors[edge['source']].add(edge['target'])
        neighbors[edge['target']].add(edge['source'])
    return neighbors


def distances_to_finish(board):
    incoming = {tile['id']: [] for tile in board['tiles']}
    for edge in board['edges']:
        incoming[edge['target']].append(edge['source'])
    finish, = [t['id'] for t in board['tiles'] if t['type'] == 'finish']
    distances, pending = {finish: 0}, [finish]
    for tile in pending:
        for previous in incoming[tile]:
            if previous not in distances:
                distances[previous] = distances[tile] + 1
                pending.append(previous)
    return distances


def intersects(a, b, c, d):
    def orientation(p, q, r):
        return (q['x'] - p['x']) * (r['y'] - p['y']) - (q['y'] - p['y']) * (r['x'] - p['x'])
    return (
        max(min(a['x'], b['x']), min(c['x'], d['x'])) <= min(max(a['x'], b['x']), max(c['x'], d['x']))
        and max(min(a['y'], b['y']), min(c['y'], d['y'])) <= min(max(a['y'], b['y']), max(c['y'], d['y']))
        and orientation(a, b, c) * orientation(a, b, d) <= 0
        and orientation(c, d, a) * orientation(c, d, b) <= 0
    )


def tile_edge_distance(point, a, b):
    vector = (b['x'] - a['x'], b['y'] - a['y'])
    offset = (point['x'] - a['x'], point['y'] - a['y'])
    length_squared = vector[0] ** 2 + vector[1] ** 2
    projection = max(0, min(1, sum(x * y for x, y in zip(vector, offset)) / length_squared))
    return math.hypot(offset[0] - projection * vector[0], offset[1] - projection * vector[1])


class BoardTests(unittest.TestCase):
    def test_connectivity_unique_starts_and_finish_for_different_group_sizes(self):
        for count in (1, 2, 3, 6, 10):
            for seed in range(10):
                with self.subTest(count=count, seed=seed):
                    players = [str(i) for i in range(count)]
                    board = generate_board(players, seed=seed)
                    self.assertEqual(set(board), {'tiles', 'edges', 'starts'})
                    tiles = {tile['id']: tile for tile in board['tiles']}
                    self.assertEqual(len(tiles), len(board['tiles']))
                    self.assertEqual(len({(t['x'], t['y']) for t in tiles.values()}), len(tiles))
                    self.assertTrue(all(math.isfinite(t['x']) and math.isfinite(t['y']) for t in tiles.values()))
                    pairs = {frozenset((e['source'], e['target'])) for e in board['edges']}
                    self.assertEqual(len(pairs), len(board['edges']))
                    self.assertTrue(all(len(pair) == 2 for pair in pairs))
                    self.assertEqual(set(board['starts']), set(players))
                    self.assertEqual(len(set(board['starts'].values())), count)
                    neighbors = adjacency(board)
                    finish, = [t['id'] for t in tiles.values() if t['type'] == 'finish']
                    self.assertTrue(all(t['x'] < tiles[finish]['x'] for t in tiles.values() if t['id'] != finish))
                    self.assertEqual(len(neighbors[finish]), 1)
                    for start in board['starts'].values():
                        self.assertEqual(tiles[start]['type'], 'start')
                        self.assertEqual(len(neighbors[start]), 1)
                    seen, pending = {finish}, [finish]
                    while pending:
                        for tile in neighbors[pending.pop()] - seen:
                            seen.add(tile)
                            pending.append(tile)
                    self.assertEqual(seen, set(tiles))

    def test_local_alternatives_have_different_lengths_and_reach_finish_forward(self):
        for seed in range(20):
            board = generate_board([str(i) for i in range(6)], seed=seed)
            tiles = {tile['id']: tile for tile in board['tiles']}
            neighbors = adjacency(board)
            # Count and measure paths in the geometric direction of the finish.
            paths = {}
            for tile in sorted(tiles.values(), key=lambda t: t['x'], reverse=True):
                if tile['type'] == 'finish':
                    paths[tile['id']] = (1, 0, 0)
                    continue
                ahead = [paths[n] for n in neighbors[tile['id']] if tiles[n]['x'] > tile['x']]
                self.assertTrue(ahead, (seed, tile))
                paths[tile['id']] = (sum(p[0] for p in ahead), 1 + min(p[1] for p in ahead),
                                     1 + max(p[2] for p in ahead))
            for start in board['starts'].values():
                count, shortest, longest = paths[start]
                self.assertGreaterEqual(count, 2)
                self.assertGreater(longest, shortest)
            self.assertGreaterEqual(len(board['edges']) - len(tiles) + 1, 2)
            junctions = [t for t in tiles.values() if len(neighbors[t['id']]) >= 3]
            # Junctions occupy many local positions, rather than a few lane rows/columns.
            self.assertGreater(len({round(t['x'], 2) for t in junctions}), 8)
            self.assertGreater(len({round(t['y'], 2) for t in junctions}), 8)
            self.assertGreater(max(t['y'] for t in junctions) - min(t['y'] for t in junctions), 5)

    def test_tiles_edges_and_junctions_do_not_create_false_connections(self):
        cases = [(count, seed, DEFAULT_DEFINITION)
                 for count in (2, 6, 10) for seed in (0, 1, 7, 19, 42)]
        cases += [(count, 7, replace(DEFAULT_DEFINITION, length=length, encounter_frequency=frequency))
                  for count in (2, 10) for length in (6, 30) for frequency in (0, 1)]
        for count, seed, definition in cases:
            with self.subTest(count=count, seed=seed, definition=definition):
                board = generate_board([str(i) for i in range(count)], definition, seed=seed)
                tiles = {tile['id']: tile for tile in board['tiles']}
                for a, b in combinations(tiles.values(), 2):
                    self.assertGreaterEqual(math.hypot(a['x'] - b['x'], a['y'] - b['y']), 1.449)
                for edge in board['edges']:
                    a, b = tiles[edge['source']], tiles[edge['target']]
                    self.assertLessEqual(math.hypot(a['x'] - b['x'], a['y'] - b['y']), 2.56)
                    for node, tile in tiles.items():
                        if node not in (a['id'], b['id']):
                            self.assertGreaterEqual(tile_edge_distance(tile, a, b), 0.849)
                for first, second in combinations(board['edges'], 2):
                    a, b = first['source'], first['target']
                    c, d = second['source'], second['target']
                    if {a, b}.isdisjoint((c, d)):
                        self.assertFalse(intersects(tiles[a], tiles[b], tiles[c], tiles[d]))

    def test_branch_limit_and_shortest_definition(self):
        for seed in range(5):
            definition = replace(DEFAULT_DEFINITION, length=6, encounter_frequency=0)
            board = generate_board(['a'], definition, seed=seed)
            tiles = {tile['id']: tile for tile in board['tiles']}
            events = []
            for edge in board['edges']:
                a, b = sorted((tiles[edge['source']]['x'], tiles[edge['target']]['x']))
                events.extend(((a, 1), (b, -1)))
            active = 0
            for _, change in sorted(events):
                active += change
                self.assertLessEqual(active, 5)
            self.assertGreaterEqual(len(board['edges']) - len(tiles) + 1, 2)

    def test_seed_and_configuration(self):
        options = dict(seed=42, definition=replace(DEFAULT_DEFINITION, length=15))
        self.assertEqual(generate_board(['a', 'b'], **options), generate_board(['a', 'b'], **options))
        self.assertNotEqual(generate_board(['a'], seed=1), generate_board(['a'], seed=2))
        self.assertNotEqual(generate_board(['a'], seed=42), generate_board(['a'], **options))

    def test_length_changes_playable_distance_and_all_tiles_reach_finish_forward(self):
        for count in (2, 6, 10):
            for frequency in (0, 1):
                for seed in (0, 7, 42):
                    with self.subTest(count=count, frequency=frequency, seed=seed):
                        distances = []
                        for length in (6, 30):
                            definition = replace(DEFAULT_DEFINITION, length=length, encounter_frequency=frequency)
                            board = generate_board([str(i) for i in range(count)], definition, seed=seed)
                            ahead = distances_to_finish(board)
                            self.assertEqual(set(ahead), {t['id'] for t in board['tiles']})
                            distances.append([ahead[start] for start in board['starts'].values()])
                        self.assertTrue(all(long > short for short, long in zip(*distances)))

    def test_encounters_change_shared_paths_and_reunions(self):
        for count in (2, 6, 10):
            for seed in (0, 7, 42):
                metrics = []
                for frequency in (0, 1):
                    definition = replace(DEFAULT_DEFINITION, encounter_frequency=frequency)
                    board = generate_board([str(i) for i in range(count)], definition, seed=seed)
                    incoming = {t['id']: [] for t in board['tiles']}
                    outgoing = {t['id']: [] for t in board['tiles']}
                    for edge in board['edges']:
                        incoming[edge['target']].append(edge['source'])
                        outgoing[edge['source']].append(edge['target'])
                    private_steps = []
                    for start in board['starts'].values():
                        tile, steps = start, 0
                        while len(incoming[tile]) < 2:
                            self.assertEqual(len(outgoing[tile]), 1)
                            tile = outgoing[tile][0]
                            steps += 1
                        private_steps.append(steps)
                    metrics.append((private_steps, sum(len(parents) > 1 for parents in incoming.values())))
                with self.subTest(count=count, seed=seed):
                    low, high = metrics
                    self.assertTrue(all(later > earlier for later, earlier in zip(low[0], high[0])))
                    self.assertLess(low[1], high[1])

    def test_invalid_parameters(self):
        for players, options in (
            ([], {}), (['a', 'a'], {}), (['a'], {'seed': 'bad'}),
        ):
            with self.subTest(options=options), self.assertRaises(ValueError):
                generate_board(players, **options)


if __name__ == '__main__':
    unittest.main()
