import copy
from datetime import date
import hashlib
import json
from pathlib import Path
import struct
import tempfile
import unittest
import zlib

# Imported as a module so unittest does not collect its test cases again here.
from pipeline.tests import test_site_build
from author_profiles import image_size, load_profile, validate_profile
from check_site_links import find_broken_links
from sitegen.pages.authors import event_date
from sitegen.seo import audit_site

ROOT = Path(__file__).resolve().parents[2]
TODAY = date(2026, 8, 13)


def png(width=2, height=3):
    def chunk(kind, data):
        return (struct.pack(">I", len(data)) + kind + data
                + struct.pack(">I", zlib.crc32(kind + data)))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(b"\0" * (width + 1) * height)) + chunk(b"IEND", b""))


def image(file="portrait.png"):
    return {
        "file": file, "width": 2, "height": 3, "sha256": hashlib.sha256(png()).hexdigest(),
        "kind": "photograph", "alt": "परीक्षण तस्बिर", "creator": None, "date": "वि.सं. २०००",
        "credit": "परीक्षण पुस्तकालय", "source_url": "https://example.org/photo",
        "identification": "Fixture.",
        "rights": {"status": "public-domain", "label": "सार्वजनिक डोमेन", "basis": "Fixture."},
    }


def full_profile():
    return {
        "id": "test_author",
        "names": {"ne": "परीक्षण लेखक", "roman": "Parikshan Lekhak", "also": ["Tester"]},
        "group": "heritage",
        "review": {"status": "reviewed", "date": "2026-01-02"},
        "life": {"born": {"ad": "1900-01-02", "bs": "1956", "place": "काठमाडौँ", "sources": ["one"]},
                 "died": {"ad": "1950", "sources": ["one"]}},
        "biography": {"en": [{"text": "English <life>.", "sources": ["one", "two"]}],
                      "ne": [{"text": "नेपाली जीवनी।", "sources": ["two"]}]},
        "portrait": image(),
        "books": [
            {"title": "पहिलो पुस्तक", "title_en": "First Book", "form": "poetry", "kind": "कवितासङ्ग्रह",
             "featured": True, "description": "पहिलो विवरण।", "cover_missing": "Fixture.", "first_published": {"ad": 1940}, "work": "verse_work", "sources": ["one"]},
            {"title": "दोस्रो पुस्तक", "form": "stories", "kind": "कथासङ्ग्रह", "featured": True,
             "description": "दोस्रो विवरण।", "first_published": {"ad": 1960}, "collection": "परीक्षण सङ्ग्रह",
             "cover": image("cover.png"), "sources": ["two"]},
            {"title": "वर्ष नभएको", "form": "drama", "sources": ["two"]},
        ],
        "recognition": [{"title": "पुरस्कार", "text": "परीक्षण पुरस्कार पाए।", "sources": ["one"]}],
        "famous_works": [{"title": "चर्चित कविता", "kind": "कविता", "description": "कविताको विवरण।",
                          "work": "verse_work", "sources": ["two"]}],
        "sources": [{"id": "one", "citation": "One", "url": "https://example.org/1"},
                    {"id": "two", "citation": "Two"}],
    }


class ProfileValidationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.author = Path(self.temp.name) / "test_author"
        self.author.mkdir()
        for name in ("portrait.png", "cover.png"):
            (self.author / name).write_bytes(png())

    def check(self, change=lambda profile: None):
        profile = full_profile()
        change(profile)
        return validate_profile(self.author, profile, names={"परीक्षण लेखक"},
                                works={"verse_work"}, collections={"परीक्षण सङ्ग्रह"})

    def test_complete_profile_passes(self):
        self.assertEqual(self.check(), [])

    def test_each_semantic_mistake_is_reported(self):
        cases = {
            "unknown source": lambda p: p["life"]["born"].update(sources=["none"]),
            "has no source": lambda p: p["biography"]["ne"][0].update(sources=[]),
            "never cited": lambda p: p["sources"].append({"id": "spare", "citation": "Spare"}),
            "duplicate source": lambda p: p["sources"].append({"id": "one", "citation": "Again"}),
            "unknown work": lambda p: p["books"][0].update(work="missing"),
            "unknown work 'gone'": lambda p: p["famous_works"][0].update(work="gone"),
            "twice": lambda p: p["books"].append(dict(p["books"][2])),
            "archive-scan": lambda p: p["portrait"]["rights"].update(status="archive-scan"),
            "unknown collection": lambda p: p["books"][1].update(collection="छैन"),
            "must equal the author directory": lambda p: p.update(id="someone"),
            "names.ne must equal": lambda p: p["names"].update(ne="अर्को"),
            "not a real date": lambda p: p["life"]["born"].update(ad="1900-02-30"),
            "later than": lambda p: p["life"]["born"].update(ad="1990"),
            "sha256": lambda p: p["portrait"].update(sha256="0" * 64),
            "width/height": lambda p: p["portrait"].update(width=9),
            "missing or not a plain file": lambda p: p["portrait"].update(file="none.png"),
        }
        for expected, change in cases.items():
            with self.subTest(expected):
                self.assertTrue(any(expected in error for error in self.check(change)))

    def test_image_size_reads_png_and_jpeg_only(self):
        self.assertEqual(image_size(png(7, 9)), (7, 9))
        jpeg = (b"\xff\xd8\xff\xe0" + struct.pack(">H", 4) + b"ab"
                + b"\xff\xc2" + struct.pack(">HBHH", 8, 8, 20, 10) + b"\0" * 4)
        self.assertEqual(image_size(jpeg), (10, 20))
        for data in (b"", b"GIF89a", b"\xff\xd8", b"\xff\xd8junkjunkjunk"):
            self.assertIsNone(image_size(data))

    def test_schema_requires_sources_rights_and_review_date(self):
        try:
            import jsonschema
        except ImportError:
            self.skipTest("jsonschema is not installed")
        schema = json.loads((ROOT / "author.schema.json").read_text(encoding="utf-8"))
        jsonschema.Draft7Validator.check_schema(schema)
        jsonschema.validate(full_profile(), schema)
        breakages = [
            lambda p: p["life"]["born"].pop("sources"),
            lambda p: p["biography"]["ne"][0].update(sources=[]),
            lambda p: p["books"][0].pop("sources"),
            lambda p: p["portrait"].pop("rights"),
            lambda p: p["portrait"].pop("identification"),
            lambda p: p["portrait"]["rights"].update(status="unknown"),
            lambda p: p["portrait"]["rights"].update(status="open-licence"),
            lambda p: p["portrait"].update(kind="ai-generated"),
            lambda p: p["portrait"].update(file="../portrait.png"),
            lambda p: p["review"].pop("date"),
            lambda p: p["books"][0].update(collection="दुवै"),
            lambda p: p["books"][2].pop("form"),
            lambda p: p["books"][0].pop("description"),
            lambda p: p["books"][0].pop("cover_missing"),
            lambda p: p["books"][1].update(cover_missing="Also has a cover."),
            lambda p: p["recognition"][0].update(sources=[]),
            lambda p: p["famous_works"][0].pop("sources"),
            lambda p: p["review"].update(status="approved"),
        ]
        for number, change in enumerate(breakages):
            with self.subTest(number):
                profile = copy.deepcopy(full_profile())
                change(profile)
                with self.assertRaises(jsonschema.ValidationError):
                    jsonschema.validate(profile, schema)

    def test_archive_profiles_are_consistent(self):
        # The archive's own profiles get the full check from validate.py.
        for path in (ROOT / "archives/authors").glob("*/author.json"):
            self.assertEqual(load_profile(path.parent)["id"], path.parent.name)

    def test_dates_render_in_nepali(self):
        self.assertEqual(event_date({"ad": "1959-09-14", "bs": "2016-05-29"}),
                         "१४ सेप्टेम्बर १९५९ (वि.सं. २०१६ भदौ २९)")
        self.assertEqual(event_date({"ad": "1909-11-12", "bs": "1966"}), "१२ नोभेम्बर १९०९ (वि.सं. १९६६)")
        self.assertEqual(event_date({"ad": "1909"}), "१९०९")


