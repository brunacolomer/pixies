import json
from dataclasses import FrozenInstanceError
from pathlib import Path
from unittest.mock import patch

import events
import rooms
from board import generate_board
from definition import DEFAULT_DEFINITION, GameDefinition
from test_sessions import RoomTestCase


class DefinitionTests(RoomTestCase):
    async def test_example_games_start_with_all_optional_features_for_different_group_sizes(self):
        for filename in ('example_game.json', 'example_expedition.json'):
            payload = json.loads(Path(__file__).parents[1].joinpath(filename).read_text())
            definition = GameDefinition.from_dict(payload)
            for count in (2, 6, 10):
                with self.subTest(game=filename, players=count):
                    host = f'{filename}-{count}'
                    created = await self.create(host, host)
                    for index in range(1, count):
                        await self.join(created['room']['code'], f'{host}-{index}', f'Player {index}')
                    response = await events.start_game(host, {'definition': payload})
                    self.assertTrue(response['ok'], response)
                    state = response['room']['game_state']
                    self.assertEqual(state['definition'], definition.to_dict())
                    tiles = state['board']['tiles']
                    self.assertEqual(sum(bool(tile.get('challenge')) for tile in tiles), len(definition.challenges))
                    self.assertEqual(sum(bool(tile.get('curse')) for tile in tiles), definition.curse.tiles)
                    self.assertEqual({tile.get('challenge_category') for tile in tiles if tile.get('challenge_category')},
                                     {category.id for category in definition.challenge_categories})
                    self.assertTrue(all(tile['type'] == 'normal' for tile in tiles if tile.get('challenge') or tile.get('curse')))
                    self.assertTrue(all(not tile.get('challenge') for tile in tiles if tile.get('curse')))

    async def test_invalid_definitions_are_rejected_without_starting_or_mutating_room(self):
        await self.create()
        before = (await events.sync_room('a'))['room']
        default = DEFAULT_DEFINITION.to_dict()
        invalid = [None, [], 'code()', {}, {**default, 'unknown': True},
                   {key: value for key, value in default.items() if key != 'length'}]
        for field, values in (
            ('length', (True, '10', 10.0, 0, 5, 31, 10**100)),
            ('encounter_frequency', (True, '0.5', None, -0.1, 1.1, float('nan'), float('inf'))),
            ('allow_backward', (0, 1, 'false', None, [])),
            ('challenges', (None, 'text', {}, (), [True], [1], [[]], [''], ['  \n'],
                            ['x' * 241], ['x'] * 21)),
        ):
            invalid.extend({**default, field: value} for value in values)
        for value in invalid:
            with self.subTest(definition=value):
                response = await events.start_game('a', {'definition': value})
                self.assertFalse(response['ok'])
                self.assertEqual((await events.sync_room('a'))['room'], before)
        for payload in ([], 'invalid', 1):
            self.assertFalse((await events.start_game('a', payload))['ok'])

    async def test_host_starts_with_validated_definition_and_snapshot_survives_changes_and_recovery(self):
        created = await self.create()
        await self.join(created['room']['code'])
        payload = {'length': 6, 'encounter_frequency': 0, 'allow_backward': False}
        self.assertFalse((await events.start_game('b', {'definition': payload}))['ok'])
        response = await events.start_game('a', {'definition': payload})
        self.assertTrue(response['ok'], response)
        state = response['room']['game_state']
        original = GameDefinition.from_dict(payload).to_dict()
        self.assertEqual(state['definition'], original)
        json.dumps(response, allow_nan=False)
        match = rooms.rooms[created['room']['code']].game_state
        with self.assertRaises(FrozenInstanceError):
            match.definition.length = 30
        payload.update(length=30, encounter_frequency=1, allow_backward=True)
        state['definition']['length'] = 30
        self.assertEqual((await events.sync_room('a'))['room']['game_state']['definition'], original)
        await events.roll_dice('a')
        await events.disconnect('a', 'transport close')
        recovered = await self.resume(created['session'])
        self.assertEqual(recovered['room']['game_state']['definition'], original)
        self.assertFalse((await events.start_game('new-a', {'definition': payload}))['ok'])
        await self.create('other', 'Other')
        second = await events.start_game('other', {'definition': payload})
        self.assertTrue(second['ok'], second)
        self.assertEqual(second['room']['game_state']['definition'], GameDefinition.from_dict(payload).to_dict())
        self.assertEqual(match.definition.to_dict(), original)
        self.assertNotEqual(second['room']['game_state']['board'], match.board)

    async def test_omitting_definition_uses_default_json_for_board_and_moves(self):
        created = await self.create()
        player = created['session']['player_id']
        expected = generate_board([player], seed=7)
        with patch('rooms.generate_board', return_value=expected) as generate:
            response = await events.start_game('a')
        self.assertTrue(response['ok'], response)
        generate.assert_called_once_with([player], DEFAULT_DEFINITION)
        self.assertEqual(response['room']['game_state']['definition'], DEFAULT_DEFINITION.to_dict())
        definition = GameDefinition.from_dict(response['room']['game_state']['definition'])
        self.assertEqual(generate_board([player], definition, seed=7), expected)
