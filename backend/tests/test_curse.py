import json
import unittest
from dataclasses import FrozenInstanceError, asdict, replace
from unittest.mock import patch

import events
import rooms
from board import generate_board
from definition import DEFAULT_DEFINITION, CurseDefinition, GameDefinition
from game import GameState, move_piece, roll_dice
from test_sessions import RoomTestCase


def curse_board(players):
    starts = {player: f'start_{index}' for index, player in enumerate(players)}
    return {
        'tiles': [{'id': tile, 'type': 'start', 'x': 0, 'y': index}
                  for index, tile in enumerate(starts.values())] + [
            {'id': 'curse', 'type': 'normal', 'x': 1, 'y': 0, 'curse': True},
            {'id': 'near_finish', 'type': 'normal', 'x': 2, 'y': 0},
            {'id': 'finish', 'type': 'finish', 'x': 3, 'y': 0},
        ],
        'edges': [{'source': start, 'target': 'curse'} for start in starts.values()] + [
            {'source': 'curse', 'target': 'near_finish'},
            {'source': 'near_finish', 'target': 'finish'},
        ],
        'starts': starts,
    }


class CurseTests(unittest.TestCase):
    def make_game(self):
        players = {'one': 'One', 'two': 'Two', 'three': 'Three'}
        return GameState(curse_board(players), players,
                         replace(DEFAULT_DEFINITION, curse=CurseDefinition('Parla cantant.')))

    def move(self, state, player, destination, steps=1):
        with patch('game.secrets.randbelow', return_value=steps - 1):
            roll_dice(state, player)
        move_piece(state, player, destination)

    def test_curse_definition_is_optional_strict_immutable_and_round_trips(self):
        base = DEFAULT_DEFINITION.to_dict()
        self.assertIsNone(GameDefinition.from_dict({key: value for key, value in base.items()
                                                  if key != 'curse'}).curse)
        payload = {**base, 'curse': {'text': 'Parla cantant.'}}
        definition = GameDefinition.from_dict(payload)
        self.assertEqual(definition.curse.tiles, 3)
        self.assertEqual(GameDefinition.from_dict(json.loads(json.dumps(definition.to_dict()))), definition)
        with self.assertRaises(FrozenInstanceError):
            definition.curse.text = 'Changed'
        payload['curse']['text'] = 'Changed'
        self.assertEqual(definition.curse.text, 'Parla cantant.')
        for value in (True, 'text', [], {}, {'text': ''}, {'text': 'x' * 241},
                      {'text': 'Hi', 'effect': 'move'}, {'text': 'Hi', 'tiles': True},
                      {'text': 'Hi', 'tiles': 0}, {'text': 'Hi', 'tiles': 11},
                      {'text': 'Hi', 'tiles': 1.5}):
            with self.subTest(value=value), self.assertRaises(ValueError):
                GameDefinition.from_dict({**base, 'curse': value})

    def test_seeded_curse_tiles_are_separate_and_preserve_graph_and_messages(self):
        base = replace(DEFAULT_DEFINITION, challenges=('Hello', 'Another message'))
        definition = replace(base, curse=CurseDefinition('Parla cantant.', tiles=10))
        for count in (2, 10):
            for seed in (0, 7, 42):
                players = [str(i) for i in range(count)]
                with self.subTest(players=count, seed=seed):
                    board = generate_board(players, definition, seed=seed)
                    self.assertEqual(board, generate_board(players, definition, seed=seed))
                    special = [tile for tile in board['tiles'] if tile.get('curse')]
                    self.assertEqual(len(special), 10)
                    self.assertTrue(all(tile['type'] == 'normal' and 'challenge' not in tile for tile in special))
                    for tile in special:
                        del tile['curse']
                    self.assertEqual(board, generate_board(players, base, seed=seed))

    def test_passing_does_not_activate_and_inactive_tiles_do_not_replace_holder(self):
        state = self.make_game()
        self.move(state, 'one', 'near_finish', steps=2)
        self.assertIsNone(state.active_curse)
        self.move(state, 'two', 'curse')
        self.assertEqual(state.active_curse, {'player_id': 'two', 'text': 'Parla cantant.'})
        state.positions['two'] = 'near_finish'
        self.move(state, 'three', 'curse')
        self.assertEqual(state.active_curse['player_id'], 'two')
        disabled = GameState(curse_board({'one': 'One'}), {'one': 'One'})
        self.move(disabled, 'one', 'curse')
        self.assertIsNone(disabled.active_curse)

    def test_only_holder_capturing_transfers_and_stacked_rivals_receive_one_curse(self):
        state = self.make_game()
        self.move(state, 'one', 'curse')
        self.assertEqual(state.last_event['kind'], 'curse')
        self.assertIsNone(state.last_event['curse_from'])
        self.assertEqual(state.last_event['curse_to'], 'one')
        self.move(state, 'two', 'curse')
        self.assertEqual(state.positions['one'], state.board['starts']['one'])
        self.assertEqual(state.active_curse['player_id'], 'one', 'Being captured does not pass the curse.')
        state.positions['three'] = 'curse'
        state.current_player = 'one'
        self.move(state, 'one', 'curse')
        self.assertEqual(state.active_curse, {'player_id': 'two', 'text': 'Parla cantant.'})
        self.assertEqual(state.last_event['kind'], 'capture')
        self.assertEqual(state.last_event['captured_ids'], ['two', 'three'])
        self.assertEqual(state.last_event['curse_from'], 'one')
        self.assertEqual(state.last_event['curse_to'], 'two')
        self.assertEqual(state.positions['two'], state.board['starts']['two'])
        self.assertEqual(state.positions['three'], state.board['starts']['three'])
        self.assertIn('passed the curse to Two', state.message)
        before = asdict(state)
        with self.assertRaises(ValueError):
            move_piece(state, 'one', 'curse')
        self.assertEqual(asdict(state), before)

    def test_curse_does_not_change_exact_finish_or_prevent_winning(self):
        state = self.make_game()
        self.move(state, 'one', 'curse')
        state.positions['one'] = 'near_finish'
        state.current_player = 'one'
        with patch('game.secrets.randbelow', return_value=1):
            roll_dice(state, 'one')
        self.assertNotIn('finish', state.valid_moves)
        state.current_player = 'one'
        state.die = None
        state.valid_moves = []
        self.move(state, 'one', 'finish')
        self.assertEqual(state.winner, 'one')
        self.assertEqual(state.active_curse['player_id'], 'one')
        self.assertIsNone(state.current_player)


