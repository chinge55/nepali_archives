import re
import sys
import tempfile
import unittest
from pathlib import Path


PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))

from sitegen.assets import AssetBundle, asset_version
from sitegen.context import BuildContext
from sitegen.layout import PageRenderer
from sitegen.pages import ocr
from sitegen.pages.ocr import write_ocr_page


ROOT = PIPELINE.parent
ASSETS = AssetBundle.load(ROOT)
PAGE = PageRenderer(ASSETS)


class LayoutTests(unittest.TestCase):
    def test_depth_controls_relative_assets_and_navigation(self):
        rendered = PAGE(
            "शीर्षक", "<p>पाठ</p>", css_depth=3, active="works",
            canon="authors/example/work/",
        )
        self.assertIn('href="../../../style.css?v=', rendered)
        self.assertIn('src="../../../ui.js?v=', rendered)
        self.assertIn('href="../../../authors/" class="on" aria-current="page"', rendered)

    def test_canonical_and_open_graph_urls_match(self):
        rendered = PAGE(
            "शीर्षक", "", canon="authors/example/work/"
        )
        url = "https://www.nepaliarchives.org/authors/example/work/"
        self.assertIn(f'<link rel="canonical" href="{url}">', rendered)
        self.assertIn(f'<meta property="og:url" content="{url}">', rendered)

    def test_noindex_and_extra_head_are_preserved(self):
        rendered = PAGE(
            "PDF", "", noindex=True, extra_head="<meta name=test>\n"
        )
        self.assertIn('<meta name="robots" content="noindex,follow">', rendered)
        self.assertIn("<meta name=test>", rendered)

    def test_only_long_lists_start_with_the_quick_layout(self):
        quick = "classList.add('quick')"
        self.assertIn(quick, PAGE("सूची", "", surface="catalogue"))
        self.assertNotIn(quick, PAGE("शीर्षक", "", canon="authors/example/work/"))

    def test_only_pages_with_drawn_covers_carry_their_script(self):
        near = "classList.add('nearby')"
        self.assertIn(near, PAGE("सङ्ग्रह", '<span class="cover art"></span>', surface="catalogue"))
        self.assertNotIn(near, PAGE("सूची", "", surface="catalogue"))

    def test_asset_version_changes_with_content(self):
        self.assertEqual(asset_version("same"), asset_version("same"))
        self.assertNotEqual(asset_version("one"), asset_version("two"))

    def test_ocr_source_link_is_safe(self):
        with tempfile.TemporaryDirectory() as td:
            context = BuildContext.for_root(ROOT, output_dir=Path(td))
            write_ocr_page(context, PAGE)
            rendered = (context.site / "ocr" / "index.html").read_text(
                encoding="utf-8"
            )
        self.assertIn("docs/ocr-workflow.md", rendered)

    def test_the_example_of_the_ocr_page_stands_in_the_archive(self):
        texts = ROOT / "archives/authors/bhairav_aryal"
        work = (texts / "naya_bhakha_r_naya_kabitta/text.txt").read_text(encoding="utf-8")
        self.assertIn(ocr.LINE, work)
        self.assertNotIn("भर्रो", work)
        self.assertIn("रह[?]", (texts / "hasoko_jat_thar/text.txt").read_text(encoding="utf-8"))
        self.assertEqual(sum(many for many, _ in ocr.PAGES), 69)
        self.assertEqual(sum(many for many, kept in ocr.PAGES if kept), 57)
        self.assertEqual(sum(kept for _, kept in ocr.PAGES), 12)

    def test_the_ocr_page_shows_its_pictures_and_links_its_source_safely(self):
        with tempfile.TemporaryDirectory() as td:
            context = BuildContext.for_root(ROOT, output_dir=Path(td))
            write_ocr_page(context, PAGE)
            rendered = (context.site / "ocr/index.html").read_text(encoding="utf-8")
        self.assertEqual(len(re.findall(r"<li[ >]", rendered)), len(ocr.GRAPH) + len(ocr.HIDING))
        self.assertEqual(rendered.count("<mark>"), 2)
        self.assertEqual(rendered.count("class=doubt"), len(ocr.DOUBTFUL))
        self.assertNotIn("<img", rendered)
        edges = [len(re.findall("C", path)) for path in re.findall(r'class="edges".*?d="([^"]*)"', rendered)]
        self.assertEqual(edges, [2, 6, 3, 1, 1, 12, 12, 1, 1, 1])    # divides, meets, divides, meets
        self.assertIn('target="_blank" rel="noopener"', rendered)


if __name__ == "__main__":
    unittest.main()
