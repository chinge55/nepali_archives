"""The index for finding a line in any spelling, and the folding it shares with the browser."""

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
from sitegen.assets import without_comments
from sitegen.lines import WORD, fold, page_words, write_line_index

NEAR = ROOT / "assets/site/near.js"


def work(text, extra=""):
    return f'<h1>शीर्षक</h1>\n  <div class="work verse" data-pagefind-body><span data-pagefind-filter="genre[data-v]" data-v="kavita"></span>\n{text}\n  </div>\n<p>डाउनलोड</p>{extra}'


class LineTests(unittest.TestCase):
    def index(self, pages):
        site = Path(self.tmp.name)
        for path, page in pages.items():
            folder = site / "authors" / path
            folder.mkdir(parents=True)
            (folder / "index.html").write_text(page, encoding="utf-8")
        write_line_index(SimpleNamespace(site=site))
        found = json.loads((site / "khoj/pages.json").read_text(encoding="utf-8"))
        pieces = [(site / "khoj" / found["version"] / f"{n}.txt").read_text(encoding="utf-8") for n in range(len(found["starts"]))]
        return found, dict(line.split(" ", 1) for piece in pieces for line in piece.split("\n") if line)

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)

    def test_spellings_that_sound_alike_have_one_key(self):
        for one, other in [("यि", "इ"), ("यी", "ई"), ("उमेर्", "उमेर"), ("जिवन", "जीवन"), ("वन", "बन"), ("सुंदर", "सुन्दर"),
                           ("साँझ", "सांझ"), ("ज्ञान", "ग्यान"), ("कृति", "क्रिति"), ("गये", "गए"), ("शहर", "सहर"), ("उमेर्\u200cदेखि", "उमेरदेखि")]:
            self.assertEqual(fold(one), fold(other), (one, other))
        self.assertNotEqual(fold("मन"), fold("मान"))

    def test_the_index_holds_the_text_of_the_work_alone(self):
        self.assertEqual(page_words(work('<span class="ln">एक दुई,</span><br>तीन<b>चार</b>')), ["एक", "दुई", "तीनचार"])
        found, words = self.index({"a/one": work("फूल फूल फूल पात"), "a/two": work("पात"), "a/long": "<p>सूची</p>"})
        self.assertEqual(found["pages"], ["a/one/", "a/two/"])
        self.assertEqual(words, {"फुल": "0*", "पात": "0,1"})

    def test_a_text_for_adults_stays_out(self):
        closed = ('<section class="age age-part" data-pagefind-ignore="all">\n<p>प्रश्न</p>\n</section>\n'
                  '<div class="after-age" data-pagefind-ignore="all" hidden><div class="verse" data-sealed="patha.bin"></div></div>')
        found, words = self.index({"a/open": work(f"खुला\n{closed}\nपाठ"), "a/closed": '<div class="work prose" data-sealed="patha.bin"></div>'})
        self.assertEqual((found["pages"], set(words)), (["a/open/"], {fold("खुला"), fold("पाठ")}))

    @unittest.skipUnless(shutil.which("node"), "node is not installed")
    def test_the_browser_folds_as_the_build_does(self):
        words = sorted({w for path in sorted(ROOT.glob("archives/authors/*/*/text.txt"))[::7] for w in WORD.findall(path.read_text(encoding="utf-8"))})
        module = Path(self.tmp.name, "near.mjs")
        module.write_text(without_comments("near.js", NEAR.read_text(encoding="utf-8")), encoding="utf-8")
        script = ("import {fold} from './near.mjs'; let s=''; process.stdin.setEncoding('utf8').on('data', d => s += d).on('end', () => "
                  "process.stdout.write(s.split('\\n').map(fold).join('\\n')));")
        process = subprocess.run(["node", "--input-type=module", "-e", script.replace("./near.mjs", module.as_uri())],
                                 input="\n".join(words), capture_output=True, text=True, check=True)
        self.assertGreater(len(words), 10_000)
        self.assertEqual([(w, f) for w, f in zip(words, process.stdout.split("\n")) if fold(w) != f][:5], [])


if __name__ == "__main__":
    unittest.main()
