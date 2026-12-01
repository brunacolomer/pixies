import json
import unittest
from dataclasses import asdict, replace
from unittest.mock import patch

import events
import rooms
from board import generate_board
from definition import DEFAULT_DEFINITION, GameDefinition
from game import GameState, move_piece, resolve_challenge, roll_dice
from test_sessions import RoomTestCase


def challenge_board():
    return {
        'tiles': [
            {'id': 'a', 'type': 'start', 'x': 0, 'y': 0},
            {'id': 'b', 'type': 'start', 'x': 0, 'y': 2},
            {'id': 'c', 'type': 'normal', 'x': 1, 'y': 0, 'challenge': 'Imita un animal'},
            {'id': 'd', 'type': 'normal', 'x': 2, 'y': 0},
            {'id': 'end', 'type': 'finish', 'x': 3, 'y': 0},
        ],
        'edges': [{'source': a, 'target': b} for a, b in
                  (('a', 'c'), ('b', 'c'), ('c', 'd'), ('d', 'end'))],
        'starts': {'one': 'a', 'two': 'b'},
    }


class ChallengeBoardTests(unittest.TestCase):
    def test_seeded_placement_uses_distinct_normal_tiles_and_preserves_graph(self):
        texts = ('Imita un animal',) * 19 + ('Explica una anècdota',)
        for count in (2, 10):
            for frequency in (0, 1):
                for seed in (0, 7, 42):
                    with self.subTest(count=count, frequency=frequency, seed=seed):
                        players = [str(i) for i in range(count)]
                        definition = replace(DEFAULT_DEFINITION, length=6,
                                             encounter_frequency=frequency, challenges=texts)
                        board = generate_board(players, definition, seed=seed)
                        self.assertEqual(board, generate_board(players, definition, seed=seed))
                        challenges = [tile for tile in board['tiles'] if 'challenge' in tile]
                        self.assertEqual(len(challenges), len(texts))
                        self.assertTrue(all(tile['type'] == 'normal' for tile in challenges))
                        self.assertCountEqual([tile['challenge'] for tile in challenges], texts)
                        for tile in challenges:
                            del tile['challenge']
                        self.assertEqual(board, generate_board(players, replace(definition, challenges=()), seed=seed))

    def test_challenge_definition_is_immutable_and_round_trips_as_json(self):
        payload = {**DEFAULT_DEFINITION.to_dict(), 'challenges': ['Imita un animal']}
        definition = GameDefinition.from_dict(payload)
        payload['challenges'][0] = 'Changed'
        public = definition.to_dict()
        self.assertEqual(public['challenges'], ['Imita un animal'])
        self.assertIsInstance(public['challenges'], list)
        self.assertEqual(GameDefinition.from_dict(public), definition)
        self.assertEqual(json.loads(json.dumps(public)), public)
        public['challenges'].clear()
        self.assertEqual(definition.challenges, ('Imita un animal',))


class ChallengeMovementTests(unittest.TestCase):
    def setUp(self):
        self.game = GameState(challenge_board(), {'one': 'One', 'two': 'Two'})

    def land(self, steps=1):
        with patch('game.secrets.randbelow', return_value=steps - 1):
            roll_dice(self.game, 'one')
        move_piece(self.game, 'one', 'c' if steps == 1 else 'd')

    def test_passing_a_challenge_does_not_activate_it(self):
        self.land(2)
        self.assertIsNone(self.game.pending_challenge)
        self.assertEqual(self.game.current_player, 'two')
        self.assertEqual(self.game.positions['one'], 'd')

    def test_landing_captures_first_then_waits_for_owner_and_rejects_other_actions(self):
        self.game.positions['two'] = 'c'
        self.land()
        pending = self.game.pending_challenge.copy()
        self.assertEqual(self.game.positions, {'one': 'c', 'two': 'b'})
        self.assertEqual(pending['text'], 'Imita un animal')
        self.assertEqual(pending['player_id'], 'one')
        self.assertEqual(pending['tile_id'], 'c')
        self.assertEqual(self.game.current_player, 'one')
        self.assertIsNone(self.game.die)
        self.assertEqual(self.game.valid_moves, [])
        before = asdict(self.game)
        for action, args in (
            (roll_dice, ('one',)), (move_piece, ('one', 'd')),
            (resolve_challenge, ('two', pending['id'], 'done')),
            (resolve_challenge, ('one', 'old-id', 'done')),
            (resolve_challenge, ('one', pending['id'], None)),
            (resolve_challenge, ('one', pending['id'], ['done'])),
        ):
            with self.subTest(action=action.__name__, args=args), self.assertRaises(ValueError):
                action(self.game, *args)
            self.assertEqual(asdict(self.game), before)
        resolve_challenge(self.game, 'one', pending['id'], 'done')
        self.assertIsNone(self.game.pending_challenge)
        self.assertEqual(self.game.current_player, 'two')
        self.assertEqual(self.game.positions['one'], 'c')

    def test_skip_has_no_penalty_challenges_recur_and_old_resolution_cannot_clear_new_one(self):
        self.land()
        old_id = self.game.pending_challenge['id']
        resolve_challenge(self.game, 'one', old_id, 'skip')
        self.assertEqual(self.game.positions['one'], 'c')
        self.assertEqual(self.game.current_player, 'two')
        with self.assertRaises(ValueError):
            resolve_challenge(self.game, 'two', old_id, 'skip')
        # A future arrival on the same tile creates a separate activation.
        self.game.current_player = 'one'
        self.game.positions['one'] = 'a'
        self.land()
        new_id = self.game.pending_challenge['id']
        self.assertNotEqual(new_id, old_id)
        before = asdict(self.game)
        with self.assertRaises(ValueError):
            resolve_challenge(self.game, 'one', old_id, 'done')
        self.assertEqual(asdict(self.game), before)
        resolve_challenge(self.game, 'one', new_id, 'done')
        self.assertIsNone(self.game.pending_challenge)


