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
    game.current_player = players[(index + 1) % len(players)]
    game.die = None
    game.valid_moves = []


def roll_dice(game, sid):
    validate_turn(game, sid)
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
    if game.die is None:
        raise ValueError('Roll the die first.')
    if not isinstance(tile_id, str) or tile_id not in game.valid_moves:
        raise ValueError('Choose a tile reachable in exactly the rolled number of steps.')
    captured = [player for player, position in game.positions.items()
                if player != sid and position == tile_id]
    for player in captured:
        game.positions[player] = game.board['starts'][player]
    game.positions[sid] = tile_id
    finish = next(tile for tile in game.board['tiles'] if tile['id'] == tile_id)
    if finish['type'] == 'finish':
        game.valid_moves = []
        game.die = None
        game.winner = sid
        game.current_player = None
        game.message = f'{game.players[sid]} wins!'
    else:
        game.message = f'{game.players[sid]} moved.'
        advance_turn(game)
    if captured:
        names = ', '.join(game.players[player] for player in captured)
        game.message += f' Captured: {names}. Back to start.'


def remove_player(game, sid):
    if sid not in game.positions:
        return
    if game.current_player == sid:
        advance_turn(game)
    del game.positions[sid]
    if not game.positions:
        game.current_player = None
