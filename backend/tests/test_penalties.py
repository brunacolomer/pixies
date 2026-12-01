import json
import unittest
from dataclasses import FrozenInstanceError
from unittest.mock import patch

import events
import rooms
from definition import DEFAULT_DEFINITION, GameDefinition
from game import GameState, advance_turn, move_back, move_piece, remove_player, resolve_challenge, roll_dice
from test_sessions import RoomTestCase


def penalty_definition(penalty=None):
    return {**DEFAULT_DEFINITION.to_dict(), 'allow_backward': False,
            'challenges': [{'text': 'Prova', 'skip_penalty': penalty}]}


def penalty_board(players=('one', 'two'), penalty=None):
    starts = {player: f'start-{index}' for index, player in enumerate(players)}
    return {
        'tiles': [*({'id': tile, 'type': 'start', 'x': 40, 'y': index}
                    for index, tile in enumerate(starts.values())),
                  {'id': 'first', 'type': 'normal', 'x': 30, 'y': 0},
                  {'id': 'second', 'type': 'normal', 'x': 20, 'y': 0},
                  {'id': 'third', 'type': 'normal', 'x': 10, 'y': 0, 'challenge': 'Prova',
                   **({'skip_penalty': penalty.copy()} if penalty is not None else {})},
                  {'id': 'finish', 'type': 'finish', 'x': 0, 'y': 0}],
        'edges': [*({'source': tile, 'target': 'first'} for tile in starts.values()),
                  *({'source': a, 'target': b} for a, b in
                    (('first', 'second'), ('second', 'third'), ('third', 'finish')))],
        'starts': starts,
    }


def land(game, sid='one'):
    with patch('game.secrets.randbelow', return_value=2):
        roll_dice(game, sid)
    move_piece(game, sid, 'third')