class ChallengeSessionTests(RoomTestCase):
    async def start_challenge(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        third = await self.join(created['room']['code'], 'c', 'Cara')
        player = created['session']['player_id']
        # Keep real session/event lifecycle; use a tiny board for deterministic landing.
        board = challenge_board()
        board['starts'] = dict(zip((player, joined['session']['player_id'], third['session']['player_id']),
                                   ('a', 'b', 'b')))
        definition = {**DEFAULT_DEFINITION.to_dict(), 'challenges': ['Imita un animal']}
        with patch('rooms.generate_board', return_value=board):
            started = await events.start_game('a', {'definition': definition})
        self.assertTrue(started['ok'], started)
        with patch('game.secrets.randbelow', return_value=0):
            await events.roll_dice('a')
        landed = await events.move_piece('a', {'tile_id': 'c'})
        self.assertTrue(landed['ok'], landed)
        return created, joined, third, landed

    async def test_pending_challenge_survives_recovery_takeover_and_snapshot_isolation(self):
        created, _, _, landed = await self.start_challenge()
        expected = json.loads(json.dumps(landed['room']['game_state']))
        landed['room']['game_state']['pending_challenge']['text'] = 'Changed'
        landed['room']['game_state']['definition']['challenges'].clear()
        await events.disconnect('a', 'transport close')
        recovered = await self.resume(created['session'])
        self.assertEqual(recovered['room']['game_state'], expected)
        taken = await self.resume(created['session'], 'newer-a', takeover=True)
        self.assertEqual(taken['room']['game_state'], expected)
        payload = {'challenge_id': expected['pending_challenge']['id'], 'outcome': 'skip'}
        before = taken['room']['game_state']
        for sid in ('a', 'new-a', 'b'):
            self.assertFalse((await events.resolve_challenge(sid, payload))['ok'])
        self.assertEqual((await events.sync_room('newer-a'))['room']['game_state'], before)
        resolved = await events.resolve_challenge('newer-a', payload)
        self.assertTrue(resolved['ok'])
        self.assertIsNone(resolved['room']['game_state']['pending_challenge'])
        self.assertFalse((await events.resolve_challenge('newer-a', payload))['ok'])

    async def test_host_can_skip_disconnected_challenge_without_moving_piece(self):
        created, joined, _, landed = await self.start_challenge()
        player = created['session']['player_id']
        await events.disconnect('a', 'transport close')
        room = rooms.rooms[created['room']['code']]
        room.host_id = joined['session']['player_id']
        skipped = await events.skip_absent_turn('b', {'player_id': player})
        self.assertTrue(skipped['ok'])
        state = skipped['room']['game_state']
        self.assertIsNone(state['pending_challenge'])
        self.assertEqual(state['positions'], landed['room']['game_state']['positions'])
        self.assertEqual(state['current_player'], joined['session']['player_id'])
        recovered = await self.resume(created['session'])
        self.assertEqual(recovered['room']['game_state'], state)

    async def test_removing_other_player_preserves_pending_but_removing_owner_clears_it(self):
        created, joined, third, landed = await self.start_challenge()
        await events.disconnect('c', 'transport close')
        removed = await events.remove_absent('a', {'player_id': third['session']['player_id']})
        self.assertTrue(removed['ok'])
        self.assertEqual(removed['room']['game_state']['pending_challenge'],
                         landed['room']['game_state']['pending_challenge'])
        await events.disconnect('a', 'transport close')
        rooms.rooms[created['room']['code']].host_id = joined['session']['player_id']
        removed = await events.remove_absent('b', {'player_id': created['session']['player_id']})
        self.assertTrue(removed['ok'])
        self.assertIsNone(removed['room']['game_state']['pending_challenge'])
        self.assertEqual(removed['room']['game_state']['current_player'], joined['session']['player_id'])

    async def test_bad_resolution_payload_is_rejected_without_state_changes(self):
        _, _, _, landed = await self.start_challenge()
        for payload in (None, [], {}, {'challenge_id': [], 'outcome': 'done'},
                        {'challenge_id': landed['room']['game_state']['pending_challenge']['id'], 'outcome': True}):
            self.assertFalse((await events.resolve_challenge('a', payload))['ok'])
        self.assertEqual((await events.sync_room('a'))['room']['game_state'], landed['room']['game_state'])
