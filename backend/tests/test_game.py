import unittest
from dataclasses import asdict
from unittest.mock import patch

from board import generate_board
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
