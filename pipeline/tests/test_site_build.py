import json
import re
import shutil
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path
from urllib.parse import unquote


PIPELINE = Path(__file__).resolve().parents[1]
ROOT = PIPELINE.parent
sys.path.insert(0, str(PIPELINE))

from check_site_links import find_broken_links
from sitegen.builder import build
from sitegen.context import BuildContext
from sitegen.pages.kundali import ENGINE_FILES
from sitegen.seo import audit_site
from prosody import text_digest
import hashlib


def fixture_metadata(identifier, title, genre):
    return {
        "id": identifier,
        "title": title,
        "title_roman": identifier.replace("_", " "),
        "author": {
            "id": "test_author",
            "name": "परीक्षण लेखक",
            "name_roman": "Parikshan Lekhak",
        },
        "genre": [genre],
        "source": {"name": "परीक्षण स्रोत", "url": ""},
        "formats": {"txt": "text.txt"},
    }


class FullBuildTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        shutil.copytree(ROOT / "assets" / "site", self.root / "assets" / "site")
        logo_assets = self.root / "assets" / "logo"
        logo_assets.mkdir(parents=True)
        for filename in [
            "favicon-48.png",
            "favicon-180.png",
            "final-logo.png",
            "logo-pressed.png",
            "final-logo-dark.png",
            "logo-pressed-dark.png",
            "hover-mark.svg",
            "hover-book.svg",
        ]:
            (logo_assets / filename).write_bytes(b"fixture")
        font_assets = self.root / "assets" / "fonts"
        font_assets.mkdir(parents=True)
        (font_assets / "fontface.css").write_text("", encoding="utf-8")
        (font_assets / "nsd-devanagari-400.woff2").write_bytes(b"fixture")
        pdfjs_assets = self.root / "assets" / "pdfjs"
        pdfjs_assets.mkdir(parents=True)
        (pdfjs_assets / "pdf.min.js").write_text("", encoding="utf-8")
        (pdfjs_assets / "pdf.worker.min.js").write_text("", encoding="utf-8")
        (
            self.root / "pratilipi_adhikar_ain(2059).pdf"
        ).write_bytes(b"%PDF fixture")
        type_assets = self.root / "assets" / "type"
        type_assets.mkdir(parents=True)
        (type_assets / "app.js").write_text("export {};", encoding="utf-8")
        (type_assets / "engine.js").write_text("export {};", encoding="utf-8")
        shutil.copytree(ROOT / "assets" / "chhanda", self.root / "assets" / "chhanda")

        works = []
        for identifier, title, genre, text, collection in [
            (
                "verse_work",
                "परीक्षण कविता",
                "kavita",
                "पहिलो हरफ\nदोस्रो हरफ\n\nअन्तिम हरफ",
                ["परीक्षण सङ्ग्रह"],
            ),
            (
                "prose_work",
                "परीक्षण कथा",
                "katha",
                "यो परीक्षणका लागि पर्याप्त शब्द भएको गद्य अनुच्छेद हो। "
                "अर्को वाक्यले तथ्याङ्कलाई एकभन्दा बढी शब्द दिन्छ।",
                [],
            ),
            (
                "long_work",
                "परीक्षण महाकाव्य",
                "mahakavya",
                (
                    "प्रथम सर्ग\nआरम्भ\n\n"
                    + "कविताको लामो पहिलो अंश। " * 260
                    + "\n\nदोस्रो सर्ग\nअन्त्य\n\n"
                    + "कविताको लामो दोस्रो अंश। " * 260
                ),
                [],
            ),
        ]:
            relative = Path("archives/authors/test_author") / identifier
            work_dir = self.root / relative
            work_dir.mkdir(parents=True)
            metadata = fixture_metadata(identifier, title, genre)
            if identifier == "verse_work":
                metadata["formats"]["pdf"] = "source.pdf"
                (work_dir / "source.pdf").write_bytes(b"%PDF fixture")
            (work_dir / "metadata.json").write_text(
                json.dumps(metadata, ensure_ascii=False),
                encoding="utf-8",
            )
            (work_dir / "text.txt").write_text(text, encoding="utf-8")
            works.append(
                {
                    "id": identifier,
                    "path": relative.as_posix(),
                    "collection": collection,
                }
            )
        (self.root / "archives" / "index.json").write_text(
            json.dumps({"works": works}, ensure_ascii=False),
            encoding="utf-8",
        )
        horoscope = self.root / "horoscope" / "content"
        horoscope.mkdir(parents=True)
        # The menu of every page leads to the चिना page, so the site under test needs its sources too.
        for name in [f"horoscope/engine/{f}" for f in ENGINE_FILES] + ["horoscope/rashifal_templates.json"]:
            (self.root / name).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / name, self.root / name)
        shutil.copytree(ROOT / "assets" / "kundali", self.root / "assets" / "kundali", ignore=shutil.ignore_patterns("map"))
        shutil.copytree(ROOT / "assets" / "ocr", self.root / "assets" / "ocr")
        world = self.root / "assets" / "kundali" / "map"  # a world of one small land
        world.mkdir()
        (world / "countries.json").write_text(json.dumps({"countries": [["NP", "Nepal", "नेपाल", ["Asia/Kathmandu"], [80, 26, 81, 27]]],
                                                          "often": ["NP"], "cities": []}), encoding="utf-8")
        (world / "shapes.jsonl").write_text(json.dumps({"cc": "NP", "k": 1000, "a": [[80000, 26000, 1000, 0, 0, 1000, -1000, -1000]],
                                                        "u": [["कास्की", [[0]]]], "r": []}) + "\n", encoding="utf-8")
        (world / "towns.tsv").write_text("".join(f"NP\tTown {i}\t{26000 + i}\t{80000 + i}\t0\n" for i in range(320)), encoding="utf-8")
        anga = {"name": "परीक्षण", "ends": "2026-08-13T12:00"}
        panchanga = {
            "bs_str": "२०८३ साउन २८",
            "bs": "2083-04-28",
            "vara": "बिहीबार",
            "ad": "2026-08-13",
            "sunrise": "05:30",
            "sunset": "18:30",
            "tithi": anga,
            "nakshatra": anga,
            "yoga": anga,
            "karana": anga,
            "moon_rashi": anga,
            "chandrashtama_rashi": "मेष",
            "tithi_class": "परीक्षण",
            "rashis": [
                {
                    "rashi": "मेष",
                    "chandrashtama": True,
                    "rule": "1 भावको परीक्षण",
                    "house": 1,
                    "text": "आज परीक्षण गर्नुहोस्।",
                    "valence": "मिश्रित",
                    "namakshar": "चु चे चो",
                }
            ],
        }
        (horoscope / "panchanga-2026-08.json").write_text(
            json.dumps(
                {
                    "days": {
                        "2026-08-13": panchanga,
                        "2026-08-14": {
                            **panchanga,
                            "bs_str": "२०८३ साउन २९",
                            "ad": "2026-08-14",
                        },
                    }
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )

    def tearDown(self):
        self.temp.cleanup()

    @staticmethod
    def word_keys(_word):
        return {"parikshan"}

    @staticmethod
    def normalize_key(_word):
        return "parikshan"

    def run_build(self, name, archive_base="", build_date=date(2026, 8, 13), *, reader_assistance=False, reader_endpoint=""):
        context = BuildContext.for_root(
            self.root,
            output_dir=self.root / name,
            archive_base=archive_base,
            build_date=build_date,
            reader_assistance=reader_assistance,
            reader_endpoint=reader_endpoint,
        )
        result = build(
            context,
            normalize_key=self.normalize_key,
            translit_word_keys=self.word_keys,
        )
        return context, result

    def test_assisted_reader_is_opt_in_and_preserves_literary_markup(self):
        plain, _ = self.run_build("plain")
        preview, _ = self.run_build("preview", reader_assistance=True)
        self.assertFalse((plain.site / "reader-assistance").exists())
        for route in ("verse_work", "prose_work", "long_work", "long_work/1"):
            path = Path("authors/test_author") / route / "index.html"
            original = (plain.site / path).read_text()
            enhanced = (preview.site / path).read_text()
            self.assertNotIn("reader-assistance", original)
            self.assertIn("reader-assistance/reader.js", enhanced)
            self.assertEqual(original.split("<body", 1)[1], enhanced.split("<body", 1)[1])
        for path in ("index.html", "authors/test_author/verse_work/pdf/index.html"):
            self.assertNotIn("reader-assistance", (preview.site / path).read_text())

    def test_worker_reader_uses_local_endpoint_and_complete_source_revision_on_chapters(self):
        endpoint = "http://127.0.0.1:8787/api/explain"
        ctx, _ = self.run_build("worker-preview", reader_endpoint=endpoint)
        source = (ctx.archives / "authors/test_author/long_work/text.txt").read_text()
        for path in ("index.html", "1/index.html"):
            page = (ctx.site / "authors/test_author/long_work" / path).read_text()
            self.assertIn(f'data-endpoint="{endpoint}"', page)
            self.assertIn(f'data-revision="{text_digest(source)}"', page)
        self.assertTrue((ctx.site / "reader-assistance/worker-service.js").is_file())
        for url in ("http://reader.example/api/explain", "https://reader.example/other",
                    "https://reader.example/api/explain?key=abc"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                BuildContext.for_root(self.root, reader_endpoint=url)

    def add_prosody(self, identifier, kind, metres, passages=None, status="reviewed"):
        work = self.root / "archives/authors/test_author" / identifier
        text = (work / "text.txt").read_text(encoding="utf-8")
        source = work / "source.html"
        source.write_text("<p>Source review fixture</p>", encoding="utf-8")
        metadata_path = work / "metadata.json"
        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
        metadata["source"]["html"] = "source.html"
        metadata["prosody"] = {
            "status": status, "kind": kind, "metres": metres,
            "text_sha256": text_digest(text), "reviewed": "2026-10-30",
            "evidence": [{"basis": "metrical-reading", "file": "source.html",
                          "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
                          "locator": "fixture", "note": "Reviewed fixture annotation."}],
            **({"passages": passages} if passages else {}),
        }
        metadata_path.write_text(json.dumps(metadata, ensure_ascii=False), encoding="utf-8")
        return work

    def test_reviewed_metre_has_reader_tag_browse_page_and_search_filter(self):
        self.add_prosody("verse_work", "single", ["malini"])
        context, _ = self.run_build("site-metre")
        reader = (context.site / "authors/test_author/verse_work/index.html").read_text()
        self.assertIn('छन्द: <a href="../../../chhandas/malini/">मालिनी</a>', reader)
        self.assertIn('data-pagefind-filter="metre[data-v]" data-v="malini"', reader)
        self.assertNotIn("kavita-lekhan/engine.js", reader)
        browse = (context.site / "chhandas/malini/index.html").read_text()
        self.assertIn("मालिनी छन्दका कविता", browse)
        self.assertIn('<li><a class="row-link" href="../../authors/test_author/verse_work/">', browse)
        self.assertIn("../../kavita-lekhan/?metre=malini", browse)
        guide = browse.split('<details class="metre-guide" id="chhanda-parichaya">', 1)[1].split('</details>', 1)[0]
        self.assertIn("यस छन्दबारे र पढ्ने तरिका", guide)
        self.assertIn("आठौँ अक्षरपछि यति", guide)
        self.assertIn("../../kavita-lekhan/?metre=malini", guide)
        self.assertLess(browse.index('id="chhanda-parichaya"'), browse.index('class="listing"'))
        search = json.loads((context.site / "search-index.json").read_text())
        self.assertIn("मालिनी", next(w for w in search["works"] if w["t"] == "परीक्षण कविता")["ch"])
        self.assertEqual(find_broken_links(context.site), [])

    def test_uncertain_assessment_does_not_create_public_tags_or_free_verse_page(self):
        self.add_prosody("verse_work", "unresolved", [], status="uncertain")
        context, _ = self.run_build("site-metre-pending")
        reader = (context.site / "authors/test_author/verse_work/index.html").read_text()
        self.assertNotIn("छन्द:", reader)
        self.assertFalse((context.site / "chhandas/muktachhanda").exists())
        stats_page = (context.site / "stats/index.html").read_text()
        self.assertIn('०</a></b><span>पहिचान भएका कृति</span>', stats_page)
        self.assertIn('<b>०</b><span>मुक्तछन्दका कृति</span>', stats_page)
        self.assertNotIn('href="../chhandas/muktachhanda/"', stats_page)

    def test_stats_count_mixed_and_paginated_works_once_and_separate_free_verse(self):
        self.add_prosody("verse_work", "free-verse", [])
        work = self.root / "archives/authors/test_author/long_work"
        first, second = [line for line in (work / "text.txt").read_text().splitlines() if len(line) > 100]
        self.add_prosody("long_work", "mixed", ["malini", "shardul"], passages=[
            {"id": "first", "metre": "malini", "label": "पहिलो अंश", "start": first, "end": first},
            {"id": "second", "metre": "shardul", "label": "दोस्रो अंश", "start": second, "end": second},
        ])
        context, _ = self.run_build("site-stats-prosody")
        stats_page = (context.site / "stats/index.html").read_text()
        self.assertIn("२ काव्यात्मक कृतिमध्ये २ कृतिको", stats_page)
        self.assertIn('२</a></b><span>पहिचान भएका कृति</span>', stats_page)
        self.assertIn('<b>२</b><span>छन्दका प्रकार</span>', stats_page)
        self.assertIn('<b>१</b><span>मिश्रित छन्दका कृति</span>', stats_page)
        self.assertIn('href="../chhandas/muktachhanda/">१</a></b><span>मुक्तछन्दका कृति</span>', stats_page)
        for identifier, name in [("malini", "मालिनी"), ("shardul", "शार्दूलविक्रीडित")]:
            self.assertIn(f'href="../chhandas/{identifier}/">{name}</a>', stats_page)
        chhanda_chart = stats_page.split('<section class="chhanda-stats"', 1)[1].split('</section>', 1)[0]
        self.assertEqual(chhanda_chart.count('<span class="sval">१</span>'), 2)
        self.assertNotIn("हरेक build मा स्वतः गणना", stats_page)
        self.assertNotIn('class="meta statnote"', stats_page)
        self.assertEqual(find_broken_links(context.site), [])

    def test_mixed_work_links_to_scoped_passages_without_changing_source_text(self):
        work = self.root / "archives/authors/test_author/long_work"
        text = (work / "text.txt").read_text()
        first, second = [line for line in text.splitlines() if len(line) > 100]
        self.add_prosody("long_work", "mixed", ["malini", "shardul"], passages=[
            {"id": "first", "metre": "malini", "label": "पहिलो अंश", "start": first, "end": first},
            {"id": "second", "metre": "shardul", "label": "दोस्रो अंश", "start": second, "end": second},
        ])
        context, _ = self.run_build("site-metre-mixed")
        contents = (context.site / "authors/test_author/long_work/index.html").read_text()
        start = contents.index("<h1")
        header = contents[start:contents.index("</header>", start)]
        self.assertIn('id="chhanda-details"', header)    # the list opens where it is pressed, not below the text
        self.assertIn('long_work/1/#chhanda-first"', header)
        self.assertNotIn('href="#chhanda-details"', contents)
        browse = (context.site / "chhandas/malini/index.html").read_text()
        self.assertIn("long_work/1/#chhanda-first", browse)
        section = (context.site / "authors/test_author/long_work/1/index.html").read_text()
        self.assertIn('id="chhanda-first" data-note="छन्द: मालिनी"', section)
        self.assertIn('data-v="malini"', section)
        self.assertNotIn('data-v="shardul"', section)
        self.assertIn("प्रथम सर्ग", section)
        self.assertEqual((work / "text.txt").read_text(), text)
        self.assertEqual(find_broken_links(context.site), [])

    def test_single_page_mixed_work_is_searchable_under_each_identified_metre(self):
        work = self.root / "archives/authors/test_author/verse_work"
        text = (work / "text.txt").read_text()
        first, second = text.splitlines()[:2]
        self.add_prosody("verse_work", "mixed", ["malini", "shardul"], passages=[
            {"id": "first", "metre": "malini", "label": "पहिलो अंश", "start": first, "end": first},
            {"id": "second", "metre": "shardul", "label": "दोस्रो अंश", "start": second, "end": second},
        ])
        context, _ = self.run_build("site-single-mixed")
        reader = (context.site / "authors/test_author/verse_work/index.html").read_text()
        for identifier in ["malini", "shardul"]:
            self.assertIn(f'data-pagefind-filter="metre[data-v]" data-v="{identifier}"', reader)
        self.assertIn('id="chhanda-first"', reader)
        self.assertIn('id="chhanda-second"', reader)
        self.assertEqual((work / "text.txt").read_text(), text)

    def test_build_rejects_stale_reviewed_annotations(self):
        work = self.add_prosody("verse_work", "single", ["malini"])
        with (work / "text.txt").open("a") as handle:
            handle.write("\nनयाँ हरफ")
        with self.assertRaisesRegex(ValueError, "stale"):
            self.run_build("site-metre-stale")

    def test_fixture_build_has_pages_search_sitemap_and_valid_links(self):
        context, result = self.run_build("site-fixture")
        chhanda = (context.site / "kavita-lekhan/index.html").read_text(encoding="utf-8")
        self.assertIn('id="poem"', chhanda)
        self.assertIn('<h1>कविता लेखन</h1>', chhanda)
        self.assertIn('<title>कविता लेखन — नेपाली अभिलेख</title>', chhanda)
        self.assertIn('href="../kavita-lekhan/" class="on" aria-current="page">कविता लेखन</a>', chhanda)
        self.assertIn('href="chhanda.css?v=', chhanda)
        self.assertTrue((context.site / "kavita-lekhan/engine.js").is_file())
        definitions = json.loads((context.site / "kavita-lekhan/writer-data.json").read_text())["metres"]
        catalogue = json.loads((ROOT / "assets/chhanda/catalogue.json").read_text(encoding="utf-8"))["metres"]
        self.assertEqual(len(definitions), len(catalogue) + 1)    # and free verse
        self.assertEqual({m["id"] for m in definitions}, {m["writer"] for m in definitions})
        self.assertTrue(all(m["description"] and m["structure"] for m in definitions))
        first = json.loads((context.site / "kavita-lekhan/metres.json").read_text())["metres"]
        self.assertEqual({m["id"] for m in first}, {m["id"] for m in definitions})
        self.assertEqual(first[-1]["id"], "muktachhanda")
        for name in ("package.json", "guides.json", "catalogue.json"):
            self.assertFalse((context.site / "kavita-lekhan" / name).exists(), name)
        # What the page names in its head is what its script asks for: same address, one download.
        version = re.search(r'app\.js\?v=(\w+)', chhanda)[1]
        for name in ("engine.js", "metres.js", "beat.js", "choose.js", "inline.js", "underlines.js", "metres.json"):
            self.assertIn(f'href="{name}?v={version}"', chhanda)
            self.assertTrue((context.site / "kavita-lekhan" / name).is_file(), name)
        self.assertIn('rel="canonical" href="https://www.nepaliarchives.org/kavita-lekhan/"', chhanda)
        legacy = (context.site / "chhanda/index.html").read_text(encoding="utf-8")
        self.assertIn('<meta name="robots" content="noindex,follow">', legacy)
        self.assertIn('content="writer-move"', legacy)
        self.assertIn('location.search+location.hash', legacy)
        self.assertNotIn('id="poem"', legacy)
        self.assertNotIn('src="app.js', legacy)
        self.assertEqual([p.name for p in (context.site / "chhanda").iterdir()], ["index.html"])
        sitemap = (context.site / "sitemap.txt").read_text().splitlines()
        self.assertIn("https://www.nepaliarchives.org/kavita-lekhan/", sitemap)
        self.assertNotIn("https://www.nepaliarchives.org/chhanda/", sitemap)
        self.assertNotIn('src="app.js', (context.site / "index.html").read_text(encoding="utf-8"))
        self.assertEqual(result.works, 3)
        self.assertTrue(
            (
                context.site
                / "authors/test_author/verse_work/index.html"
            ).is_file()
        )
        self.assertTrue(
            (
                context.site
                / "authors/test_author/long_work/1/index.html"
            ).is_file()
        )
        self.assertTrue(
            (
                context.site
                / "authors/test_author/long_work/2/index.html"
            ).is_file()
        )
        contents = (
            context.site / "authors/test_author/long_work/index.html"
        ).read_text(encoding="utf-8")
        first = (
            context.site / "authors/test_author/long_work/1/index.html"
        ).read_text(encoding="utf-8")
        second = (
            context.site / "authors/test_author/long_work/2/index.html"
        ).read_text(encoding="utf-8")
        self.assertIn('href="1/"', contents)
        self.assertIn('href="2/"', contents)
        self.assertIn('href="../2/"', first)
        self.assertIn('href="../1/"', second)
        self.assertTrue(
            (
                context.site
                / "authors/test_author/prose_work/index.html"
            ).is_file()
        )
        pdf_reader = (
            context.site / "authors/test_author/verse_work/pdf/index.html"
        ).read_text(encoding="utf-8")
        self.assertIn(
            '<meta name="robots" content="noindex,follow">', pdf_reader
        )
        self.assertIn("pdfjs/pdf.min.js", pdf_reader)
        self.assertIn('data-url="../source.pdf"', pdf_reader)

        author_browse = (
            context.site / "authors/test_author/index.html"
        ).read_text(encoding="utf-8")
        home_browse = (context.site / "index.html").read_text(encoding="utf-8")
        # Every page shares navigation/accessibility; compact lists stay catalogue-only.
        for route in ("index.html", "authors/test_author/index.html",
                      "genres/index.html", "collections/index.html", "chhandas/index.html"):
            html = (context.site / route).read_text(encoding="utf-8")
            self.assertIn('archive.css?v=', html, route)
            self.assertIn('catalogue.css?v=', html, route)
            self.assertIn('id="main-content"', html, route)
        for route in ("authors/test_author/verse_work/index.html", "type/index.html",
                      "kavita-lekhan/index.html"):
            html = (context.site / route).read_text()
            self.assertNotIn('catalogue.css', html, route)
            self.assertIn('archive.css?v=', html, route)
            self.assertIn('id="main-content"', html, route)
        self.assertIn('<label for="q">', home_browse)
        self.assertLess(home_browse.index('id="q"'), home_browse.index('class="home-browse"'))
        search_source = (context.site / "search.js").read_text(encoding="utf-8")
        self.assertEqual(author_browse.count('<li><a class="row-link"'), 3)
        self.assertIn(
            '<li><a class="row-link" href="verse_work/">'
            '<span class="wmeta">',
            author_browse,
        )
        self.assertIn(
            '<li><a class="tile" href="authors/test_author/">',
            home_browse,
        )
        self.assertIn("<li><a class=row-link", search_source)
        self.assertIn("<li><a class=ftlink", search_source)
        search = json.loads(
            (context.site / "search-index.json").read_text(encoding="utf-8")
        )
        for work in search["works"]:
            self.assertTrue((context.site / work["p"] / "index.html").is_file())

        for url in (context.site / "sitemap.txt").read_text(
            encoding="utf-8"
        ).splitlines():
            path = url.removeprefix("https://www.nepaliarchives.org/")
            target = context.site / path
            if url.endswith("/"):
                target /= "index.html"
            self.assertTrue(target.is_file(), url)
        errors, seo = audit_site(context.site)
        self.assertEqual(errors, [])
        self.assertEqual(result.pages, seo['html_pages'])
        sitemap = (context.site / 'sitemap.txt').read_text()
        self.assertIn('authors/test_author/long_work/1/', sitemap)
        self.assertNotIn('/pdf/', sitemap)
        self.assertNotIn('patro/2026-08-13/', sitemap)
        collections_page = (context.site / "collections/index.html").read_text()
        self.assertIn("सङ्ग्रह", collections_page)
        self.assertIn('href="collections/"', home_browse)
        # Pages describe a work only when a reviewed summary exists, never with filler.
        self.assertNotIn('class="work-intro"', contents)
        self.assertNotIn('class="work-intro"', author_browse)
        self.assertNotIn('मूल पृष्ठ स्क्यान उपलब्ध', author_browse)
        self.assertIn('PDF उपलब्ध', author_browse)
        # The descriptions stand apart from the titles, in the same order.
        notes = [note for number in range(-(-len(search["works"]) // search["per"]))
                 for note in json.loads((context.site / f"search-notes/{search['notes']}/{number}.json").read_text(encoding="utf-8"))]
        self.assertEqual(len(notes), len(search["works"]))
        for row, note in zip(search["works"], notes):
            self.assertTrue(note)
            self.assertNotIn("d", row)
            self.assertTrue(0 < row["n"] <= len(note))
        self.assertEqual(find_broken_links(context.site), [])

    def test_structured_license_follows_the_recorded_rights_status(self):
        metadata_path = self.root / 'archives/authors/test_author/verse_work/metadata.json'
        metadata = json.loads(metadata_path.read_text())
        for status in ['public-domain', 'permission-granted']:
            with self.subTest(status=status):
                metadata['rights'] = {'status': status}
                metadata_path.write_text(json.dumps(metadata, ensure_ascii=False))
                context, _ = self.run_build('rights-' + status)
                html = (context.site / 'authors/test_author/verse_work/index.html').read_text()
                import re
                data = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', html).group(1))
                self.assertEqual('license' in data, status == 'public-domain')
                self.assertTrue(data['isAccessibleForFree'])

    def test_author_groups_and_dedication_remain_distinct_from_rights(self):
        import re
        from unittest.mock import patch
        from sitegen.config import AUTHOR_GROUPS

        index_path = self.root / "archives/index.json"
        index = json.loads(index_path.read_text())
        for slug, basis in [("heritage_fixture", "copyright-expired"),
                            ("contributor_fixture", "author-dedication")]:
            relative = Path("archives/authors") / slug / "sample"
            directory = self.root / relative
            directory.mkdir(parents=True)
            metadata = fixture_metadata("sample", slug, "kavita")
            metadata["author"]["id"] = slug
            metadata["rights"] = {"status": "public-domain", "public_domain_basis": basis}
            (directory / "metadata.json").write_text(json.dumps(metadata))
            (directory / "text.txt").write_text("यो कविता हो।")
            index["works"].append({"id": "sample", "path": relative.as_posix()})
        index_path.write_text(json.dumps(index))
        faces = self.root / "assets/authors"
        faces.mkdir(parents=True, exist_ok=True)
        for slug in ("heritage_fixture", "contributor_fixture", "test_author"):
            (faces / f"{slug}.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120"/>')
        with patch.dict(AUTHOR_GROUPS, {"heritage_fixture": "heritage",
                                       "contributor_fixture": "contributions"}):
            context, result = self.run_build("author-groups")
        self.assertEqual(result.works, 5)
        for path in ["index.html", "authors/index.html"]:
            html = (context.site / path).read_text()
            for group, slug in [("heritage", "heritage_fixture"),
                                ("contributions", "contributor_fixture"),
                                ("other", "test_author")]:
                link = (f'<h3><a href="{slug}/">' if path.startswith("authors/")
                        else f'class="tile" href="authors/{slug}/"')
                section = re.search(r'<section[^>]+id="authors-' + group
                                    + r'".*?</section>', html, re.S).group()
                self.assertIn(link, section)
                self.assertEqual(html.count(link), 1)
        # The picture at the top of the authors page is of the heritage alone, and in every list it comes first.
        top = (context.site / "authors/index.html").read_text().split('<section class="author-section"')[0]
        self.assertIn('href="#heritage_fixture"', top)
        self.assertNotIn("contributor_fixture", top)
        self.assertNotIn("test_author", top)
        poems = (context.site / "genres/kavita/index.html").read_text()
        self.assertLess(poems.index("authors/heritage_fixture/"), poems.index("authors/contributor_fixture/"))
        contributed = (context.site / "authors/contributor_fixture/sample/index.html").read_text()
        inherited = (context.site / "authors/heritage_fixture/sample/index.html").read_text()
        self.assertIn("लेखकद्वारा सार्वजनिक डोमेनमा समर्पित", contributed)
        self.assertNotIn("लेखकद्वारा सार्वजनिक डोमेनमा समर्पित", inherited)
        author = (context.site / "authors/contributor_fixture/index.html").read_text()
        self.assertIn("कृति लेखकले सार्वजनिक डोमेनमा समर्पित", author)
        # One short work needs neither a search box nor the script behind it.
        self.assertNotIn('id="q"', author)
        self.assertNotIn("search.js", author)
        # All groups remain in the common search index and retain valid routes.
        search = json.loads((context.site / "search-index.json").read_text())
        self.assertEqual(len(search["works"]), 5)
        self.assertEqual(find_broken_links(context.site), [])

    def test_a_reader_can_report_a_mistake_below_every_text(self):
        context, _ = self.run_build("report")
        for route, title in (("verse_work", "गल्ती: "), ("long_work", "गल्ती: "), ("long_work/1", ", ")):
            html = (context.site / "authors/test_author" / route / "index.html").read_text(encoding="utf-8")
            self.assertEqual(html.count('class="report"'), 1, route)
            letter = unquote(re.search(r'class="report">.*?href="mailto:([^"]+)"', html).group(1))
            self.assertTrue(letter.startswith("mail@nepaliarchives.org?subject=गल्ती: "), letter)
            self.assertIn(title, letter.split("&amp;body=")[0])
            self.assertIn(f"nepaliarchives.org/authors/test_author/{route}/\r\n", letter)
            self.assertLess(html.index('class="work' if route != "long_work" else 'class="toc'), html.index('class="report"'))

    def test_the_about_page_tells_what_is_not_yet_proofread(self):
        context, _ = self.run_build("about")
        html = (context.site / "about.html").read_text(encoding="utf-8")
        self.assertRegex(html, "[०-९]+ मध्ये [०-९]+ कृति मूल स्रोतसँग")
        self.assertIn('id="galti"', html)
        self.assertNotIn("प्रत्येक कृति HTML", html)

    def test_a_notice_is_one_quiet_line_at_the_top_of_its_work_only(self):
        path = self.root / "archives/authors/test_author/long_work/metadata.json"
        meta = json.loads(path.read_text(encoding="utf-8"))
        path.write_text(json.dumps({**meta, "notice": "केही दृश्य <असहज> छन्।"}, ensure_ascii=False), encoding="utf-8")
        context, _ = self.run_build("notice")
        parent = context.site / "authors/test_author/long_work"
        mark = '<p class="notice">केही दृश्य &lt;असहज&gt; छन्।</p>'
        html = (parent / "index.html").read_text(encoding="utf-8")
        self.assertEqual(html.count(mark), 1)
        self.assertLess(html.index(mark), html.index('<ol class="toc'))
        marked = [page for page in context.site.rglob("index.html") if 'class="notice"' in page.read_text(encoding="utf-8")]
        self.assertEqual(marked, [parent / "index.html"])    # not repeated on its sections, nowhere else
        self.assertEqual((parent / "text.txt").read_text(encoding="utf-8"), (path.parent / "text.txt").read_text(encoding="utf-8"))

    def test_a_work_for_adults_is_asked_about_first_and_stands_open_nowhere(self):
        from check_reader_content import audit_readers
        from sitegen.adults import SEALED, unseal
        path = self.root / "archives/authors/test_author/long_work/metadata.json"
        meta = json.loads(path.read_text(encoding="utf-8"))
        path.write_text(json.dumps({**meta, "adults_only": True, "notice": "केही दृश्य असहज छन्।"}, ensure_ascii=False), encoding="utf-8")
        context, _ = self.run_build("adults", reader_endpoint="http://127.0.0.1:8787/api/explain")
        parent = context.site / "authors/test_author/long_work"
        line = max(re.split(r"\n+", (path.parent / "text.txt").read_text(encoding="utf-8")), key=len)[:60]
        for place in context.site.rglob("*"):
            if place.is_file() and place.suffix in {".html", ".json", ".txt", ".xml", ".js"}:
                self.assertNotIn(line, place.read_text(encoding="utf-8"), place)
        holder = next(place for place in parent.rglob(SEALED) if line in unseal(place)).with_name("index.html")
        for page in (parent / "index.html", parent / "1/index.html"):
            html = page.read_text(encoding="utf-8")
            self.assertIn('<meta name="robots" content="noindex', html)
            self.assertIn('data-age="no"', html)
            self.assertNotIn("data-endpoint", html)
            self.assertNotIn('class="report"', html)
        self.assertFalse((parent / "text.txt").exists() or (parent / "reader.epub").exists())
        self.assertNotIn("long_work", (context.site / "sitemap.txt").read_text())
        for page in ("index.html", "authors/test_author/index.html", "search-index.json",    # no list points at it
                     *(p.relative_to(context.site) for p in (context.site / "search-notes").rglob("*.json"))):
            self.assertNotIn("१८", (context.site / page).read_text(encoding="utf-8"), page)
        self.assertEqual(audit_site(context.site)[0], [])
        self.assertEqual(audit_readers(context.site, context.archives)[0], [])

        holder.write_text(holder.read_text(encoding="utf-8").replace("</main>", line + "</main>"), encoding="utf-8")
        self.assertTrue(any("stands open" in error for error in audit_readers(context.site, context.archives)[0]))

    def test_the_pdf_of_a_work_for_adults_does_not_reach_the_site(self):
        folder = self.root / "archives/authors/test_author/long_work"
        meta = json.loads((folder / "metadata.json").read_text(encoding="utf-8"))
        for name in ("scan.pdf", "second.pdf"):
            (folder / name).write_bytes(b"%PDF-1.4 fixture")
        meta.update(adults_only=True, notice="केही दृश्य असहज छन्।", formats={**meta["formats"], "pdf": "scan.pdf"})
        meta["source"] = {**meta["source"], "pdf": "scan.pdf", "pdf_editions": [{"id": "second", "file": "second.pdf", "label": "दोस्रो", "kind": "typeset"}]}
        (folder / "metadata.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        context, _ = self.run_build("adults-pdf")
        output = context.site / "authors/test_author/long_work"
        self.assertEqual([p.name for p in output.rglob("*.pdf")] + [p.name for p in output.glob("pdf")], [])
        for page in output.rglob("index.html"):
            self.assertNotIn(".pdf", page.read_text(encoding="utf-8"))
        row = re.search(r'<a class="row-link" href="long_work/">.*?</a>', (context.site / "authors/test_author/index.html").read_text(encoding="utf-8")).group()
        self.assertNotIn("PDF उपलब्ध", row)

    def test_one_chapter_for_adults_is_closed_in_its_place_and_announced_nowhere(self):
        from check_reader_content import audit_readers
        from sitegen.adults import SEALED, unseal
        folder = self.root / "archives/authors/test_author/long_work"
        meta = json.loads((folder / "metadata.json").read_text(encoding="utf-8"))
        chapters = {number: f"अध्याय {word}को कथा यहाँ सुरु हुन्छ र लामो समयसम्म चल्छ। " * 40 for number, word in
                    (("१", "पहिलो"), ("२", "दोस्रो"), ("३", "तेस्रो"))}
        kanda = "\n\n".join(f"{number}\n\n{chapter.strip()}" for number, chapter in chapters.items())
        (folder / "text.txt").write_text(f"बालकाण्ड\n\n{kanda}\n\nसुन्दरकाण्ड\n\n{kanda.replace('कथा', 'वर्णन')}\n", encoding="utf-8")
        (folder / "scan.pdf").write_bytes(b"%PDF-1.4 fixture")
        meta.update(genre=["katha"], formats={**meta["formats"], "pdf": "scan.pdf", "epub": "reader.epub"},
                    adults_chapters=[{"section": "सुन्दरकाण्ड", "chapter": "२"}])
        (folder / "metadata.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
        (folder / "reader.epub").write_bytes(b"fixture")
        context, _ = self.run_build("adults-chapter", reader_endpoint="http://127.0.0.1:8787/api/explain")
        output = context.site / "authors/test_author/long_work"
        sealed, = output.rglob(SEALED)
        self.assertEqual(sealed.parent.name, "2")
        self.assertIn("अध्याय दोस्रोको वर्णन", unseal(sealed))
        for place in context.site.rglob("*"):
            if place.is_file() and place.suffix in {".html", ".json", ".txt", ".xml", ".js"}:
                self.assertNotIn("अध्याय दोस्रोको वर्णन", place.read_text(encoding="utf-8"), place)
        page = (output / "2/index.html").read_text(encoding="utf-8")
        before, question, after = (page.index(part) for part in ("अध्याय पहिलोको वर्णन", 'class="age age-part"', "अध्याय तेस्रोको वर्णन"))
        self.assertTrue(before < question < after)
        self.assertNotIn("noindex", page)
        self.assertIn('data-pagefind-ignore="all"', page)
        for quiet in (output / "index.html", output / "1/index.html", output.parent / "index.html", context.site / "search-index.json",
                      *(context.site / "search-notes").rglob("*.json")):
            for word in ("age-part", "age.js", "१८ वर्ष"):
                self.assertNotIn(word, quiet.read_text(encoding="utf-8"), quiet)
        for page_path in output.rglob("index.html"):
            for word in (".pdf", ".epub", "text.txt", "डाउनलोड"):
                self.assertNotIn(word, page_path.read_text(encoding="utf-8"))
        self.assertEqual([p.name for p in output.rglob("*") if p.is_file() and p.name not in ("index.html", SEALED)], [])
        self.assertEqual(audit_site(context.site)[0], [])
        self.assertEqual(audit_readers(context.site, context.archives)[0], [])

        (output / "2/index.html").write_text(page.replace("</main>", unseal(sealed) + "</main>"), encoding="utf-8")
        self.assertTrue(any("stands open" in error for error in audit_readers(context.site, context.archives)[0]))
        (output / "2/index.html").write_text(page, encoding="utf-8")
        (output / "scan.pdf").write_bytes(b"%PDF-1.4 fixture")
        self.assertTrue(any("as a file" in error for error in audit_readers(context.site, context.archives)[0]))

        (folder / "metadata.json").write_text(json.dumps({**meta, "adults_chapters": [{"section": "सुन्दरकाण्ड", "chapter": "९"}]}, ensure_ascii=False), encoding="utf-8")
        with self.assertRaises(ValueError):
            self.run_build("adults-chapter-missing")

    def test_a_work_for_adults_must_say_why(self):
        path = self.root / "archives/authors/test_author/long_work/metadata.json"
        meta = json.loads(path.read_text(encoding="utf-8"))
        path.write_text(json.dumps({**meta, "adults_only": True}, ensure_ascii=False), encoding="utf-8")
        with self.assertRaises(ValueError):
            self.run_build("adults-without-reason")

    def test_duplicate_chapter_heading_has_redirect_and_one_contents_entry(self):
        from check_reader_content import audit_readers
        work = self.root / "archives/authors/test_author/long_work/text.txt"
        work.write_text("प्रथम सर्ग\n\nकाव्यको नाम\n\nप्रथम सर्ग\n\n"
                        + "पहिलो खण्डको पाठ। " * 600
                        + "\n\nदोस्रो सर्ग\n\n" + "दोस्रो खण्डको पाठ। " * 600)
        context, _ = self.run_build("merged-chapters")
        parent = context.site / "authors/test_author/long_work"
        toc = (parent / "index.html").read_text()
        self.assertIn('href="2/"', toc)
        self.assertNotIn('href="1/"', toc)
        redirect = (parent / "1/index.html").read_text()
        self.assertIn('noindex,follow', redirect)
        self.assertIn('0;url=../2/', redirect)
        self.assertNotIn('data-pagefind-body', redirect)
        sitemap = (context.site / "sitemap.txt").read_text()
        self.assertNotIn('authors/test_author/long_work/1/', sitemap)
        self.assertIn('authors/test_author/long_work/2/', sitemap)
        self.assertEqual(audit_site(context.site)[0], [])
        self.assertEqual(audit_readers(context.site)[0], [])
        self.assertEqual(find_broken_links(context.site), [])

    def test_bundled_and_external_download_modes(self):
        bundled, _ = self.run_build("site-bundled")
        bundled_page = (
            bundled.site / "authors/test_author/verse_work/index.html"
        ).read_text(encoding="utf-8")
        self.assertIn('href="text.txt"', bundled_page)
        self.assertTrue(
            (
                bundled.site / "authors/test_author/verse_work/text.txt"
            ).is_file()
        )

        external, _ = self.run_build(
            "site-external", archive_base="https://files.example/archive"
        )
        external_page = (
            external.site / "authors/test_author/verse_work/index.html"
        ).read_text(encoding="utf-8")
        self.assertIn(
            "https://files.example/archive/authors/test_author/"
            "verse_work/text.txt",
            external_page,
        )
        self.assertFalse(
            (
                external.site / "authors/test_author/verse_work/text.txt"
            ).exists()
        )
        external_pdf_reader = (
            external.site
            / "authors/test_author/verse_work/pdf/index.html"
        ).read_text(encoding="utf-8")
        self.assertIn(
            "https://files.example/archive/authors/test_author/"
            "verse_work/source.pdf",
            external_pdf_reader,
        )

    def test_patro_marks_an_outdated_fallback_instead_of_claiming_it_is_today(self):
        context, _ = self.run_build("site-patro-stale", build_date=date(2026, 8, 15))
        root = (context.site / "patro/index.html").read_text(encoding="utf-8")
        self.assertIn('class="pt-stale is-stale"', root)
        self.assertIn("यो पात्रो पुरानो छ", root)
        self.assertIn("2026-08-14", root)
        self.assertNotIn("आजको राशिफल", root)
        self.assertIn('data-patro-stale', root)
        dated = (context.site / "patro/2026-08-13/index.html").read_text(encoding="utf-8")
        self.assertNotIn('id="patro-stale"', dated)

    def test_current_patro_hides_the_stale_notice(self):
        context, _ = self.run_build("site-patro-current")
        root = (context.site / "patro/index.html").read_text(encoding="utf-8")
        self.assertIn('id="patro-stale" class="pt-stale"', root)
        self.assertNotIn('class="pt-stale is-stale"', root)

    def test_patro_labels_a_moon_sign_end_more_than_one_day_ahead(self):
        path = self.root / "horoscope/content/panchanga-2026-08.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        data["days"]["2026-08-13"]["moon_rashi"] = {"name": "परीक्षण", "ends": "2026-08-15T18:03"}
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        context, _ = self.run_build("site-patro-transit")
        html = (context.site / "patro/index.html").read_text(encoding="utf-8")
        self.assertIn("२ दिनपछि बेलुका ६:०३ सम्म", html)

    def test_patro_shows_every_day_of_the_year(self):
        context, _ = self.run_build("site-patro-year")
        html = (context.site / "patro/index.html").read_text(encoding="utf-8")
        year = html.split('class="pt-year"', 1)[1].split("pt-key", 1)[0]
        months = year.split("<table")[1:]
        self.assertEqual([len(re.findall(r"<b[ >]", m)) for m in months],
                         [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30])
        self.assertEqual([re.search(r"<caption>(\S+)", m).group(1) for m in months][1], "ज्येष्ठ")
        # Each date stands under its own weekday: भदौ १ २०८३ is a Monday, 17 August 2026.
        self.assertIn('<tr><td></td><td><b>१</b><i>17</i></td>', months[4])
        # A day without data is printed but leads nowhere, and a year with gaps has no page of its own.
        self.assertEqual(re.findall(r'href="(2026[^"]+)"', year), ["2026-08-13/", "2026-08-14/"])
        self.assertIn('href="2026-08-13/" aria-current="date"', year)
        self.assertFalse((context.site / "patro/2083").exists())
        # The national patro is made another way: a page with computed tithis says so.
        for name in ("", "2026-08-13/"):
            self.assertIn("हामीले\nगनेका हुन्", (context.site / "patro" / name / "index.html").read_text(encoding="utf-8"))

    def test_patro_shows_the_national_patro_where_we_have_it(self):
        folder = self.root / "horoscope/content/national"
        folder.mkdir()
        limbs = {"sunrise": "05:36", "sunset": "18:42", "nakshatra": ["मघा", "29:10"], "yoga": ["परिघ"],
                 "karana": ["बव", "10:32"]}
        (folder / "2083.json").write_text(json.dumps({
            "year": 2083, "publisher": "परीक्षण समिति", "url": "https://example.org/patro",
            "days": {
                "2026-08-13": {**limbs, "tithi": ["शुक्ल चतुर्दशी", "08:15", "28:40"], "moon_rashi": ["सिंह"],
                               "parva": [["भ.८:३१ देखि २०:५७ बजेसम्म", 0], ["रक्षाबन्धन", 1], ["पूर्णिमाव्रत", 1], ["दर्शश्राद्ध", 1], ["बाजुरा <मेला>", 0]]},
                "2026-08-14": {**limbs, "tithi": ["कृष्ण प्रतिपदा", "28:01"], "moon_rashi": ["सिंह", "13:01"], "parva": []},
            }}, ensure_ascii=False), encoding="utf-8")
        context, _ = self.run_build("site-patro-national")
        html = (context.site / "patro/index.html").read_text(encoding="utf-8")
        # Both tithis with their ends; an hour past midnight belongs to the next day.
        self.assertIn('<b class="full">२८</b>चतुर्दशी<br>पूर्णिमा<i>13</i>', html)
        self.assertIn("बिहान ८:१५ सम्म<br>त्यसपछि शुक्ल पूर्णिमा, भोलिपल्ट बिहान ४:४० सम्म", html)
        # The Moon's sign names its end from the day on which the print gives it.
        self.assertIn("<b>सिंह</b> <span>भोलिपल्ट दिउँसो १:०१ सम्म</span>", html)
        self.assertIn("<b>परिघ</b> <span></span>", html)
        # The day tells all its festivals, the list of the month the main ones, neither the astrologer's hours.
        # The fasts of every month are never set as festivals: they share one quiet line.
        self.assertIn('<p class="pt-parva"><b>रक्षाबन्धन</b>, पूर्णिमाव्रत, दर्शश्राद्ध, बाजुरा &lt;मेला&gt;</p>', html)
        self.assertIn('<li><a href="2026-08-13/"><b>२८</b> रक्षाबन्धन</a></li>', html)
        self.assertIn('<p class="pt-fasts"><b>२८</b>&nbsp;पूर्णिमाव्रत र दर्शश्राद्ध</p>', html)
        self.assertNotIn("भ.८:३१", html)
        # The readings follow the same Moon, and the source is named and linked.
        self.assertIn("चन्द्रमा सिंहबाट पहिलो स्थानमा", html)
        self.assertIn('<a href="https://example.org/patro" rel="noopener">परीक्षण समितिको राष्ट्रिय पञ्चाङ्ग २०८३</a>', html)
        self.assertNotIn("गनेका हुन्", html)

    def test_patro_names_a_tithi_that_no_sunrise_meets(self):
        path = self.root / "horoscope/content/panchanga-2026-08.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        data["days"]["2026-08-13"]["tithi"] = {"name": "शुक्ल चतुर्दशी", "ends": "2026-08-13T08:15"}
        data["days"]["2026-08-14"]["tithi"] = {"name": "कृष्ण प्रतिपदा", "ends": "2026-08-14T06:00"}
        path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        context, _ = self.run_build("site-patro-tithi")
        html = (context.site / "patro/index.html").read_text(encoding="utf-8")
        # The full moon falls between two sunrises: both tithis stand on the day, and so does the Moon.
        self.assertIn('<b class="full">२८</b>चतुर्दशी<br>पूर्णिमा<i>13</i>', html)
        self.assertIn("बिहान ८:१५ सम्म<br>त्यसपछि शुक्ल पूर्णिमा", html)

    def test_page_specific_assets_remain_scoped(self):
        context, _ = self.run_build("site-assets")
        home = (context.site / "index.html").read_text(encoding="utf-8")
        typing = (context.site / "type/index.html").read_text(encoding="utf-8")
        chhanda = (context.site / "kavita-lekhan/index.html").read_text(encoding="utf-8")
        patro = (context.site / "patro/index.html").read_text(encoding="utf-8")
        pdf_reader = (
            context.site
            / "authors/test_author/verse_work/pdf/index.html"
        ).read_text(encoding="utf-8")
        self.assertNotIn('src="app.js', home)
        self.assertNotIn("pdfjs/pdf.min.js", home)
        self.assertNotIn('id="zg"', home)
        self.assertIn('src="app.js', typing)
        self.assertIn('src="app.js', chhanda)
        self.assertNotIn('chhanda.css', home)
        self.assertNotIn('chhanda.css', typing)
        self.assertIn('id="zg"', patro)
        self.assertIn("2026-08-13", patro)
        self.assertNotIn("2026-08-14 ·", patro)
        self.assertTrue((context.site / "patro/2026-08-14/index.html").is_file())
        self.assertIn("pdfjs/pdf.min.js", pdf_reader)


if __name__ == "__main__":
    unittest.main()
