import json
import tempfile
import unittest
from pathlib import Path

import jsonschema

from pipeline.gaps import iter_gaps, validate_gaps

ROOT = Path(__file__).resolve().parents[2]
SCHEMA = json.loads((ROOT / "metadata.schema.json").read_text(encoding="utf-8"))
GAP_SCHEMA = SCHEMA["properties"]["text"]["properties"]["gaps"]


def record(**overrides):
    base = {
        "id": "gap-1",
        "status": "open",
        "marker": "[…]",
        "context": "पसी आ[…]एर आत्मलीन",
        "page": 22,
        "folio": "२०४",
        "cause": "ink-loss",
        "extent": "about one word",
        "conjecture": None,
        "checked_in": "fixture.pdf, 300 dpi, 4x crop",
        "checked_on": "2026-12-18",
    }
    base.update(overrides)
    return base


class GapValidationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.work = Path(self.tmp.name) / "author" / "work"
        self.work.mkdir(parents=True)

    def tearDown(self):
        self.tmp.cleanup()

    def check(self, text, gaps):
        (self.work / "text.txt").write_text(text, encoding="utf-8")
        return validate_gaps(self.work, {"text": {"gaps": gaps}})

    def test_text_without_markers_or_records_is_fine(self):
        self.assertEqual(self.check("त्यसैले म आश्रमभित्र पसी", []), [])

    def test_matching_marker_and_record_pass(self):
        text = "त्यसैले म आश्रमभित्र पसी आ[…]एर आत्मलीन हुँदै"
        self.assertEqual(self.check(text, [record()]), [])

    def test_marker_without_record_fails(self):
        errors = self.check("पसी आ[…]एर आत्मलीन", [])
        self.assertTrue(any("1 '[…]' marker" in e for e in errors), errors)

    def test_record_without_marker_fails(self):
        errors = self.check("पसी आग्रह गएर आत्मलीन", [record()])
        self.assertTrue(any("exactly once" in e for e in errors), errors)
        self.assertTrue(any("0 '[…]' marker" in e for e in errors), errors)

    def test_ambiguous_context_fails(self):
        text = "पसी आ[…]एर आत्मलीन । पसी आ[…]एर आत्मलीन"
        gaps = [record(), record(id="gap-2")]
        errors = self.check(text, gaps)
        self.assertTrue(any("found 2" in e for e in errors), errors)

    def test_markers_are_counted_per_kind(self):
        text = "ट्वा[?]ल पर्‍यो । भ[…]ी संसार"
        gaps = [
            record(marker="[?]", context="ट्वा[?]ल"),
            record(id="gap-2", context="भ[…]ी संसार"),
        ]
        self.assertEqual(self.check(text, gaps), [])
        wrong = [record(context="ट्वा[?]ल"), record(id="gap-2", context="भ[…]ी संसार")]
        self.assertTrue(self.check(text, wrong))

    def test_filled_gap_is_not_matched_against_text(self):
        filled = record(
            status="filled",
            filled_text="आग्रह",
            filled_from="second copy, same edition, p. २०४",
            filled_on="2027-03-01",
        )
        self.assertEqual(self.check("पसी आग्रहएर आत्मलीन", [filled]), [])

    def test_duplicate_ids_fail(self):
        text = "क[…]ख । ग[…]घ"
        gaps = [record(context="क[…]ख"), record(context="ग[…]घ")]
        self.assertTrue(any("duplicate id" in e for e in self.check(text, gaps)))

    def test_schema_accepts_open_and_requires_fill_details(self):
        jsonschema.validate([record()], GAP_SCHEMA)
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate([record(status="filled")], GAP_SCHEMA)
        with self.assertRaises(jsonschema.ValidationError):
            jsonschema.validate([record(marker="[...]")], GAP_SCHEMA)

    def test_iter_gaps_lists_open_records(self):
        (self.work / "text.txt").write_text("पसी आ[…]एर आत्मलीन", encoding="utf-8")
        metadata = {"title": "fixture", "text": {"gaps": [record()]}, "formats": {"pdf": "src.pdf"}}
        (self.work / "metadata.json").write_text(json.dumps(metadata), encoding="utf-8")
        listed = list(iter_gaps(Path(self.tmp.name)))
        self.assertEqual([g["id"] for g in listed], ["gap-1"])
        self.assertEqual(listed[0]["work"], "author/work")
        self.assertEqual(listed[0]["source_file"], "src.pdf")


if __name__ == "__main__":
    unittest.main()
