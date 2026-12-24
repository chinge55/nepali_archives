import copy
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest

PIPELINE = Path(__file__).resolve().parents[1]
ROOT = PIPELINE.parent
sys.path.insert(0, str(PIPELINE))

from prosody import FREE_VERSE, load_metres, published_metres, published_prosody
from sitegen.beat import load_beats, matras, parse, plain, timed, wave
from sitegen.pages.prosody import passage_notes, passage_places
from sitegen.prosody_guides import load_guides, metre_guide


class ProsodyGuideTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.metres = {**load_metres(), FREE_VERSE["id"]: FREE_VERSE}
        cls.guides = load_guides(ROOT, cls.metres)

    def example_catalogue(self, identifier):
        example = self.guides[identifier]["example"]
        work = {"path": example["work"]}
        directory = ROOT / work["path"]
        meta = json.loads((directory / "metadata.json").read_text())
        text = (directory / "text.txt").read_text()
        annotation = published_prosody(meta, text)
        targets = [{**passage, "url": "authors/example/1/#chhanda-" + passage["id"]}
                   for passage in annotation.get("passages", [])]
        return SimpleNamespace(records=[(work, meta, text)], extras={work["path"]: {
            "prosody": annotation, "prosody_targets": targets}})

    def test_every_catalogue_entry_and_free_verse_has_a_guide(self):
        self.assertEqual(set(self.guides), set(self.metres))
        for identifier, guide in self.guides.items():
            with self.subTest(identifier=identifier):
                self.assertGreaterEqual(len(guide["reading"]), 2)
                self.assertTrue(guide["description"])
                self.assertTrue(guide["structure"])

    def test_the_waves_are_the_example_lines_in_the_order_of_their_metre(self):
        beats = load_beats(ROOT)
        self.assertEqual(set(beats), set(self.metres) - {FREE_VERSE["id"]})
        for identifier, lines in beats.items():
            with self.subTest(identifier=identifier):
                self.assertEqual([plain(line) for line in lines],
                                 [" ".join(line.split()) for line in self.guides[identifier]["example"]["lines"]])
                metre = self.metres[identifier]
                patterns = [metre["pattern"]] if "pattern" in metre else metre.get("patterns", [])
                for line in lines:
                    weights = "".join(" LG"[weight] for part in parse(line) for word in part for _, weight, _ in word)
                    if patterns:
                        self.assertIn(weights, patterns)
                    self.assertEqual("".join(weights.split()) == "", metre["kind"] == "folk")    # sung lines are only counted

    def test_a_long_syllable_takes_twice_the_time_of_a_short_one(self):
        self.assertEqual((matras("क1"), matras("का2"), matras("क1 का2 | क1")), (1, 2, 4))
        self.assertIn('viewBox="0 -14 10 31"', wave("क1"))
        self.assertIn('viewBox="0 -14 20 31"', wave("का2"))
        self.assertIn('viewBox="0 -14 39 31"', wave("का2 | क1"))    # and the breath between them
        shown = timed("का2क1 | <1")
        self.assertEqual((shown.count("<svg"), shown.count('class="part breath"')), (2, 2))
        self.assertIn('<i class="m2">का</i><i class="m1">क</i>', shown)
        self.assertNotIn("<1", shown)

    def test_a_name_is_explained_only_with_a_source(self):
        self.assertNotIn("meaning", self.guides["jhyaure"])
        guide = self.guides["shardul"]
        self.assertIn(guide["meaning"]["source"], metre_guide("shardul", self.metres["shardul"], guide, self.example_catalogue("shardul")))

    def test_a_metre_is_named_where_it_begins_and_only_once(self):
        text = "पहिलो हरफ\nदोस्रो हरफ\n\nअर्को हरफ\n\n(मालिनी)\nछापिएको नाम\n\nफेरि उही\nअन्तिम हरफ"
        named = lambda metre, start, end: {"metre": metre, "start": start, "end": end}
        passages = [named("shardul", "पहिलो हरफ", "दोस्रो हरफ"), named("shardul", "अर्को हरफ", "अर्को हरफ"),
                    named("malini", "छापिएको नाम", "छापिएको नाम"), named("shardul", "फेरि उही", "अन्तिम हरफ")]
        self.assertEqual(passage_notes({"passages": passages}, self.metres, text),
                         {"पहिलो हरफ": "छन्द: शार्दूलविक्रीडित", "फेरि उही": "छन्द: शार्दूलविक्रीडित"})

    def test_a_repeated_first_line_still_carries_the_name(self):
        text = "टेक हरफ\nपहिलो पद\n\nटेक हरफ"
        passages = [{"metre": "shardul", "start": "पहिलो पद", "end": "पहिलो पद"}]
        self.assertEqual(passage_notes({"passages": passages}, self.metres, text), {"टेक हरफ": "छन्द: शार्दूलविक्रीडित"})

    def test_a_metre_is_listed_once_for_each_page(self):
        targets = [{"metre": "malini", "url": url} for url in ("w/1/#a", "w/1/#b", "w/2/#c")]
        self.assertEqual([t["url"] for t in passage_places(targets)["malini"]], ["w/1/#a", "w/2/#c"])

    def test_examples_preserve_reviewed_source_text_and_scope(self):
        for identifier, guide in self.guides.items():
            with self.subTest(identifier=identifier):
                catalogue = self.example_catalogue(identifier)
                work, _, text = catalogue.records[0]
                annotation = catalogue.extras[work["path"]]["prosody"]
                excerpt = "\n".join(guide["example"]["lines"])
                self.assertIn(excerpt, text)
                self.assertIn(identifier, published_metres(annotation))
                rendered = metre_guide(identifier, self.metres[identifier], guide, catalogue)
                self.assertIn('<details class="metre-guide" id="chhanda-parichaya">', rendered)
                self.assertIn('<blockquote>', rendered)
                self.assertNotIn('<script', rendered)
                if annotation["kind"] == "mixed":
                    self.assertIn('#chhanda-', rendered)

    def test_changed_example_or_classification_is_rejected(self):
        catalogue = self.example_catalogue("shardul")
        guide = copy.deepcopy(self.guides["shardul"])
        guide["example"]["lines"] = ["यो स्रोतमा नभएको पाउ हो"]
        with self.assertRaisesRegex(ValueError, "differs from source"):
            metre_guide("shardul", self.metres["shardul"], guide, catalogue)
        catalogue.extras[catalogue.records[0][0]["path"]]["prosody"] = None
        with self.assertRaisesRegex(ValueError, "no longer reviewed"):
            metre_guide("shardul", self.metres["shardul"], self.guides["shardul"], catalogue)

    def test_example_cannot_borrow_another_metre_passage_in_a_mixed_work(self):
        catalogue = self.example_catalogue("shardul")
        for target in catalogue.extras[catalogue.records[0][0]["path"]]["prosody_targets"]:
            if target["metre"] == "shardul":
                target["start"] = target["end"]
        with self.assertRaisesRegex(ValueError, "outside the reviewed passage"):
            metre_guide("shardul", self.metres["shardul"], self.guides["shardul"], catalogue)

    def test_small_catalogue_still_gets_a_guide_without_an_absent_example(self):
        rendered = metre_guide("malini", self.metres["malini"], self.guides["malini"],
                               SimpleNamespace(records=[], extras={}))
        self.assertIn("कसरी पढ्ने?", rendered)
        self.assertNotIn("<blockquote>", rendered)
        self.assertIn("../../kavita-lekhan/?metre=malini", rendered)

    def test_flexible_forms_have_writer_links_without_fixed_templates(self):
        for identifier in ["muktachhanda", "viyogini", "giti", "aupachchhandasika", "jhyaure"]:
            rendered = metre_guide(identifier, self.metres[identifier], self.guides[identifier],
                                   self.example_catalogue(identifier))
            self.assertNotIn('class="metre-pattern"', rendered)
            self.assertIn("kavita-lekhan/?metre=" + identifier, rendered)

    def test_guide_copy_is_escaped(self):
        guide = copy.deepcopy(self.guides["malini"])
        guide["structure"] = '<script>alert("copy")</script>'
        rendered = metre_guide("malini", self.metres["malini"], guide,
                               SimpleNamespace(records=[], extras={}))
        self.assertIn("&lt;script&gt;", rendered)
        self.assertNotIn("<script>", rendered)
