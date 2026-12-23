"""Covers drawn for the collections: light, plain drawings, each resting on lines of its book."""

import gzip
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
from sitegen.config import HOME_BOOKS
from sitegen.covers import Covers

FOLDER = ROOT / "assets/covers"
RECORDS = {path.stem: json.loads(path.read_text(encoding="utf-8")) for path in sorted(FOLDER.glob("*.json"))}


def plain(text):
    return re.sub(r"\s+", " ", text)


def text_of(work):
    return plain((ROOT / "archives/authors" / work / "text.txt").read_text(encoding="utf-8"))


class CoverTests(unittest.TestCase):
    def test_every_drawing_has_its_record(self):
        self.assertEqual({path.stem for path in FOLDER.glob("*.svg")}, set(RECORDS))
        self.assertLessEqual(set(HOME_BOOKS), set(RECORDS))

    def test_every_quoted_line_is_in_its_work(self):
        for slug, record in RECORDS.items():
            for quote, work in [(record["line"], record["from"])] + [(e["quote"], e["from"]) for e in record["evidence"]]:
                text = text_of(work)
                for part in re.split(r" / |…", quote):    # lines joined, or words left out between them
                    with self.subTest(slug, quote=quote):
                        self.assertIn(plain(part).strip(" \"“”"), text)

    def test_every_record_says_what_is_shown_and_what_is_invented(self):
        for slug, record in RECORDS.items():
            with self.subTest(slug):
                self.assertGreaterEqual(len(record["evidence"]), 3)
                self.assertTrue(all(e["shown"].strip() for e in record["evidence"]))
                self.assertTrue(record["choices"])
                self.assertTrue(record["about_en"].strip())
                self.assertRegex(record["about"], r"\S[।’]$")
                self.assertLessEqual(len(record["about"]), 400)

    def test_drawings_are_light_and_only_shapes(self):
        for slug in RECORDS:
            data = (FOLDER / f"{slug}.svg").read_bytes()
            with self.subTest(slug):
                self.assertLessEqual(len(gzip.compress(data, 9)), 4500)
                self.assertIn(b'viewBox="0 0 500 700"', data)
                self.assertLessEqual(set(re.findall(rb"<([a-zA-Z]+)", data)), {
                    b"svg", b"g", b"path", b"circle", b"ellipse", b"rect", b"polygon", b"polyline", b"line",
                    b"clipPath", b"mask", b"defs"})
                self.assertFalse(re.search(rb"href|data:|<!--|\bon[a-z]+=|url\((?!#)", data))

    def test_title_and_author_stand_on_the_cover_in_a_readable_size(self):
        for slug, record in RECORDS.items():
            for part, smallest in (("title", 40), ("author", 24)):
                x, y, width = record[part]["box"]
                with self.subTest(slug, part=part):
                    self.assertTrue(0 <= x and x + width <= 500 and 0 <= y <= 670)
                    self.assertGreaterEqual(record[part]["size"], smallest)
                    self.assertRegex(record[part]["color"], r"^#[0-9a-f]{3,6}$")

    def test_the_title_can_be_read_before_the_drawing_arrives(self):
        def light(color):
            color = color.lstrip("#")
            if len(color) == 3:
                color = "".join(c * 2 for c in color)
            parts = [int(color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
            parts = [v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4 for v in parts]
            return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]
        for slug, record in RECORDS.items():
            dark, bright = sorted((light(record["ground"]), light(record["title"]["color"])))
            with self.subTest(slug):
                self.assertGreaterEqual((bright + 0.05) / (dark + 0.05), 3)

    def test_a_book_without_a_drawing_keeps_a_cover_set_in_type(self):
        covers = Covers(ROOT)
        self.assertNotIn("<img", covers.html("no_such_book", "नाम", "लेखक", "../"))
        drawn = covers.html("naso", "नासो", "गुरुप्रसाद मैनाली", "../")
        self.assertIn('src="../covers/naso.svg?v=', drawn)
        self.assertIn('loading="lazy"', drawn)
        self.assertIn(">नासो</b>", drawn)

    def test_a_bracket_of_ours_is_not_part_of_the_title_on_the_cover(self):
        drawn = Covers(ROOT).html("bhikhari_kabitasanggrah", "भिखारी (कवितासङ्ग्रह)", "लेखक", "../")
        self.assertIn(">भिखारी</b>", drawn)

    def test_a_record_may_word_the_author_line_itself(self):
        covers = Covers(ROOT)
        covers.records["naso"] = {**covers.records["naso"], "by": "मैनालीको एउटा कथा"}
        drawn = covers.html("naso", "नासो", "गुरुप्रसाद मैनाली", "../")
        self.assertIn(">मैनालीको एउटा कथा</span>", drawn)
        self.assertNotIn("गुरुप्रसाद मैनाली", drawn)


if __name__ == "__main__":
    unittest.main()