class CurseSessionTests(RoomTestCase):
    async def start_curse(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        players = {created['session']['player_id']: 'Ada', joined['session']['player_id']: 'Ben'}
        payload = {**DEFAULT_DEFINITION.to_dict(), 'curse': {'text': 'Parla cantant.', 'tiles': 1}}
        with patch('rooms.generate_board', return_value=curse_board(players)):
            response = await events.start_game('a', {'definition': payload})
        self.assertTrue(response['ok'], response)
        with patch('game.secrets.randbelow', return_value=0):
            await events.roll_dice('a')
        landed = await events.move_piece('a', {'tile_id': 'curse'})
        self.assertTrue(landed['ok'], landed)
        return created, joined, landed['room']['game_state']

    async def test_shared_curse_survives_recovery_isolation_and_authorized_capture(self):
        created, joined, state = await self.start_curse()
        player, guest = created['session']['player_id'], joined['session']['player_id']
        expected = json.loads(json.dumps(state))
        self.assertEqual((await events.sync_room('b'))['room']['game_state'], expected)
        state['active_curse']['player_id'] = 'outsider'
        state['last_event']['captured_ids'].append('outsider')
        state['definition']['curse']['text'] = 'Changed'
        await events.disconnect('a', 'transport close')
        resumed = await self.resume(created['session'])
        self.assertEqual(resumed['room']['game_state'], expected)
        self.assertFalse((await events.move_piece('outsider', {'tile_id': 'curse'}))['ok'])
        with patch('game.secrets.randbelow', return_value=0):
            await events.roll_dice('b')
        captured = await events.move_piece('b', {'tile_id': 'curse'})
        self.assertEqual(captured['room']['game_state']['active_curse']['player_id'], player)
        with patch('game.secrets.randbelow', return_value=0):
            await events.roll_dice('new-a')
        transferred = await events.move_piece('new-a', {'tile_id': 'curse'})
        self.assertEqual(transferred['room']['game_state']['active_curse']['player_id'], guest)
        self.assertEqual(transferred['room']['game_state']['positions'][guest], 'start_1')
        self.assertEqual((await events.sync_room('b'))['room']['game_state'], transferred['room']['game_state'])

    async def test_absence_and_skip_keep_curse_but_removing_holder_releases_it(self):
        created, joined, _ = await self.start_curse()
        player, guest = created['session']['player_id'], joined['session']['player_id']
        with patch('game.secrets.randbelow', return_value=1):
            await events.roll_dice('b')
        await events.move_piece('b', {'tile_id': 'near_finish'})
        await events.disconnect('a', 'transport close')
        room = rooms.rooms[created['room']['code']]
        room.host_id = guest
        skipped = await events.skip_absent_turn('b', {'player_id': player})
        self.assertTrue(skipped['ok'], skipped)
        self.assertEqual(skipped['room']['game_state']['active_curse']['player_id'], player)
        removed = await events.remove_absent('b', {'player_id': player})
        self.assertTrue(removed['ok'], removed)
        self.assertIsNone(removed['room']['game_state']['active_curse'])
        with patch('game.secrets.randbelow', return_value=0):
            await events.roll_dice('b')
        reactivated = await events.move_piece('b', {'tile_id': 'curse'})
        self.assertTrue(reactivated['ok'], reactivated)
        self.assertEqual(reactivated['room']['game_state']['active_curse']['player_id'], guest)

    async def test_invalid_curse_is_rejected_before_mutating_room(self):
        await self.create()
        before = (await events.sync_room('a'))['room']
        response = await events.start_game('a', {'definition': {
            **DEFAULT_DEFINITION.to_dict(), 'curse': {'text': 'Hello', 'tiles': -1},
        }})
        self.assertFalse(response['ok'])
        self.assertEqual((await events.sync_room('a'))['room'], before)
