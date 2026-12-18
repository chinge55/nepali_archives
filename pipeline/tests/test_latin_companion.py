import json
import sys
import tempfile
import unittest
from pathlib import Path

PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))

from sitegen.text import is_heading, paginate_sections, work_html
from sitegen.pages.catalogue import split_companions
from pipeline.validate import validate_authors

STANZA = "\n".join(f"Line {n} of a long English stanza about the hermitage" for n in range(80))


class LatinTextTests(unittest.TestCase):
    def test_all_caps_word_heading_anywhere_but_not_separators(self):
        self.assertTrue(is_heading("CANTO ONE"))
        self.assertFalse(is_heading("X X X"))

    def test_title_case_heading_only_in_latin_work(self):
        self.assertFalse(is_heading("Dushyanta's Hunt"))
        self.assertTrue(is_heading("Dushyanta's Hunt", latin=True))
        self.assertIn('<h2 class="sec">Dushyanta&#x27;s Hunt</h2>', work_html("Dushyanta's Hunt", verse=True, latin=True))

    def test_cantos_paginate_and_front_poem_keeps_its_own_page(self):
        text = "To The Reader\n\n" + STANZA + "\n\nCANTO ONE\n\nThe Hunt\n\n" + STANZA + "\n\nCANTO TWO\n\n" + STANZA
        labels = [s.label for s in paginate_sections(text, latin=True)]
        self.assertEqual(labels, ["To The Reader", "CANTO ONE", "CANTO TWO"])


class CompanionTests(unittest.TestCase):
    def test_companion_listed_beneath_host_only_when_host_present(self):
        host = ({"id": "shakuntala"}, {"title": "शाकुन्तल"})
        comp = ({"id": "shakuntala_english"}, {"title": "Shakuntala", "companion_of": "shakuntala"})
        rest, hosted = split_companions([host, comp])
        self.assertEqual([w["id"] for w, _ in rest], ["shakuntala"])
        self.assertEqual([w["id"] for w, _ in hosted["shakuntala"]], ["shakuntala_english"])
        rest, hosted = split_companions([comp])
        self.assertEqual([w["id"] for w, _ in rest], ["shakuntala_english"])

    def test_validation_of_latin_text_and_companion(self):
        base = json.loads((PIPELINE.parent / "archives/authors/devkota/shakuntala_english/metadata.json").read_text())
        with tempfile.TemporaryDirectory() as tmp:
            authors = Path(tmp) / "authors"
            def work(slug, text, **changes):
                folder = authors / "devkota" / slug
                folder.mkdir(parents=True)
                meta = dict(base, id=slug, formats=dict(base["formats"], pdf=None), **changes)
                for key in [k for k, v in changes.items() if v is None]:
                    meta.pop(key)
                (folder / "metadata.json").write_text(json.dumps(meta), encoding="utf-8")
                (folder / "text.txt").write_text(text, encoding="utf-8")
            work("host", "नेपाली पाठ", language="ne", script="Devanagari", companion_of=None)
            work("english", "English text", companion_of="host")
            work("nolang", "English text", language="ne", companion_of="host")
            work("orphan", "English text", companion_of="missing")
            _, _, errors = validate_authors(authors)
        joined = "\n".join(errors)
        self.assertFalse([e for e in errors if "/devkota/english:" in e or "/devkota/host:" in e], errors)
        self.assertIn("must declare its language", joined)
        self.assertIn("companion_of 'missing'", joined)


if __name__ == "__main__":
    unittest.main()
