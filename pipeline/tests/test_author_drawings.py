"""The authors page: every portrait comes with a paragraph, and stays small."""

import gzip
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
from sitegen.config import AUTHOR_WORKS, AUTHORS
from sitegen.introductions import AUTHOR_LINES, AUTHOR_NOTES
from sitegen.pages.authors import BEHIND, HEADS, Drawings, birth_year, life_years, together

DEFAULT = ROOT / "assets/authors" / f"{Drawings.DEFAULT}.svg"
DRAWINGS = sorted(set((ROOT / "assets/authors").glob("*.svg")) - {DEFAULT})


class AuthorDrawingTests(unittest.TestCase):
    def test_every_portrait_is_of_a_known_author_with_a_description(self):
        for path in DRAWINGS:
            with self.subTest(path.stem):
                self.assertIn(path.stem, AUTHORS)
                self.assertTrue(AUTHOR_NOTES.get(path.stem), "add a paragraph to AUTHOR_NOTES")

    def test_every_portrait_and_description_names_its_sources(self):
        sources = (ROOT / "assets/authors/README.md").read_text(encoding="utf-8")
        for author in {path.stem for path in DRAWINGS} | set(AUTHOR_NOTES):
            with self.subTest(author):
                self.assertIn(f"## {author}\n", sources)

    def test_every_author_has_one_paragraph(self):
        self.assertEqual(set(AUTHOR_NOTES), set(AUTHORS))
        for author, note in AUTHOR_NOTES.items():
            with self.subTest(author):
                self.assertTrue(200 <= len(note) <= 560, len(note))
                self.assertNotIn("\n", note)
                self.assertNotIn("  ", note)
                self.assertTrue(note.endswith("।"))

    def test_an_author_without_a_portrait_speaks_in_their_own_words(self):
        drawn = {path.stem for path in DRAWINGS}
        self.assertEqual(set(AUTHOR_LINES), set(AUTHORS) - drawn)
        for author, (work, words) in AUTHOR_LINES.items():
            text = (ROOT / "archives/authors" / author / work / "text.txt").read_text(encoding="utf-8")
            text = text.replace("\u202f", " ")
            with self.subTest(author):
                self.assertIn(words, "\n".join(line.strip() for line in text.splitlines()))

    def test_an_author_without_a_portrait_has_the_default_drawing(self):
        drawings = Drawings(ROOT)
        self.assertNotIn(Drawings.DEFAULT, AUTHORS)
        for author in AUTHORS:
            with self.subTest(author):
                name = author if author not in AUTHOR_LINES else Drawings.DEFAULT
                self.assertIn(f'src="../drawings/{name}.svg?v=', drawings.html(author, "../"))

    def test_everyone_with_a_portrait_has_a_place_in_the_picture(self):
        self.assertEqual(set(HEADS), {path.stem for path in DRAWINGS}, "measure the head of a new portrait")
        self.assertLessEqual(BEHIND, set(HEADS))
        picture = together(list(HEADS), Drawings(ROOT), lambda author: f"नाम {author}")
        strips = [tuple(map(float, found)) for found in re.findall(r'<li style="left:([\d.]+)%;width:([\d.]+)%', picture)]
        self.assertEqual(len(strips), len(HEADS))
        end = 0
        for left, width in strips:    # side by side from edge to edge, so that a press always finds the right person
            self.assertAlmostEqual(left, end, delta=.05)
            self.assertGreater(width, 5)
            end = left + width
        self.assertAlmostEqual(end, 100, delta=.05)
        self.assertEqual(re.findall(r'href="#(\w+)"', picture), list(HEADS))
        self.assertEqual(re.sub(r"<[^>]*>", "", picture).strip(), "", "no names are written in it")
        self.assertEqual(picture.count('aria-label="नाम '), len(HEADS))
        self.assertEqual(together([], Drawings(ROOT), str), "")

    def test_drawings_are_small_and_only_lines(self):
        for path in [*DRAWINGS, DEFAULT]:
            with self.subTest(path.stem):
                data = path.read_bytes()
                self.assertLessEqual(len(gzip.compress(data, 9)), 2400)
                self.assertFalse(re.search(rb"<(script|image|foreignObject|text|style)\b|href|data:", data))
                self.assertIn(b'viewBox="0 0 100 120"', data)

    def test_works_that_stand_for_an_author_exist(self):
        for author, works in AUTHOR_WORKS.items():
            for work in works:
                with self.subTest(f"{author}/{work}"):
                    self.assertTrue((ROOT / "archives/authors" / author / work / "metadata.json").exists())

    def test_years_read_naturally_in_nepali(self):
        self.assertEqual(life_years("c. 1783–after 1834"), "सन् १७८३ तिर – १८३४ पछि")
        self.assertEqual(life_years("born c. 1843–1853"), "जन्म सन् १८४३–१८५३ तिर")
        self.assertEqual(life_years("c. 1900–c. 1966"), "सन् १९०० तिर – १९६६ तिर")
        self.assertEqual(life_years("1909–1959"), "सन् १९०९–१९५९")
        self.assertEqual(birth_year("born c. 1843–1853"), 1843)
        self.assertEqual(birth_year(""), 9999)


if __name__ == "__main__":
    unittest.main()
