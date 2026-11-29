import asyncio
import json
import unittest
from unittest.mock import AsyncMock, patch

import events
import rooms


class RoomTestCase(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        rooms.rooms.clear()
        rooms.connections.clear()
        events.room_lock = asyncio.Lock()
        for name in ('emit', 'enter_room', 'leave_room', 'disconnect'):
            mock = patch.object(events.sio, name, new_callable=AsyncMock)
            mock.start()
            self.addCleanup(mock.stop)

    async def create(self, sid='a', nickname='Ada'):
        response = await events.create_room(sid, {'nickname': nickname})
        self.assertTrue(response['ok'], response)
        return response

    async def join(self, code, sid='b', nickname='Ben'):
        response = await events.join_room(sid, {'code': code, 'nickname': nickname})
        self.assertTrue(response['ok'], response)
        return response

    async def resume(self, session, sid='new-a', takeover=False):
        return await events.resume_room(sid, {
            'code': session['code'], 'recovery_key': session['recovery_key'], 'takeover': takeover,
        })

    def assertSameGame(self, first, second):
        for key in ('code', 'host_id', 'players', 'game_state'):
            self.assertEqual(first[key], second[key], key)


class SessionTests(RoomTestCase):
    async def test_public_snapshot_cannot_mutate_live_board_roster_or_legal_moves(self):
        created = await self.create()
        await self.join(created['room']['code'])
        await events.start_game('a')
        with patch('game.secrets.randbelow', return_value=0):
            rolled = await events.roll_dice('a')
        snapshot = rolled['room']['game_state']
        expected = json.loads(json.dumps(snapshot))
        snapshot['board']['tiles'][0]['type'] = 'finish'
        snapshot['players'].clear()
        snapshot['positions'].clear()
        snapshot['valid_moves'].append('invalid-tile')
        self.assertEqual((await events.sync_room('a'))['room']['game_state'], expected)
        self.assertFalse((await events.move_piece('a', {'tile_id': 'invalid-tile'}))['ok'])

    async def test_private_credentials_and_stable_identity(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        first, second = created['session'], joined['session']
        self.assertNotEqual(first['player_id'], 'a')
        self.assertNotEqual(first['player_id'], second['player_id'])
        self.assertNotEqual(first['recovery_key'], second['recovery_key'])
        self.assertEqual(joined['room']['players'], {first['player_id']: 'Ada', second['player_id']: 'Ben'})
        self.assertEqual(created['room']['host_id'], first['player_id'])
        for call in events.sio.emit.call_args_list:
            event, data = call.args
            if event == 'session_ready':
                self.assertIn(call.kwargs['to'], ('a', 'b'))
            else:
                public = json.dumps(data)
                self.assertNotIn('recovery_key', public)
                self.assertNotIn(first['recovery_key'], public)
                self.assertNotIn(second['recovery_key'], public)
        self.assertEqual((await events.sync_room('outsider'))['code'], 'session_inactive')

    async def test_refresh_in_lobby_and_before_roll(self):
        created = await self.create()
        await self.join(created['room']['code'])
        before = (await events.sync_room('a'))['room']
        await events.disconnect('a', 'transport close')
        recovered = await self.resume(created['session'])
        self.assertSameGame(recovered['room'], before)
        self.assertEqual(recovered['session'], created['session'])
        started = await events.start_game('new-a')
        await events.disconnect('new-a', 'transport close')
        recovered = await self.resume(created['session'], 'newer-a')
        self.assertSameGame(recovered['room'], started['room'])
        self.assertIsNone(recovered['room']['game_state']['die'])

    async def test_pending_roll_and_position_survive_recovery(self):
        created = await self.create()
        await self.join(created['room']['code'])
        await events.start_game('a')
        with patch('game.secrets.randbelow', return_value=1):
            rolled = await events.roll_dice('a')
        self.assertEqual(rolled['room']['game_state']['die'], 2)
        await events.disconnect('a', 'transport close')
        recovered = await self.resume(created['session'])
        self.assertSameGame(recovered['room'], rolled['room'])
        target = recovered['room']['game_state']['valid_moves'][0]
        moved = await events.move_piece('new-a', {'tile_id': target})
        self.assertTrue(moved['ok'])
        self.assertEqual(moved['room']['game_state']['positions'][created['session']['player_id']], target)
        await events.disconnect('new-a', 'transport close')
        recovered = await self.resume(created['session'], 'newer-a')
        self.assertSameGame(recovered['room'], moved['room'])

    async def test_disconnect_keeps_place_host_and_piece(self):
        created = await self.create()
        await self.join(created['room']['code'])
        started = await events.start_game('a')
        await events.disconnect('a', 'transport close')
        await events.disconnect('b', 'transport close')
        self.assertSameGame(rooms.rooms[created['room']['code']].snapshot(), started['room'])
        rejected = await events.join_room('c', {'code': created['room']['code'], 'nickname': 'Cara'})
        self.assertFalse(rejected['ok'])
        self.assertIn('already started', rejected['error'])
        self.assertTrue((await self.resume(created['session']))['ok'])

    async def test_two_windows_require_explicit_takeover_and_revoke_old_socket(self):
        created = await self.create()
        await self.join(created['room']['code'])
        await events.start_game('a')
        refused = await self.resume(created['session'])
        self.assertEqual(refused['code'], 'session_in_use')
        self.assertIn('a', rooms.connections)
        accepted = await self.resume(created['session'], takeover=True)
        self.assertTrue(accepted['ok'])
        events.sio.emit.assert_any_await('session_replaced', to='a')
        events.sio.leave_room.assert_any_await('a', created['room']['code'])
        for response in (
            await events.roll_dice('a'), await events.move_piece('a', {'tile_id': 'bad'}),
            await events.leave_room('a'), await events.start_game('a'), await events.sync_room('a'),
        ):
            self.assertEqual(response['code'], 'session_inactive')
        # Late transport cleanup must not detach the new authoritative socket.
        await events.disconnect('a', 'transport close')
        with patch('game.secrets.randbelow', return_value=0):
            self.assertTrue((await events.roll_dice('new-a'))['ok'])
        self.assertEqual((await events.sync_room('new-a'))['session'], created['session'])

    async def test_concurrent_recovery_grants_one_window_authority(self):
        created = await self.create()
        await events.disconnect('a', 'transport close')
        responses = await asyncio.gather(
            self.resume(created['session'], 'first'), self.resume(created['session'], 'second'),
        )
        self.assertEqual(sum(response['ok'] for response in responses), 1)
        self.assertEqual(len(rooms.connections), 1)
        self.assertEqual(len(rooms.rooms[created['room']['code']].players), 1)

    async def test_wrong_keys_and_missing_rooms_are_clear_and_do_not_rebind(self):
        created = await self.create()
        for key in ('wrong', '', None, 123, 'incorrecta-🔑'):
            response = await self.resume({**created['session'], 'recovery_key': key})
            self.assertEqual(response['code'], 'invalid_session')
        response = await self.resume({**created['session'], 'code': 'MISSING'})
        self.assertEqual(response['code'], 'room_not_found')
        self.assertEqual((await events.sync_room('a'))['session'], created['session'])
        self.assertNotIn('new-a', rooms.connections)

    async def test_explicit_leave_revokes_key_and_preserves_other_players(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        await events.start_game('a')
        self.assertTrue((await events.leave_room('a'))['ok'])
        state = (await events.sync_room('b'))['room']
        self.assertEqual(state['host_id'], joined['session']['player_id'])
        self.assertNotIn(created['session']['player_id'], state['players'])
        self.assertNotIn(created['session']['player_id'], state['game_state']['positions'])
        self.assertEqual((await self.resume(created['session']))['code'], 'invalid_session')
        self.assertTrue((await events.leave_room('b'))['ok'])
        self.assertEqual((await self.resume(joined['session']))['code'], 'room_not_found')

    async def test_lost_acknowledgements_can_sync_without_replaying_actions(self):
        created = await self.create()  # A lost create/join ack can use sync_room too.
        self.assertEqual((await events.sync_room('a'))['session'], created['session'])
        await self.join(created['room']['code'])
        await events.start_game('a')
        with patch('game.secrets.randbelow', return_value=0) as random:
            await events.roll_dice('a')  # Discard the acknowledgement.
            synced = await events.sync_room('a')
            recovered = await self.resume(created['session'], 'a')
            self.assertEqual(synced['room'], recovered['room'])
            self.assertEqual(synced['room']['game_state']['die'], 1)
            self.assertFalse((await events.roll_dice('a'))['ok'])
            random.assert_called_once()
        target = synced['room']['game_state']['valid_moves'][0]
        await events.move_piece('a', {'tile_id': target})  # Discard the acknowledgement.
        synced = await events.sync_room('a')
        self.assertEqual(synced['room']['game_state']['positions'][created['session']['player_id']], target)
        self.assertIsNone(synced['room']['game_state']['die'])
        self.assertFalse((await events.move_piece('a', {'tile_id': target}))['ok'])

    async def test_ten_players_recover_and_take_ten_turns(self):
        created = await self.create('p0', 'Player 0')
        sessions = [created['session']]
        for index in range(1, 10):
            joined = await self.join(created['room']['code'], f'p{index}', f'Player {index}')
            sessions.append(joined['session'])
        started = await events.start_game('p0')
        self.assertEqual(len(started['room']['game_state']['positions']), 10)
        for index in range(10):
            await events.disconnect(f'p{index}', 'transport close')
        for index, session in enumerate(sessions):
            recovered = await self.resume(session, f'new-p{index}')
            self.assertSameGame(recovered['room'], started['room'])
        with patch('game.secrets.randbelow', return_value=0):
            for index, session in enumerate(sessions):
                rolled = await events.roll_dice(f'new-p{index}')
                self.assertTrue(rolled['ok'])
                self.assertEqual(rolled['room']['game_state']['current_player'], session['player_id'])
                target = rolled['room']['game_state']['valid_moves'][0]
                self.assertTrue((await events.move_piece(f'new-p{index}', {'tile_id': target}))['ok'])
        state = (await events.sync_room('new-p0'))['room']
        self.assertEqual(len(state['players']), 10)
        self.assertEqual(state['game_state']['current_player'], sessions[0]['player_id'])


if __name__ == '__main__':
    unittest.main()
