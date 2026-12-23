import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


PIPELINE = Path(__file__).resolve().parents[1]
ROOT = PIPELINE.parent
sys.path.insert(0, str(PIPELINE))

from sitegen.assets import AssetBundle, install_common_assets, without_comments
from sitegen.context import BuildContext


class AssetInstallationTests(unittest.TestCase):
    def test_missing_optional_assets_do_not_break_common_install(self):
        with tempfile.TemporaryDirectory() as td:
            temporary_root = Path(td)
            context = BuildContext.for_root(temporary_root)
            assets = AssetBundle.load(ROOT)
            install_common_assets(context, assets)
            self.assertTrue((context.site / "style.css").is_file())
            self.assertTrue((context.site / "search.js").is_file())
            self.assertTrue((context.site / "ui.js").is_file())
            self.assertFalse((context.site / "pdfjs").exists())

    def test_shipped_styles_and_scripts_keep_everything_but_comments(self):
        self.assertEqual(
            without_comments("a.css", "a{b:c}\n/* x\n y */\nd{e:f}\n"), "a{b:c}\nd{e:f}\n")
        self.assertEqual(
            without_comments("a.js", " // note\n x=['/*','/*/pdf/*'];  // kept\n"),
            " x=['/*','/*/pdf/*'];  // kept\n")

    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_shipped_scripts_still_parse(self):
        with tempfile.TemporaryDirectory() as td:
            for name in ("ui.js", "search.js"):
                shipped = Path(td) / name
                source = (ROOT / "assets" / "site" / name).read_text(encoding="utf-8")
                shipped.write_text(without_comments(name, source), encoding="utf-8")
                subprocess.run(["node", "--check", str(shipped)], check=True, capture_output=True)

    def test_still_logo_is_the_first_frame_of_the_hover_sheets(self):
        logo = ROOT / "assets" / "logo"
        cell = re.compile(r"M(\d+) (\d+)(h\d+v\d+h-\d+z)")

        def cells(name, top, bottom):
            found = set()
            for opacity, path in re.findall(
                r'<path(?: opacity="([\d.]+)")? d="([^"]*)"/>', (logo / name).read_text()
            ):
                found |= {(float(opacity or 1), x, int(y) - top, rest)
                          for x, y, rest in cell.findall(path) if top <= int(y) < bottom}
            return found

        self.assertTrue(cells("still.svg", 0, 88))
        self.assertEqual(cells("still.svg", 0, 88), cells("hover-mark.svg", 0, 88))
        self.assertEqual(cells("still.svg", 88, 176), cells("hover-book.svg", 0, 88))

    def test_subset_fonts_cover_every_declared_weight(self):
        source = (PIPELINE / "subset_fonts.py").read_text(encoding="utf-8")
        low, _, high = map(int, re.search(r"WEIGHTS = \((\d+), (\d+), (\d+)\)", source).groups())
        declared = {int(weight) for weight in re.findall(
            r"font-weight:(\d+)", (ROOT / "assets/fonts/fontface.css").read_text())}
        self.assertEqual((low, high), (min(declared), max(declared)))


if __name__ == "__main__":
    unittest.main()