class ProfilePageTests(unittest.TestCase):
    """Builds the shared site fixture with and without a profile."""

    run_build = test_site_build.FullBuildTests.run_build
    word_keys = staticmethod(test_site_build.FullBuildTests.word_keys)
    normalize_key = staticmethod(test_site_build.FullBuildTests.normalize_key)

    def setUp(self):
        test_site_build.FullBuildTests.setUp(self)
        self.addCleanup(self.temp.cleanup)
        self.author = self.root / "archives/authors/test_author"

    def write(self, profile):
        for name in ("portrait.png", "cover.png"):
            (self.author / name).write_bytes(png())
        (self.author / "author.json").write_text(json.dumps(profile, ensure_ascii=False), encoding="utf-8")

    def pages(self, name, **options):
        context, _ = self.run_build(name, build_date=TODAY, **options)
        return context.site, (context.site / "authors/test_author/index.html").read_text(encoding="utf-8")

    def test_full_profile(self):
        self.write(full_profile())
        site, html = self.pages("full")
        self.assertLess(html.index('id="biography"'), html.index('id="biography-en" lang="en"'))
        self.assertIn("English &lt;life&gt;.", html)
        self.assertIn("1900–1950", html)
        self.assertIn('href="verse_work/" aria-label="पहिलो पुस्तक', html)
        self.assertIn("../../collections/", html)
        self.assertEqual(html.count("मरणोपरान्त"), 1)
        self.assertEqual(html.count("book-cover book-type"), 1)
        # A cover the archive made is drawn in the form's colour and said to be one.
        self.assertIn('data-form="poetry"', html)
        self.assertIn("अभिलेखले बनाएको आवरण", html)
        # The introduction stays first; the new sections follow in a fixed order.
        order = [html.index(f'id="{name}"') for name in ("biography", "recognition", "books", "famous", "other-books", "works")]
        self.assertEqual(order, sorted(order))
        featured, other = html[order[2]:order[3]], html[order[4]:order[5]]
        self.assertIn("First Book", featured)
        self.assertNotIn("वर्ष नभएको", featured)
        self.assertIn("वर्ष नभएको", other)
        self.assertNotIn("पहिलो पुस्तक", other)
        self.assertIn('"@type": "Person"', html)
        # Sources and credits are plain text; nothing in the profile leaves the site.
        self.assertIn("परीक्षण पुस्तकालय", html)
        self.assertNotIn("example.org", html)
        self.assertNotIn("तस्बिरको स्रोत", html)
        self.assertTrue((site / "images/authors/test_author/portrait.png").is_file())
        self.assertTrue((site / "images/authors/test_author/cover.png").is_file())
        # Existing work list and scoped search survive unchanged.
        self.assertEqual(html.count('<li><a class="row-link"'), 3)
        self.assertIn('data-scope-author="परीक्षण लेखक"', html)
        directory = (site / "authors/index.html").read_text(encoding="utf-8")
        self.assertIn("author-thumb", directory)
        self.assertIn("साहित्यिक सम्पदा", directory)
        self.assertEqual(find_broken_links(site), [])
        self.assertEqual(audit_site(site)[0], [])

    def test_profile_without_a_portrait_says_so(self):
        profile = full_profile()
        del profile["portrait"]
        self.write(profile)
        site, html = self.pages("no-portrait")
        self.assertIn(">प</span><figcaption>तस्बिर भेटिएको छैन", html)
        self.assertNotIn('class="portrait"', html)
        directory = (site / "authors/index.html").read_text(encoding="utf-8")
        self.assertIn('class="author-thumb portrait-missing"', directory)

    def test_names_only_profile_omits_every_optional_section(self):
        profile = full_profile()
        for key in ("life", "biography", "portrait", "books", "recognition", "famous_works"):
            del profile[key]
        profile["sources"] = []
        self.write(profile)
        site, html = self.pages("minimal")
        for absent in ("writer-portrait", "writer-life", "biography", "#books", "#famous", "#other-books", "#recognition", "#sources", "<h3>तस्बिर"):
            self.assertNotIn(absent, html)
        self.assertIn("परीक्षण लेखक", html)
        self.assertEqual(html.count('<li><a class="row-link"'), 3)
        self.assertEqual(find_broken_links(site), [])

    def test_unknown_death_is_not_shown_as_an_open_range(self):
        profile = full_profile()
        del profile["life"]["died"]
        self.write(profile)
        _, html = self.pages("birth_only")
        self.assertIn("जन्म 1900", html)
        self.assertNotIn("1900–", html)

    def test_sourced_profile_is_published(self):
        profile = full_profile()
        profile["review"] = {"status": "sourced", "date": "2026-01-02"}
        self.write(profile)
        _, html = self.pages("sourced")
        self.assertIn('id="biography"', html)

    def test_draft_is_hidden_unless_previewed(self):
        _, plain = self.pages("none")
        profile = full_profile()
        profile["review"] = {"status": "draft"}
        self.write(profile)
        site, hidden = self.pages("draft")
        self.assertEqual(plain, hidden)
        self.assertFalse((site / "images").exists())
        context = self.preview("preview")
        self.assertIn('id="biography"', (context.site / "authors/test_author/index.html").read_text(encoding="utf-8"))

    def preview(self, name):
        from sitegen.builder import build
        from sitegen.context import BuildContext
        context = BuildContext.for_root(self.root, output_dir=self.root / name, build_date=TODAY, draft_profiles=True)
        build(context, normalize_key=self.normalize_key, translit_word_keys=self.word_keys)
        return context

    def test_broken_profile_stops_the_build(self):
        profile = full_profile()
        profile["portrait"]["sha256"] = "0" * 64
        self.write(profile)
        with self.assertRaisesRegex(ValueError, "sha256"):
            self.pages("broken")


if __name__ == "__main__":
    unittest.main()
