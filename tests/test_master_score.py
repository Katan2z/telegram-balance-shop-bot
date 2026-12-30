import unittest
from unittest.mock import patch
import bot_supabase as bot


class MasterScore(unittest.TestCase):
    def test_scoring(self):
        self.assertEqual(bot.master_score(2, 2), 260)
        self.assertEqual(bot.master_score(7, 0), 900)
        for args in [(0, 0), (1, 2), (10000, 0)]:
            with self.assertRaises(ValueError):
                bot.master_score(*args)

    def test_profile_and_personal_best(self):
        with patch.object(bot.db, "request", side_effect=[
            [], [{"id": 7}], [{"value": '{"points":260}'}], [{"id": 7}], []
        ]), patch.object(bot.db, "set_setting") as save:
            bot.publish_master_score(123, 1, 1)
            bot.publish_master_score(123, 1, 1)
            save.assert_not_called()
            bot.publish_master_score(123, 2, 2)
            save.assert_called_once_with("bk8master1-7", '{"points": 260, "orders": 2}')
