import secrets
from dataclasses import dataclass, field

from definition import DEFAULT_DEFINITION, GameDefinition


@dataclass
class GameState:
    board: dict
    players: dict[str, str]
    definition: GameDefinition = DEFAULT_DEFINITION
    positions: dict[str, str] = field(init=False)
    current_player: str | None = field(init=False)
    die: int | None = None
    valid_moves: list[str] = field(default_factory=list)
    pending_challenge: dict | None = None
    skipped_turns: list[str] = field(default_factory=list)
    active_curse: dict[str, str] | None = None
    last_event: dict | None = None
    winner: str | None = None
    message: str = ''

    def __post_init__(self):
        self.positions = {player: self.board['starts'][player] for player in self.players}
        self.current_player = next(iter(self.positions))


def reachable_tiles(board, start, steps, *, allow_backward=True):
    """Follow edge direction (or both ways) without revisits; finish ends a move."""
    neighbors = {tile['id']: [] for tile in board['tiles']}
    finishes = {tile['id'] for tile in board['tiles'] if tile['type'] == 'finish'}
    for edge in board['edges']:
        neighbors[edge['source']].append(edge['target'])
        if allow_backward:
            neighbors[edge['target']].append(edge['source'])
    reachable = set()
    pending = [(start, steps, {start})]
    while pending:
        tile, remaining, visited = pending.pop()
        if remaining == 0:
            reachable.add(tile)
        elif tile not in finishes:
            for neighbor in neighbors[tile]:
                if neighbor not in visited:
                    pending.append((neighbor, remaining - 1, visited | {neighbor}))
    return sorted(reachable)


def validate_turn(game, sid):
    if game.winner is not None:
        raise ValueError('The game has ended.')
    if game.current_player != sid:
        raise ValueError('It is not your turn.')


def advance_turn(game):
    players = list(game.positions)
    index = players.index(game.current_player)
    for offset in range(1, len(players) + 2):
        candidate = players[(index + offset) % len(players)]
        if candidate not in game.skipped_turns:
            game.current_player = candidate
            break
        game.skipped_turns.remove(candidate)
        game.message += f' {game.players[candidate]} loses this turn.'
    game.die = None
    game.valid_moves = []
    game.pending_challenge = None


def roll_dice(game, sid):
    validate_turn(game, sid)
    if game.pending_challenge is not None:
        raise ValueError('Complete or skip the challenge before continuing.')
    if game.die is not None:
        raise ValueError('Choose a highlighted tile before rolling again.')
    game.die = secrets.randbelow(6) + 1
    game.valid_moves = reachable_tiles(
        game.board, game.positions[sid], game.die,
        allow_backward=game.definition.allow_backward,
    )
    game.message = f'{game.players[sid]} rolled {game.die}.'
    if not game.valid_moves:
        game.message += ' No valid moves. Turn skipped.'
        advance_turn(game)


