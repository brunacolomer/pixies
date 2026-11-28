from unittest.mock import patch

import events
import rooms
from test_sessions import RoomTestCase


class LifecycleTests(RoomTestCase):
    def setUp(self):
        super().setUp()
        clock = patch('rooms.monotonic', return_value=1000.0)
        self.clock = clock.start()
        self.addCleanup(clock.stop)

    async def sweep(self, now):
        self.clock.return_value = now
        async with events.room_lock:
            await events.broadcast_timeouts()

    async def test_presence_preserves_place_and_is_broadcast_on_disconnect_and_resume(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        player = created['session']['player_id']
        guest = joined['session']['player_id']
        self.assertEqual(joined['room']['connected_players'], [player, guest])
        await events.disconnect('a', 'transport close')
        state = (await events.sync_room('b'))['room']
        self.assertEqual(state['connected_players'], [guest])
        self.assertIn(player, state['players'])
        events.sio.emit.assert_any_await('room_updated', state, to=state['code'])
        self.clock.return_value = 1014.9
        restored = await self.resume(created['session'])
        self.assertEqual(restored['room']['connected_players'], [player, guest])
        self.assertEqual(restored['room']['host_id'], player)
        events.sio.emit.assert_any_await('room_updated', restored['room'], to=state['code'])
        await self.sweep(1200)
        self.assertEqual(rooms.rooms[state['code']].host_id, player)

    async def test_host_grace_transfers_at_deadline_to_first_connected_and_return_does_not_displace(self):
        created = await self.create()
        early = await self.join(created['room']['code'])
        available = await self.join(created['room']['code'], 'c', 'Cara')
        await self.join(created['room']['code'], 'd', 'Dan')
        await events.disconnect('b', 'transport close')
        await events.disconnect('a', 'transport close')
        await self.sweep(1014.999)
        self.assertEqual(rooms.rooms[created['room']['code']].host_id, created['session']['player_id'])
        await self.sweep(1015)
        self.assertEqual(rooms.rooms[created['room']['code']].host_id, available['session']['player_id'])
        restored = await self.resume(created['session'])
        self.assertEqual(restored['room']['host_id'], available['session']['player_id'])
        self.assertIn(early['session']['player_id'], restored['room']['players'])
        self.assertFalse((await events.start_game('new-a'))['ok'])
        self.assertTrue((await events.start_game('c'))['ok'])

    async def test_explicit_host_leave_immediately_skips_disconnected_candidates(self):
        created = await self.create()
        await self.join(created['room']['code'])
        available = await self.join(created['room']['code'], 'c', 'Cara')
        await events.disconnect('b', 'transport close')
        await events.leave_room('a')
        state = (await events.sync_room('c'))['room']
        self.assertEqual(state['host_id'], available['session']['player_id'])
        self.assertEqual((await self.resume(created['session']))['code'], 'invalid_session')

    async def test_no_connected_candidate_can_recover_and_become_host(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        await events.disconnect('a', 'transport close')
        await events.disconnect('b', 'transport close')
        await self.sweep(1015)
        self.assertIsNone(rooms.rooms[created['room']['code']].host_id)
        restored = await self.resume(joined['session'], 'new-b')
        self.assertEqual(restored['room']['host_id'], joined['session']['player_id'])
        restored = await self.resume(created['session'])
        self.assertEqual(restored['room']['host_id'], joined['session']['player_id'])

    async def test_leaving_without_connected_candidates_allows_later_recovery(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        await events.disconnect('b', 'transport close')
        await events.leave_room('a')
        self.assertIsNone(rooms.rooms[created['room']['code']].host_id)
        restored = await self.resume(joined['session'], 'new-b')
        self.assertEqual(restored['room']['host_id'], joined['session']['player_id'])

    async def test_expiry_starts_only_when_last_connection_leaves_and_valid_recovery_cancels(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        await events.disconnect('a', 'transport close')
        await self.sweep(5000)
        self.assertIn(created['room']['code'], rooms.rooms)
        await events.disconnect('b', 'transport close')
        await self.sweep(5899.999)
        self.assertIn(created['room']['code'], rooms.rooms)
        restored = await self.resume(joined['session'], 'new-b')
        self.assertTrue(restored['ok'])
        self.assertIsNone(rooms.rooms[created['room']['code']].empty_since)
        await self.sweep(9000)
        self.assertIn(created['room']['code'], rooms.rooms)
        await events.disconnect('new-b', 'transport close')
        await self.sweep(9899.999)
        self.assertIn(created['room']['code'], rooms.rooms)
        await self.sweep(9900)
        self.assertNotIn(created['room']['code'], rooms.rooms)
        self.assertEqual((await self.resume(created['session']))['code'], 'room_not_found')

    async def test_wrong_key_does_not_cancel_expiry_and_deadline_applies_before_sweep(self):
        created = await self.create()
        await events.start_game('a')
        await events.disconnect('a', 'transport close')
        self.clock.return_value = 1899
        invalid = await self.resume({**created['session'], 'recovery_key': 'wrong'})
        self.assertEqual(invalid['code'], 'invalid_session')
        self.clock.return_value = 1900
        self.assertEqual((await self.resume(created['session']))['code'], 'room_not_found')
        self.assertNotIn(created['room']['code'], rooms.rooms)
        self.assertFalse(rooms.connections)

    async def test_takeover_late_disconnect_neither_marks_player_absent_nor_schedules_timeouts(self):
        created = await self.create()
        accepted = await self.resume(created['session'], takeover=True)
        self.assertTrue(accepted['ok'])
        await events.disconnect('a', 'transport close')
        room = rooms.rooms[created['room']['code']]
        self.assertEqual(room.connected_players(), [created['session']['player_id']])
        self.assertIsNone(room.host_disconnected_at)
        self.assertIsNone(room.empty_since)
        await self.sweep(5000)
        self.assertTrue((await events.start_game('new-a'))['ok'])

    async def test_host_can_skip_pending_turn_only_while_target_is_absent(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        third = await self.join(created['room']['code'], 'c', 'Cara')
        await events.start_game('a')
        with patch('game.secrets.randbelow', return_value=0):
            roll = await events.roll_dice('a')
            await events.move_piece('a', {'tile_id': roll['room']['game_state']['valid_moves'][0]})
            roll = await events.roll_dice('b')
        positions = roll['room']['game_state']['positions']
        target = {'player_id': joined['session']['player_id']}
        self.assertFalse((await events.skip_absent_turn('a', target))['ok'])
        await events.disconnect('b', 'transport close')
        self.assertFalse((await events.skip_absent_turn('c', target))['ok'])
        skipped = await events.skip_absent_turn('a', target)
        self.assertTrue(skipped['ok'])
        state = skipped['room']['game_state']
        self.assertEqual(state['current_player'], third['session']['player_id'])
        self.assertIsNone(state['die'])
        self.assertEqual(state['valid_moves'], [])
        self.assertEqual(state['positions'], positions)
        self.assertIn(joined['session']['player_id'], skipped['room']['players'])
        self.assertFalse((await events.skip_absent_turn('a', target))['ok'])
        restored = await self.resume(joined['session'], 'new-b')
        self.assertEqual(restored['room']['game_state'], state)
        self.assertFalse((await events.remove_absent('a', target))['ok'])

    async def test_remove_absent_releases_piece_and_revokes_key_without_changing_board(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        await events.start_game('a')
        await events.disconnect('b', 'transport close')
        before = (await events.sync_room('a'))['room']['game_state']
        removed = await events.remove_absent('a', {'player_id': joined['session']['player_id']})
        self.assertTrue(removed['ok'])
        self.assertEqual(removed['room']['game_state']['board'], before['board'])
        self.assertNotIn(joined['session']['player_id'], removed['room']['game_state']['positions'])
        self.assertNotIn(joined['session']['player_id'], removed['room']['players'])
        self.assertEqual((await self.resume(joined['session'], 'new-b'))['code'], 'invalid_session')
        self.assertTrue((await events.roll_dice('a'))['ok'])

    async def test_admin_permissions_reject_non_hosts_foreign_players_connected_targets_and_bad_payloads(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        absent = await self.join(created['room']['code'], 'c', 'Cara')
        outsider = await self.create('outside', 'Other host')
        await events.disconnect('c', 'transport close')
        before = (await events.sync_room('a'))['room']
        for action in (events.remove_absent, events.skip_absent_turn):
            for sid, target in (
                ('b', absent['session']['player_id']), ('outside', absent['session']['player_id']),
                ('unknown', absent['session']['player_id']), ('a', joined['session']['player_id']),
                ('a', created['session']['player_id']), ('a', outsider['session']['player_id']),
                ('a', ['bad']), ('a', None),
            ):
                with self.subTest(action=action.__name__, sid=sid, target=target):
                    response = await action(sid, {'player_id': target})
                    self.assertFalse(response['ok'])
            self.assertFalse((await action('a', None))['ok'])
        self.assertEqual((await events.sync_room('a'))['room'], before)
        # A valid absent target still cannot have a turn skipped before a game starts.
        self.assertFalse((await events.skip_absent_turn('a', {'player_id': absent['session']['player_id']}))['ok'])

    async def test_code_validation_distinguishes_bad_missing_and_started_rooms(self):
        for code in (None, [], 123, '', 'ABC', 'ABC123', 'ABC🔑EF'):
            response = await events.join_room('new', {'nickname': 'New', 'code': code})
            self.assertFalse(response['ok'])
            self.assertIn('Invalid room code', response['error'])
        response = await events.join_room('new', {'nickname': 'New', 'code': 'ZZZZZZ'})
        self.assertIn('Room not found', response['error'])
        created = await self.create()
        joined = await self.join(f" {created['room']['code'].lower()} ")
        await events.start_game('a')
        response = await events.join_room('new', {'nickname': 'New', 'code': created['room']['code']})
        self.assertIn('New players cannot join', response['error'])
        await events.disconnect('b', 'transport close')
        self.assertTrue((await self.resume(joined['session'], 'new-b'))['ok'])