class PenaltyTests(unittest.TestCase):
    def state(self, penalty=None):
        return GameState(penalty_board(penalty=penalty), {'one': 'One', 'two': 'Two'},
                         GameDefinition.from_dict(penalty_definition(penalty)))

    def test_optional_penalties_preserve_legacy_formats_and_are_immutable(self):
        data = {**DEFAULT_DEFINITION.to_dict(), 'challenge_categories': [
            {'id': 'free', 'name': 'Lliure', 'color': '#123456', 'shape': 'star', 'description': ''}],
            'challenges': ['Antic', {'text': 'Categoritzat', 'category': 'free'},
                           {'text': 'Sense categoria', 'skip_penalty': {'type': 'skip_turn'}},
                           {'text': 'Retrocés', 'category': 'free',
                            'skip_penalty': {'type': 'move_back', 'steps': 6}}]}
        definition = GameDefinition.from_dict(data)
        self.assertEqual(definition.to_dict(), data)
        self.assertEqual(GameDefinition.from_dict(json.loads(json.dumps(definition.to_dict()))), definition)
        with self.assertRaises(FrozenInstanceError):
            definition.challenges[2].skip_penalty.type = 'move_back'
        data['challenges'][2]['skip_penalty']['type'] = 'Changed'
        public = definition.to_dict()
        public['challenges'][3]['skip_penalty']['steps'] = 1000
        self.assertEqual(definition.challenges[2].skip_penalty.type, 'skip_turn')
        self.assertEqual(definition.challenges[3].skip_penalty.steps, 6)
        self.assertNotIn('skip_penalty', GameDefinition.from_dict(penalty_definition()).to_dict()['challenges'][0])

    def test_done_and_legacy_skip_never_penalize(self):
        for penalty in (None, {'type': 'skip_turn'}, {'type': 'move_back', 'steps': 6}):
            game = self.state(penalty)
            land(game)
            resolve_challenge(game, 'one', game.pending_challenge['id'], 'done')
            self.assertEqual(game.positions['one'], 'third')
            self.assertEqual(game.skipped_turns, [])
            self.assertEqual(game.current_player, 'two')
        game = self.state()
        land(game)
        resolve_challenge(game, 'one', game.pending_challenge['id'], 'skip')
        self.assertEqual(game.positions['one'], 'third')
        self.assertFalse(game.skipped_turns)

    def test_move_back_clamps_to_own_start_and_ignores_coordinates_and_forward_only_setting(self):
        for steps, destination in ((1, 'second'), (2, 'first'), (3, 'start-0'), (6, 'start-0'), (10000, 'start-0')):
            with self.subTest(steps=steps):
                game = self.state({'type': 'move_back', 'steps': steps})
                land(game)
                resolve_challenge(game, 'one', game.pending_challenge['id'], 'skip')
                self.assertEqual(game.positions['one'], destination)
                self.assertEqual(game.positions['two'], 'start-1')
                self.assertIsNone(game.pending_challenge)
                self.assertIsNone(game.die)
                self.assertEqual(game.current_player, 'two')
                self.assertIsNone(game.winner)

    def test_forced_retreat_does_not_capture_or_activate_challenges_or_curse(self):
        game = self.state({'type': 'move_back', 'steps': 2})
        game.positions['two'] = 'third'
        land(game)
        capture = game.last_event.copy()
        self.assertEqual(capture['kind'], 'capture')
        game.definition = GameDefinition.from_dict({**penalty_definition(), 'curse': {'text': 'Canta'}})
        game.positions['two'] = 'first'
        first = next(tile for tile in game.board['tiles'] if tile['id'] == 'first')
        first.update(challenge='No s’ha d’activar', curse=True)
        game.active_curse = {'player_id': 'one', 'text': 'Canta'}
        resolve_challenge(game, 'one', game.pending_challenge['id'], 'skip')
        self.assertEqual(game.positions, {'one': 'first', 'two': 'first'})
        self.assertIsNone(game.pending_challenge)
        self.assertEqual(game.active_curse, {'player_id': 'one', 'text': 'Canta'})
        self.assertEqual(game.last_event, capture, 'A penalty must not replace or replay the preceding capture.')
        game.active_curse = None
        game.positions['one'] = 'second'
        move_back(game, 'one', 1)
        self.assertIsNone(game.active_curse)
        self.assertIsNone(game.pending_challenge)

    def test_retreat_uses_shortest_route_and_returns_from_another_players_branch(self):
        game = self.state()
        game.board['tiles'].append({'id': 'detour', 'type': 'normal', 'x': -100, 'y': 100})
        game.board['edges'].extend([{'source': 'start-0', 'target': 'detour'},
                                    {'source': 'detour', 'target': 'third'}])
        game.positions['one'] = 'third'
        self.assertEqual(move_back(game, 'one', 1), 1)
        self.assertEqual(game.positions['one'], 'detour')
        self.assertEqual(move_back(game, 'one', 6), 1)
        self.assertEqual(game.positions['one'], 'start-0')
        game.positions['one'] = 'start-1'
        self.assertEqual(move_back(game, 'one', 6), 2)
        self.assertEqual(game.positions['one'], 'start-0')

    def test_skip_turn_is_consumed_once_automatically_without_a_die_roll(self):
        game = self.state({'type': 'skip_turn'})
        land(game)
        resolve_challenge(game, 'one', game.pending_challenge['id'], 'skip')
        self.assertEqual(game.skipped_turns, ['one'])
        self.assertEqual(game.current_player, 'two')
        with self.assertRaises(ValueError):
            roll_dice(game, 'one')
        with patch('game.secrets.randbelow', return_value=0) as random:
            roll_dice(game, 'two')
            move_piece(game, 'two', 'first')
        random.assert_called_once()
        self.assertEqual(game.current_player, 'two')
        self.assertEqual(game.skipped_turns, [])
        self.assertIn('One loses this turn.', game.message)
        advance_turn(game)
        self.assertEqual(game.current_player, 'one')

    def test_all_penalized_players_and_removal_preserve_turn_order(self):
        players = {str(index): f'Player {index}' for index in range(10)}
        game = GameState(penalty_board(players), players)
        game.current_player = '9'
        game.skipped_turns = list(players)
        advance_turn(game)
        self.assertEqual(game.current_player, '0')
        self.assertFalse(game.skipped_turns)
        game.current_player = '4'
        game.skipped_turns = [player for player in players if player != '4']
        remove_player(game, '4')
        self.assertEqual(game.current_player, '5')
        self.assertNotIn('4', game.positions)
        self.assertFalse(game.skipped_turns)
        game.skipped_turns = ['2']
        remove_player(game, '2')
        self.assertFalse(game.skipped_turns)


