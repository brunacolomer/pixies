import unittest
from dataclasses import asdict, replace
from unittest.mock import patch

from board import generate_board
from definition import DEFAULT_DEFINITION
from game import GameState, move_piece, roll_dice


class GeneratedBoardMovementTests(unittest.TestCase):
    def setUp(self):
        players = {str(i): f'Player {i}' for i in range(6)}
        self.game = GameState(board=generate_board(list(players), seed=7), players=players)

    def neighbor(self, tile):
        return next(edge['target'] if edge['source'] == tile else edge['source']
                    for edge in self.game.board['edges'] if tile in (edge['source'], edge['target']))

    def test_steps_and_capture_use_edges_independently_of_coordinates(self):
        target = self.neighbor(self.game.positions['0'])
        self.game.positions['1'] = target
        with patch('game.secrets.randbelow', return_value=0):
            roll_dice(self.game, '0')
        self.assertEqual(self.game.valid_moves, [target])
        move_piece(self.game, '0', target)
        self.assertEqual(self.game.positions['0'], target)
        self.assertEqual(self.game.positions['1'], self.game.board['starts']['1'])
        self.assertEqual(self.game.current_player, '1')
        self.assertIsNone(self.game.die)
        event = self.game.last_event
        self.assertEqual(event['kind'], 'capture')
        self.assertEqual(event['player_id'], '0')
        self.assertEqual(event['captured_ids'], ['1'])
        with patch('game.secrets.randbelow', return_value=0):
            roll_dice(self.game, '1')
        self.assertEqual(self.game.last_event, event, 'A roll must not erase or repeat a capture.')

    def test_repeated_captures_get_distinct_ids_and_invalid_moves_preserve_event(self):
        target = self.neighbor(self.game.positions['0'])
        ids = []
        for _ in range(2):
            self.game.current_player = '0'
            self.game.positions['0'] = self.game.board['starts']['0']
            self.game.positions['1'] = target
            with patch('game.secrets.randbelow', return_value=0):
                roll_dice(self.game, '0')
            move_piece(self.game, '0', target)
            ids.append(self.game.last_event['id'])
        self.assertNotEqual(*ids)
        before = asdict(self.game)
        with self.assertRaises(ValueError):
            move_piece(self.game, '1', target)
        self.assertEqual(asdict(self.game), before)

    def test_ordinary_movement_does_not_create_an_announcement(self):
        target = self.neighbor(self.game.positions['0'])
        with patch('game.secrets.randbelow', return_value=0):
            roll_dice(self.game, '0')
        move_piece(self.game, '0', target)
        self.assertIsNone(self.game.last_event)

    def test_invalid_destination_does_not_change_state(self):
        with patch('game.secrets.randbelow', return_value=0):
            roll_dice(self.game, '0')
        before = asdict(self.game)
        finish = next(t['id'] for t in self.game.board['tiles'] if t['type'] == 'finish')
        with self.assertRaises(ValueError):
            move_piece(self.game, '0', finish)
        self.assertEqual(asdict(self.game), before)

    def test_finish_cannot_be_entered_before_the_last_step(self):
        finish = next(t['id'] for t in self.game.board['tiles'] if t['type'] == 'finish')
        self.game.positions['0'] = self.neighbor(finish)
        with patch('game.secrets.randbelow', return_value=1):
            roll_dice(self.game, '0')
        self.assertNotIn(finish, self.game.valid_moves)
        with self.assertRaises(ValueError):
            move_piece(self.game, '0', finish)

    def test_exact_roll_to_finish_declares_winner(self):
        finish = next(t['id'] for t in self.game.board['tiles'] if t['type'] == 'finish')
        self.game.positions['0'] = self.neighbor(finish)
        with patch('game.secrets.randbelow', return_value=0):
            roll_dice(self.game, '0')
        self.assertIn(finish, self.game.valid_moves)
        move_piece(self.game, '0', finish)
        self.assertEqual(self.game.winner, '0')
        self.assertIsNone(self.game.current_player)
        self.assertEqual(self.game.last_event['kind'], 'victory')
        self.assertEqual(self.game.last_event['player_id'], '0')


class DirectionTests(unittest.TestCase):
    def make_game(self, allow_backward):
        # Display coordinates deliberately run opposite to edge direction.
        board = {
            'tiles': [{'id': tile, 'type': kind, 'x': x, 'y': 0}
                      for tile, kind, x in (('a', 'start', 3), ('b', 'normal', 2),
                                            ('c', 'normal', 1), ('end', 'finish', 0))],
            'edges': [{'source': a, 'target': b} for a, b in (('a', 'b'), ('b', 'c'), ('c', 'end'))],
            'starts': {'one': 'a', 'two': 'a'},
        }
        return GameState(board, {'one': 'One', 'two': 'Two'},
                         replace(DEFAULT_DEFINITION, allow_backward=allow_backward))

    def test_backward_setting_changes_roll_and_server_rejects_reverse_move(self):
        for allow_backward, expected in ((True, ['a', 'c']), (False, ['c'])):
            with self.subTest(allow_backward=allow_backward):
                state = self.make_game(allow_backward)
                state.positions['one'] = 'b'
                with patch('game.secrets.randbelow', return_value=0):
                    roll_dice(state, 'one')
                self.assertEqual(state.valid_moves, expected)
                if not allow_backward:
                    before = asdict(state)
                    with self.assertRaises(ValueError):
                        move_piece(state, 'one', 'a')
                    self.assertEqual(asdict(state), before)
                move_piece(state, 'one', 'a' if allow_backward else 'c')
                self.assertEqual(state.positions['one'], 'a' if allow_backward else 'c')

    def test_forward_only_preserves_capture_exact_finish_and_skips_overshoot(self):
        state = self.make_game(False)
        state.positions.update(one='b', two='c')
        with patch('game.secrets.randbelow', return_value=0):
            roll_dice(state, 'one')
        move_piece(state, 'one', 'c')
        self.assertEqual(state.positions['two'], 'a')
        state.current_player = 'one'
        with patch('game.secrets.randbelow', return_value=1):
            roll_dice(state, 'one')
        self.assertIsNone(state.die)
        self.assertEqual(state.current_player, 'two')
        self.assertIsNone(state.winner)
        state.current_player = 'one'
        with patch('game.secrets.randbelow', return_value=0):
            roll_dice(state, 'one')
        move_piece(state, 'one', 'end')
        self.assertEqual(state.winner, 'one')
