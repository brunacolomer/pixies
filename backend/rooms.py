import secrets
import string
from dataclasses import asdict, dataclass, field
from time import monotonic

from board import generate_board
from definition import DEFAULT_DEFINITION, GameDefinition
from game import GameState
import game

HOST_GRACE_SECONDS = 15
ROOM_IDLE_SECONDS = 15 * 60


@dataclass
class Session:
    recovery_key: str = field(default_factory=lambda: secrets.token_urlsafe(32))
    socket_id: str | None = None


class RecoveryError(ValueError):
    def __init__(self, message, code):
        super().__init__(message)
        self.code = code


@dataclass
class Room:
    code: str
    host_id: str | None
    players: dict[str, str] = field(default_factory=dict)
    game_state: GameState | None = None
    sessions: dict[str, Session] = field(default_factory=dict)
    revision: int = 0
    host_disconnected_at: float | None = None
    empty_since: float | None = None

    def connected_players(self):
        return [player_id for player_id, session in self.sessions.items()
                if session.socket_id is not None]

    def snapshot(self):
        # Recovery keys and socket bindings must never enter public state.
        state = asdict(self.game_state) if self.game_state else None
        if state is not None:
            state['definition'] = self.game_state.definition.to_dict()
            # Reveal the category on the board, but not which text is assigned to a tile.
            for tile in state['board']['tiles']:
                if 'challenge' in tile:
                    tile['challenge'] = True
                    tile.pop('skip_penalty', None)
        return {
            'code': self.code,
            'host_id': self.host_id,
            'players': self.players.copy(),
            'connected_players': self.connected_players(),
            'game_state': state,
            'revision': self.revision,
        }


rooms: dict[str, Room] = {}
connections: dict[str, tuple[str, str]] = {}


def process_timeouts():
    now = monotonic()
    changed = []
    for code, room in list(rooms.items()):
        if room.empty_since is not None and now - room.empty_since >= ROOM_IDLE_SECONDS:
            del rooms[code]
            continue
        if room.host_disconnected_at is not None and now - room.host_disconnected_at >= HOST_GRACE_SECONDS:
            room.host_id = next(iter(room.connected_players()), None)
            room.host_disconnected_at = None
            room.revision += 1
            changed.append(room)
    return changed


def update_presence(room):
    connected = room.connected_players()
    if connected:
        room.empty_since = None
        if room.host_id is None:
            room.host_id = connected[0]
        if room.host_id in connected:
            room.host_disconnected_at = None
    elif room.empty_since is None:
        room.empty_since = monotonic()
    room.revision += 1


def normalize_code(code):
    code = code.strip() if isinstance(code, str) else ''
    if len(code) != 6 or not code.isascii() or not code.isalpha():
        raise ValueError('Invalid room code. Use six letters (A–Z).')
    return code.upper()


def validate_player(sid, nickname):
    if sid in connections:
        raise ValueError('Leave your current room first.')
    if not isinstance(nickname, str) or not 1 <= len(nickname.strip()) <= 30:
        raise ValueError('Nickname must contain 1 to 30 characters.')
    return nickname.strip()


def create_room(sid, nickname):
    nickname = validate_player(sid, nickname)
    while True:
        code = ''.join(secrets.choice(string.ascii_uppercase) for _ in range(6))
        if code not in rooms:
            break
    player_id = secrets.token_hex(16)
    room = Room(code=code, host_id=player_id)
    rooms[code] = room
    add_player(room, sid, player_id, nickname)
    return room


def join_room(sid, code, nickname):
    nickname = validate_player(sid, nickname)
    room = rooms.get(normalize_code(code))
    if room is None:
        raise ValueError('Room not found. Check the invitation or room code.')
    if room.game_state is not None:
        raise ValueError('The game has already started. New players cannot join.')
    if nickname.casefold() in (name.casefold() for name in room.players.values()):
        raise ValueError('Nickname is already taken in this room.')
    add_player(room, sid, secrets.token_hex(16), nickname)
    return room


def add_player(room, sid, player_id, nickname):
    room.players[player_id] = nickname
    room.sessions[player_id] = Session(socket_id=sid)
    connections[sid] = (room.code, player_id)
    update_presence(room)


