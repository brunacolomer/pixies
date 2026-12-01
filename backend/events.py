import asyncio
import os
import socket

import socketio

import rooms
import game
from definition import DEFAULT_DEFINITION


def cors_origins():
    configured = os.getenv('CORS_ORIGINS')
    if configured is not None:
        return [origin.strip() for origin in configured.split(',') if origin.strip()]
    hosts = {'localhost', '127.0.0.1', socket.gethostname()}
    try:
        hosts.update(socket.gethostbyname_ex(socket.gethostname())[2])
    except OSError:
        pass
    return [f'http://{host}:5173' for host in sorted(hosts)]


sio = socketio.AsyncServer(
    async_mode='asgi',
    cors_allowed_origins=cors_origins(),
)
# Keep state changes and broadcasts ordered across concurrent clients.
room_lock = asyncio.Lock()


async def broadcast_timeouts():
    # Caller holds room_lock, shared by events and the maintenance loop.
    for room in rooms.process_timeouts():
        await sio.emit('room_updated', room.snapshot(), to=room.code)


async def maintain_rooms():
    while True:
        await asyncio.sleep(1)
        async with room_lock:
            await broadcast_timeouts()


def failure(error):
    return {'ok': False, 'error': str(error), 'code': getattr(error, 'code', 'invalid_action')}


async def handle_event(sid, data, action, enter=False):
    if not isinstance(data, dict):
        return {'ok': False, 'error': 'Payload must be an object.'}
    async with room_lock:
        await broadcast_timeouts()
        try:
            room = action()
        except ValueError as error:
            return failure(error)
        if enter:
            await sio.enter_room(sid, room.code)
            # Save credentials independently of the action acknowledgement.
            await sio.emit('session_ready', rooms.session_snapshot(sid), to=sid)
        state = room.snapshot()
        await sio.emit('room_updated', state, to=room.code)
        response = {'ok': True, 'room': state}
        if enter:
            response['session'] = rooms.session_snapshot(sid)
        return response


@sio.event
async def create_room(sid, data=None):
    return await handle_event(
        sid, data, lambda: rooms.create_room(sid, data.get('nickname')), enter=True
    )


@sio.event
async def join_room(sid, data=None):
    return await handle_event(
        sid, data,
        lambda: rooms.join_room(sid, data.get('code'), data.get('nickname')),
        enter=True,
    )


@sio.event
async def start_game(sid, data=None):
    data = {} if data is None else data
    return await handle_event(
        sid, data,
        lambda: rooms.start_game(sid, data.get('definition', DEFAULT_DEFINITION)),
    )


@sio.event
async def resume_room(sid, data=None):
    if not isinstance(data, dict):
        return {'ok': False, 'error': 'Payload must be an object.'}
    async with room_lock:
        await broadcast_timeouts()
        try:
            room, previous_sid = rooms.resume_room(
                sid, data.get('code'), data.get('recovery_key'), data.get('takeover', False),
            )
        except ValueError as error:
            return failure(error)
        if previous_sid is not None:
            await sio.leave_room(previous_sid, room.code)
            await sio.emit('session_replaced', to=previous_sid)
        await sio.enter_room(sid, room.code)
        response = {'ok': True, 'room': room.snapshot(), 'session': rooms.session_snapshot(sid)}
        await sio.emit('room_updated', response['room'], to=room.code)
    # disconnect invokes our handler, which also acquires room_lock.
    if previous_sid is not None:
        await sio.disconnect(previous_sid)
    return response


@sio.event
async def sync_room(sid, data=None):
    """Read current state after an uncertain acknowledgement; never repeat an action."""
    async with room_lock:
        await broadcast_timeouts()
        try:
            room, _ = rooms.current_player(sid)
        except ValueError as error:
            return failure(error)
        return {'ok': True, 'room': room.snapshot(), 'session': rooms.session_snapshot(sid)}


@sio.event
async def roll_dice(sid, data=None):
    return await handle_event(
        sid, {} if data is None else data,
        lambda: rooms.play(sid, game.roll_dice),
    )


@sio.event
async def move_piece(sid, data=None):
    return await handle_event(
        sid, data, lambda: rooms.play(sid, game.move_piece, data.get('tile_id')),
    )


@sio.event
async def resolve_challenge(sid, data=None):
    return await handle_event(
        sid, data, lambda: rooms.play(
            sid, game.resolve_challenge, data.get('challenge_id'), data.get('outcome'),
        ),
    )


@sio.event
async def leave_room(sid, data=None):
    async with room_lock:
        await broadcast_timeouts()
        try:
            room = rooms.leave_room(sid)
        except ValueError as error:
            return failure(error)
        await sio.leave_room(sid, room.code)
        if room.players:
            await sio.emit('room_updated', room.snapshot(), to=room.code)
        return {'ok': True}


@sio.event
async def disconnect(sid, reason):
    async with room_lock:
        room = rooms.disconnect(sid)
        if room is not None:
            await sio.emit('room_updated', room.snapshot(), to=room.code)


@sio.event
async def skip_absent_turn(sid, data=None):
    return await handle_event(
        sid, data, lambda: rooms.skip_absent_turn(sid, data.get('player_id')),
    )


@sio.event
async def remove_absent(sid, data=None):
    return await handle_event(
        sid, data, lambda: rooms.remove_absent(sid, data.get('player_id')),
    )
