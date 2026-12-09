"""Checks for the two upstream row formats and independent spelling aliases."""
import unittest

from aksharantar import parse_row
from translit_keys import normalize, word_keys


class TypingDataTests(unittest.TestCase):
    def test_upstream_rows(self):
        for text in ['{"native word":"नाम","score":null}', "{'native word':'नाम','score':None}"]:
            self.assertEqual(parse_row(text), {'native word': 'नाम', 'score': None})

    def test_more_than_one_attested_surface(self):
        variants = ['hajur', 'hazoor', 'hjr']
        self.assertTrue({normalize(s) for s in variants} <= word_keys('हजुर', variants))
        self.assertIn(normalize('hajur'), word_keys('हजुर', 'hajur'))


if __name__ == '__main__':
    unittest.main()