def move_piece(game, sid, tile_id):
    validate_turn(game, sid)
    if game.pending_challenge is not None:
        raise ValueError('Complete or skip the challenge before continuing.')
    if game.die is None:
        raise ValueError('Roll the die first.')
    if not isinstance(tile_id, str) or tile_id not in game.valid_moves:
        raise ValueError('Choose a tile reachable in exactly the rolled number of steps.')
    captured = [player for player, position in game.positions.items()
                if player != sid and position == tile_id]
    previous_curse_holder = game.active_curse['player_id'] if game.active_curse else None
    curse_message = ''
    if captured and game.active_curse is not None and game.active_curse['player_id'] == sid:
        # A stacked destination can contain several rivals; roster order breaks the tie.
        recipient = captured[0]
        game.active_curse['player_id'] = recipient
        curse_message = f'{game.players[sid]} passed the curse to {game.players[recipient]}.'
    for player in captured:
        game.positions[player] = game.board['starts'][player]
    game.positions[sid] = tile_id
    tile = next(tile for tile in game.board['tiles'] if tile['id'] == tile_id)
    game.die = None
    game.valid_moves = []
    if tile.get('curse') and game.active_curse is None and game.definition.curse is not None:
        game.active_curse = {'player_id': sid, 'text': game.definition.curse.text}
        curse_message = f'{game.players[sid]} received the curse.'
    if tile['type'] == 'finish':
        game.winner = sid
        game.current_player = None
        game.message = f'{game.players[sid]} wins!'
    elif tile.get('challenge'):
        game.pending_challenge = {
            'id': secrets.token_hex(16), 'player_id': sid, 'tile_id': tile_id,
            'text': tile['challenge'],
        }
        if 'challenge_category' in tile:
            game.pending_challenge['category'] = tile['challenge_category']
        if 'skip_penalty' in tile:
            game.pending_challenge['skip_penalty'] = tile['skip_penalty'].copy()
        game.message = f'{game.players[sid]} landed on a challenge.'
    else:
        game.message = f'{game.players[sid]} moved.'
        advance_turn(game)
    if captured:
        names = ', '.join(game.players[player] for player in captured)
        game.message += f' Captured: {names}. Back to start.'
    if curse_message:
        game.message += f' {curse_message}'
    curse_holder = game.active_curse['player_id'] if game.active_curse else None
    curse_changed = curse_holder != previous_curse_holder
    if captured or game.winner or curse_changed:
        game.last_event = {
            'id': secrets.token_hex(16),
            'kind': 'victory' if game.winner else 'capture' if captured else 'curse',
            'player_id': sid,
            'captured_ids': captured,
            'curse_from': previous_curse_holder if curse_changed else None,
            'curse_to': curse_holder if curse_changed else None,
        }


def move_back(game, sid, steps):
    """Return along a shortest route to this player's start, ignoring edge direction."""
    start, current = game.board['starts'][sid], game.positions[sid]
    neighbors = {tile['id']: [] for tile in game.board['tiles']}
    for edge in game.board['edges']:
        neighbors[edge['source']].append(edge['target'])
        neighbors[edge['target']].append(edge['source'])
    previous, queue = {start: None}, [start]
    other_starts = set(game.board['starts'].values()) - {start, current}
    for tile in queue:
        if tile == current:
            break
        for neighbor in neighbors[tile]:
            if neighbor not in previous and neighbor not in other_starts:
                previous[neighbor] = tile
                queue.append(neighbor)
    destination, moved = current, 0
    while moved < steps and previous[destination] is not None:
        destination = previous[destination]
        moved += 1
    game.positions[sid] = destination
    return moved


def resolve_challenge(game, sid, challenge_id, outcome):
    validate_turn(game, sid)
    challenge = game.pending_challenge
    if challenge is None or not isinstance(challenge_id, str) or challenge_id != challenge['id']:
        raise ValueError('This challenge is no longer pending.')
    if outcome not in ('done', 'skip'):
        raise ValueError('Choose done or skip for the challenge.')
    game.message = f'{game.players[sid]} {"completed" if outcome == "done" else "skipped"} the challenge.'
    penalty = challenge.get('skip_penalty') if outcome == 'skip' else None
    if penalty is not None:
        if penalty['type'] == 'skip_turn':
            game.skipped_turns.append(sid)
            game.message += ' Will miss the next turn.'
        else:
            moved = move_back(game, sid, penalty['steps'])
            game.message += f' Moved back {moved} tiles.'
    advance_turn(game)


def remove_player(game, sid):
    if sid not in game.positions:
        return
    if game.current_player == sid:
        players = list(game.positions)
        successor = players[(players.index(sid) + 1) % len(players)] if len(players) > 1 else None
        advance_turn(game)
        if game.current_player == sid:
            game.current_player = successor
    if sid in game.skipped_turns:
        game.skipped_turns.remove(sid)
    if game.active_curse is not None and game.active_curse['player_id'] == sid:
        game.active_curse = None
    del game.positions[sid]
    if not game.positions:
        game.current_player = None