class PenaltySessionTests(RoomTestCase):
    async def start(self, penalty, sid='a'):
        created = await self.create(sid)
        joined = await self.join(created['room']['code'], f'{sid}-guest')
        players = [created['session']['player_id'], joined['session']['player_id']]
        with patch('rooms.generate_board', return_value=penalty_board(players, penalty)):
            started = await events.start_game(sid, {'definition': penalty_definition(penalty)})
        self.assertTrue(started['ok'])
        with patch('game.secrets.randbelow', return_value=2):
            await events.roll_dice(sid)
        landed = await events.move_piece(sid, {'tile_id': 'third'})
        self.assertTrue(landed['ok'])
        return created, joined, landed['room']['game_state']

    async def test_invalid_penalties_are_rejected_before_room_mutation(self):
        await self.create()
        before = (await events.sync_room('a'))['room']
        values = [True, 1, 'skip_turn', [], {}, {'steps': 3}, {'type': 'unknown'},
                  {'type': []}, {'type': 'skip_turn', 'steps': None},
                  {'type': 'skip_turn', 'extra': True}, {'type': 'move_back'},
                  *({'type': 'move_back', 'steps': value} for value in (None, True, 0, -1, 1.5, '6')),
                  {'type': 'move_back', 'steps': 6, 'extra': True}]
        for penalty in values:
            with self.subTest(penalty=penalty):
                response = await events.start_game('a', {'definition': penalty_definition(penalty)})
                self.assertFalse(response['ok'], response)
                self.assertEqual((await events.sync_room('a'))['room'], before)

    async def test_penalty_recovery_privacy_permissions_and_removal(self):
        created, joined, state = await self.start({'type': 'skip_turn'})
        player = created['session']['player_id']
        self.assertTrue(all('skip_penalty' not in tile for tile in state['board']['tiles']))
        pending = state['pending_challenge']
        self.assertEqual(pending['skip_penalty'], {'type': 'skip_turn'})
        await events.disconnect('a', 'transport close')
        recovered = await self.resume(created['session'])
        self.assertEqual(recovered['room']['game_state'], state)
        payload = {'challenge_id': pending['id'], 'outcome': 'skip'}
        for sid, data in (('a', payload), ('a-guest', payload),
                          ('new-a', {**payload, 'challenge_id': 'old'})):
            self.assertFalse((await events.resolve_challenge(sid, data))['ok'])
        self.assertEqual((await events.sync_room('new-a'))['room']['game_state'], state)
        result = await events.resolve_challenge('new-a', payload)
        self.assertTrue(result['ok'])
        self.assertEqual(result['room']['game_state']['skipped_turns'], [player])
        self.assertFalse((await events.resolve_challenge('new-a', payload))['ok'])
        await events.disconnect('new-a', 'transport close')
        recovered = await self.resume(created['session'], 'again-a')
        self.assertEqual(recovered['room']['game_state'], result['room']['game_state'])
        await events.disconnect('again-a', 'transport close')
        rooms.rooms[created['room']['code']].host_id = joined['session']['player_id']
        removed = await events.remove_absent('a-guest', {'player_id': player})
        self.assertTrue(removed['ok'])
        self.assertEqual(removed['room']['game_state']['skipped_turns'], [])
        self.assertEqual((await self.resume(created['session']))['code'], 'invalid_session')

    async def test_host_skipping_an_absent_challenge_does_not_apply_its_penalty(self):
        for index, penalty in enumerate(({'type': 'skip_turn'}, {'type': 'move_back', 'steps': 6})):
            sid = f'host-{index}'
            created, joined, state = await self.start(penalty, sid)
            player = created['session']['player_id']
            await events.disconnect(sid, 'transport close')
            rooms.rooms[created['room']['code']].host_id = joined['session']['player_id']
            response = await events.skip_absent_turn(f'{sid}-guest', {'player_id': player})
            self.assertTrue(response['ok'])
            after = response['room']['game_state']
            self.assertEqual(after['positions'], state['positions'])
            self.assertFalse(after['skipped_turns'])
            self.assertIsNone(after['pending_challenge'])
