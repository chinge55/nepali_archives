import json
import sys
import unittest
from pathlib import Path

PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))
from sitegen.pages.works import RELATED_GROUPS, related_work_link


class RelatedWorkTests(unittest.TestCase):
    def test_editorial_excerpts_match_the_destination_text(self):
        for author, groups in RELATED_GROUPS.items():
            for group in groups:
                for slug, excerpt in group.items():
                    with self.subTest(author=author, slug=slug):
                        directory = PIPELINE.parent / "archives" / "authors" / author / slug
                        meta = json.loads((directory / "metadata.json").read_text(encoding="utf-8"))
                        text = (directory / meta["formats"]["txt"]).read_text(encoding="utf-8")
                        self.assertTrue(excerpt.strip())
                        self.assertIn(excerpt, text)

    def test_stale_excerpt_leaves_a_working_link(self):
        meta = {"title": "पैसा", "genre": ["kavita"]}
        link = related_work_link("paisa", meta, "नयाँ पाठ", "पुरानो पाठ")
        self.assertIn('href="../paisa/"', link)
        self.assertIn("पैसा", link)
        self.assertNotIn("<q", link)
        self.assertNotIn("aria-describedby", link)
