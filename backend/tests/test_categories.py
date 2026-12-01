import json
from dataclasses import FrozenInstanceError
from unittest.mock import patch

import events
import rooms
from board import generate_board
from definition import DEFAULT_DEFINITION, GameDefinition
from test_sessions import RoomTestCase


def categorized_definition():
    return {
        **DEFAULT_DEFINITION.to_dict(),
        'challenge_categories': [{
            'id': 'invented', 'name': 'Els ambaixadors de la Lluna',
            'description': 'La persona a la teva dreta interpreta el missatge.',
            'color': '#2f8a4b', 'shape': 'star',
        }],
        'challenges': [{'text': 'Canvieu tots de lloc a la vida real.', 'category': 'invented'}],
    }


class CategoryTests(RoomTestCase):
    async def test_free_categories_are_immutable_and_round_trip_without_changing_graph(self):
        payload = categorized_definition()
        definition = GameDefinition.from_dict(payload)
        self.assertEqual(definition.to_dict(), payload)
        self.assertEqual(GameDefinition.from_dict(json.loads(json.dumps(definition.to_dict()))), definition)
        with self.assertRaises(FrozenInstanceError):
            definition.challenge_categories[0].name = 'Changed'
        payload['challenge_categories'][0]['name'] = 'Changed'
        payload['challenges'][0]['text'] = 'Changed'
        public = definition.to_dict()
        public['challenge_categories'].clear()
        self.assertEqual(definition.challenge_categories[0].name, 'Els ambaixadors de la Lluna')
        self.assertEqual(definition.challenges[0].text, 'Canvieu tots de lloc a la vida real.')
        for count in (2, 10):
            players = [str(i) for i in range(count)]
            board = generate_board(players, definition, seed=7)
            self.assertEqual(board, generate_board(players, definition, seed=7))
            special = [tile for tile in board['tiles'] if tile.get('challenge')]
            self.assertEqual(len(special), 1)
            self.assertEqual(special[0]['type'], 'normal')
            self.assertEqual(special[0].pop('challenge_category'), 'invented')
            special[0].pop('challenge')
            self.assertEqual(board, generate_board(players, DEFAULT_DEFINITION, seed=7))

    async def test_invalid_categories_and_references_do_not_start_or_mutate_room(self):
        await self.create()
        before = (await events.sync_room('a'))['room']
        base = categorized_definition()
        category = base['challenge_categories'][0]
        invalid = []
        for field, values in (
            ('id', ('', None, 'x' * 41)),
            ('name', (' ', 1, 'x' * 61)),
            ('description', (None, [], 'x' * 241)),
            ('color', ('red', '#fff', 'url(x)', None)),
            ('shape', ('right', '', None, [])),
        ):
            invalid.extend({**base, 'challenge_categories': [{**category, field: value}]} for value in values)
        invalid.extend([
            {**base, 'challenge_categories': None},
            {**base, 'challenge_categories': [category, category]},
            {**base, 'challenge_categories': [category] * 21},
            {**base, 'challenge_categories': [{**category, 'effect': 'move'}]},
            {**base, 'challenge_categories': []},
            {**base, 'challenges': [{'text': 'Hello', 'category': 'unknown'}]},
            {**base, 'challenges': [{'text': '', 'category': 'invented'}]},
            {**base, 'challenges': [{'text': 'Hello', 'category': ['invented']}]},
            {**base, 'challenges': [{'text': 'Hello', 'category': 'invented', 'target': 'right'}]},
        ])
        for payload in invalid:
            with self.subTest(payload=payload):
                response = await events.start_game('a', {'definition': payload})
                self.assertFalse(response['ok'], response)
                self.assertEqual((await events.sync_room('a'))['room'], before)

    async def test_board_shares_categories_but_not_the_text_assigned_to_each_tile(self):
        created = await self.create()
        await self.join(created['room']['code'])
        response = await events.start_game('a', {'definition': categorized_definition()})
        self.assertTrue(response['ok'], response)
        state = response['room']['game_state']
        public_tile = next(tile for tile in state['board']['tiles'] if tile.get('challenge'))
        self.assertIs(public_tile['challenge'], True)
        self.assertEqual(public_tile['challenge_category'], 'invented')
        self.assertIsNone(state['pending_challenge'])
        live = rooms.rooms[created['room']['code']].game_state
        live_tile = next(tile for tile in live.board['tiles'] if tile['id'] == public_tile['id'])
        self.assertEqual(live_tile['challenge'], 'Canvieu tots de lloc a la vida real.')
        public_tile['challenge_category'] = 'Changed'
        state['definition']['challenge_categories'][0]['description'] = 'Changed'
        self.assertEqual(live_tile['challenge_category'], 'invented')
        self.assertEqual(live.definition.challenge_categories[0].description,
                         'La persona a la teva dreta interpreta el missatge.')

    async def test_revealed_category_survives_recovery_and_message_has_no_game_effect(self):
        created = await self.create()
        joined = await self.join(created['room']['code'])
        player = created['session']['player_id']
        guest = joined['session']['player_id']
        board = {
            'tiles': [{'id': 'a', 'type': 'start', 'x': 0, 'y': 0},
                      {'id': 'b', 'type': 'start', 'x': 0, 'y': 2},
                      {'id': 'c', 'type': 'normal', 'x': 1, 'y': 0,
                       'challenge': 'Canvieu tots de lloc a la vida real.', 'challenge_category': 'invented'},
                      {'id': 'end', 'type': 'finish', 'x': 2, 'y': 0}],
            'edges': [{'source': source, 'target': target} for source, target in
                      (('a', 'c'), ('b', 'c'), ('c', 'end'))],
            'starts': {player: 'a', guest: 'b'},
        }
        with patch('rooms.generate_board', return_value=board):
            self.assertTrue((await events.start_game('a', {'definition': categorized_definition()}))['ok'])
        with patch('game.secrets.randbelow', return_value=0):
            await events.roll_dice('a')
        landed = await events.move_piece('a', {'tile_id': 'c'})
        state = landed['room']['game_state']
        pending = state['pending_challenge']
        self.assertEqual(pending['text'], 'Canvieu tots de lloc a la vida real.')
        self.assertEqual(pending['category'], 'invented')
        self.assertEqual(state['positions'], {player: 'c', guest: 'b'})
        self.assertEqual(state, (await events.sync_room('b'))['room']['game_state'])
        await events.disconnect('a', 'transport close')
        recovered = await self.resume(created['session'])
        self.assertEqual(recovered['room']['game_state'], state)
        resolved = await events.resolve_challenge('new-a', {'challenge_id': pending['id'], 'outcome': 'done'})
        after = resolved['room']['game_state']
        self.assertEqual(after['positions'], state['positions'])
        self.assertEqual(after['current_player'], guest)
        self.assertIsNone(after['winner'])
        self.assertIsNone(after['pending_challenge'])

    async def test_legacy_strings_can_mix_with_new_messages_and_empty_categories(self):
        payload = categorized_definition()
        payload['challenges'].append('Un missatge sense categoria')
        definition = GameDefinition.from_dict(payload)
        self.assertEqual(definition.to_dict(), payload)
        board = generate_board(['one', 'two'], definition, seed=7)
        plain = next(tile for tile in board['tiles'] if tile.get('challenge') == 'Un missatge sense categoria')
        self.assertNotIn('challenge_category', plain)
        legacy = {'length': 10, 'encounter_frequency': 0.75, 'allow_backward': True,
                  'challenges': ['Repte antic']}
        self.assertEqual(GameDefinition.from_dict(legacy).challenges, ('Repte antic',))