def current_player(sid):
    binding = connections.get(sid)
    if binding is None:
        raise RecoveryError('This player is not active in this window.', 'session_inactive')
    code, player_id = binding
    return rooms[code], player_id


def session_snapshot(sid):
    room, player_id = current_player(sid)
    return {
        'code': room.code,
        'player_id': player_id,
        'recovery_key': room.sessions[player_id].recovery_key,
    }


def resume_room(sid, code, recovery_key, takeover=False):
    room = rooms.get(code.strip().upper()) if isinstance(code, str) else None
    if room is None:
        raise RecoveryError('This room no longer exists. Create or join another room.', 'room_not_found')
    if not isinstance(recovery_key, str) or not recovery_key.isascii():
        raise RecoveryError('Invalid recovery key. Join the room again.', 'invalid_session')
    member = next(((player_id, session) for player_id, session in room.sessions.items()
                   if secrets.compare_digest(session.recovery_key, recovery_key)), None)
    if member is None:
        raise RecoveryError('Invalid recovery key. Join the room again.', 'invalid_session')
    player_id, session = member
    if sid in connections and connections[sid] != (room.code, player_id):
        raise ValueError('Leave your current room first.')
    previous_sid = session.socket_id
    if previous_sid is not None and previous_sid != sid:
        if takeover is not True:
            raise RecoveryError('This player is active in another window.', 'session_in_use')
        connections.pop(previous_sid, None)
    session.socket_id = sid
    connections[sid] = (room.code, player_id)
    # Same-socket syncs do not change presence or extend a host grace period.
    if previous_sid != sid:
        update_presence(room)
    return room, previous_sid if previous_sid != sid else None


def disconnect(sid):
    binding = connections.pop(sid, None)
    if binding is not None:
        code, player_id = binding
        session = rooms[code].sessions[player_id]
        if session.socket_id == sid:
            session.socket_id = None
            room = rooms[code]
            if room.host_id == player_id:
                room.host_disconnected_at = monotonic()
            update_presence(room)
            return room


def leave_room(sid):
    room, player_id = current_player(sid)
    del connections[sid]
    remove_player(room, player_id)
    return room


def remove_player(room, player_id):
    del room.sessions[player_id]
    if room.game_state is not None:
        game.remove_player(room.game_state, player_id)
    del room.players[player_id]
    if not room.players:
        del rooms[room.code]
    elif room.host_id == player_id:
        room.host_id = next(iter(room.connected_players()), None)
        room.host_disconnected_at = None
    update_presence(room)


def absent_player(sid, player_id):
    room, requester = current_player(sid)
    if room.host_id != requester:
        raise ValueError('Only the host can manage disconnected players.')
    if not isinstance(player_id, str) or player_id not in room.players:
        raise ValueError('Player not found in this room.')
    if room.sessions[player_id].socket_id is not None:
        raise ValueError('This player is connected. Only disconnected players can be managed.')
    return room


def remove_absent(sid, player_id):
    room = absent_player(sid, player_id)
    remove_player(room, player_id)
    return room


def skip_absent_turn(sid, player_id):
    room = absent_player(sid, player_id)
    state = room.game_state
    if state is None or state.winner is not None:
        raise ValueError('There is no active game.')
    if state.current_player != player_id:
        raise ValueError('This player no longer has the current turn.')
    state.message = f'{room.players[player_id]} was disconnected. The host skipped their turn.'
    game.advance_turn(state)
    room.revision += 1
    return room


def start_game(sid, definition=DEFAULT_DEFINITION):
    room, player_id = current_player(sid)
    if room.host_id != player_id:
        raise ValueError('Only the host can start the game.')
    if room.game_state is not None:
        raise ValueError('The game has already started.')
    if not isinstance(definition, GameDefinition):
        definition = GameDefinition.from_dict(definition)
    room.game_state = GameState(
        board=generate_board(list(room.players), definition),
        players=room.players.copy(),
        definition=definition,
    )
    room.revision += 1
    return room


def play(sid, action, *args):
    room, player_id = current_player(sid)
    if room.game_state is None:
        raise ValueError('The game has not started.')
    action(room.game_state, player_id, *args)
    room.revision += 1
    return room
