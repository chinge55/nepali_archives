"""A finished book comes in whole, only after a yes to exactly what was shown, and never over something that is there."""
import contextlib
import hashlib
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "pipeline"))

import import_book                                                  # noqa: E402

AUTHOR = {"id": "phalano", "name": "फलानो लेखक", "name_roman": "Phalano Lekhak"}
BASIS = "Author died 1900; long in the public domain."


class ImportBook(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = tempfile.TemporaryDirectory()
        root = Path(cls.model.name) / "archive"
        shutil.copytree(REPO / "pipeline", root / "pipeline", ignore=shutil.ignore_patterns("tests", "__pycache__", "*.json"))
        for file in ("metadata.schema.json", "assets/chhanda/catalogue.json"):
            (root / file).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(REPO / file, root / file)
        work = root / "archives/authors/phalano/purano"
        work.mkdir(parents=True)
        (work / "text.txt").write_text("बिहान भयो र घाम लाग्यो पहाडमा ।\n\nसकियो ।\n", encoding="utf-8")
        (work / "metadata.json").write_text(json.dumps({
            "id": "purano", "title": "पुरानो", "author": AUTHOR, "language": "ne", "rights": {"status": "public-domain", "basis": BASIS},
            "source": {"name": "x"}, "text": {"extraction_method": "manual", "ocr_status": "none"},
            "formats": {"pdf": None, "txt": "text.txt", "html": "reader.html", "epub": "reader.epub"}}, ensure_ascii=False), encoding="utf-8")
        (root / ".gitignore").write_text("/.ingest-work/\n__pycache__/\n")
        for command in (["init", "-q", "-b", "main"], ["config", "user.name", "Test"], ["config", "user.email", "test@example.org"],
                        ["add", "."], ["commit", "-qm", "begin"], ["checkout", "-qb", "a-book"]):
            subprocess.run(["git", *command], cwd=root, check=True)

    @classmethod
    def tearDownClass(cls):
        cls.model.cleanup()

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root, self.folder = Path(temp.name) / "archive", Path(temp.name) / "result"
        shutil.copytree(Path(self.model.name) / "archive", self.root)
        for one in (mock.patch.object(import_book, "ROOT", self.root),):
            one.start()
            self.addCleanup(one.stop)
        self.works = [
            {"name": "pahilo-katha", "title": "पहिलो-कथा", "kind": "prose", "pages": [7, 8], "text": "राम घर [?]यो ।\n",
             "about": {"printed": {"7": "५", "8": "६"}, "decisions": [{"page": 7, "before": "राम", "chosen": "घर", "after": "गयो", "open": True}],
                       "gaps": [{"marker": "[?]", "context": "घर [?]यो", "page": 8, "cause": "ink-loss", "extent": "one letter", "conjecture": None}],
                       "shared": [{"page": 7, "title": "भूमिका", "by": "अर्को मान्छे"}]}},
            {"name": "kabita", "title": "कविता", "kind": "verse", "pages": [9], "text": "पानी पर्‍यो\nझरी पर्‍यो\n",
             "about": {"printed": {"9": "७"}, "decisions": [], "gaps": []}}]
        self.package()

    def package(self, **other):
        """The folder as it arrives (docs/ocr-workflow.md)."""
        shutil.rmtree(self.folder, ignore_errors=True)
        self.folder.mkdir()
        files = {"book.pages.pdf": b"%PDF-1.7 all"}
        for work in self.works:
            files |= {f"{work['name']}.txt": work["text"].encode(), f"{work['name']}.json": json.dumps(work["about"]).encode(), f"{work['name']}.pdf": b"%PDF-1.7 " + work["name"].encode()}
        for name, data in files.items():
            (self.folder / name).write_bytes(data)
        rows = [{k: w[k] for k in ("name", "title", "kind", "pages")} for w in self.works]
        (self.folder / "book.package.json").write_text(json.dumps({
            "form": "na-book/1", "source": {"file": "Mero Kitab.pdf", "sha256": "ab" * 32, "pages": 12}, "book": {"title": "मेरो किताब", "byline": None},
            "works": rows, "files": {n: hashlib.sha256(d).hexdigest() for n, d in files.items()}, **other}), encoding="utf-8")

    def go(self, *given):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = import_book.main([str(self.folder), *given])
        return code, out.getvalue()

    def sheet(self, change=None):
        """Begin, and say everything that is still open."""
        file = self.root / ".ingest-work/books/mero_kitab-abababab/book.json"
        if not file.exists():
            self.go("--author", "phalano")
        sheet = json.loads(file.read_text(encoding="utf-8"))
        sheet.update(publisher="एक प्रकाशन", source="मेरो किताब{pages}; one copy", genre=["katha"], gaps_checked_in="the scan, 4x crop", added="2027-01-01")
        if change:
            change(sheet)
        file.write_text(json.dumps(sheet, ensure_ascii=False), encoding="utf-8")

    def sign(self):
        code, said = self.go()
        self.assertEqual(code, 0, said)
        return re.search(r"--yes (\w+)", said)[1]

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.root, capture_output=True, text=True, check=True).stdout

    def unchanged(self):
        self.assertEqual(self.git("log", "--format=%s").split("\n")[0], "begin")
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.assertEqual([p.name for p in (self.root / "archives/authors/phalano").iterdir()], ["purano"])

    def record(self, work):
        return json.loads((self.root / f"archives/authors/phalano/{work}/metadata.json").read_text(encoding="utf-8"))

    def test_from_the_folder_to_the_commit(self):
        code, said = self.go()
        self.assertEqual((code, "--author ID" in said), (2, True))
        code, said = self.go("--author", "phalano")
        self.assertEqual(code, 1)
        for open_point in ("publisher", "source", "genre", "gaps_checked_in"):
            self.assertIn(f"  {open_point}\n", said)
        self.sheet()
        code, said = self.go()
        for told in ("2 works by फलानो लेखक", "पहिलो-कथा (Pahilo Katha), katha, 2 pages", "कविता (Kabita), kavita, 1 page,", "still in doubt, page 7: राम [घर] गयो",
                     "damaged, page 8: घर [?]यो", "page 7 also shows «भूमिका», by अर्को मान्छे: may this page be public?", "message: Add Phalano Lekhak's Mero Kitab (2 works)"):
            self.assertIn(told, said)
        self.unchanged()
        (self.root / "other.txt").write_text("x")                   # work of somebody else, staged and not staged
        self.git("add", "other.txt")
        (self.root / ".gitignore").write_text("changed\n")
        code, said = self.go("--yes", self.sign())
        self.assertEqual(code, 0, said)
        self.assertEqual(sorted(self.git("show", "--name-only", "--format=").split()), [f"archives/authors/phalano/{p}" for p in (
            "_source_books/mero_kitab.pdf", "kabita/kabita.pdf", "kabita/metadata.json", "kabita/text.txt",
            "pahilo_katha/metadata.json", "pahilo_katha/pahilo_katha.pdf", "pahilo_katha/text.txt")])
        self.assertEqual(self.git("log", "-1", "--format=%B").strip(), "Add Phalano Lekhak's Mero Kitab (2 works)")
        self.assertEqual(self.git("diff", "--cached", "--name-only").split(), ["other.txt"])
        self.assertEqual((self.root / "archives/authors/phalano/kabita/text.txt").read_bytes(), self.works[1]["text"].encode())
        code, said = self.go()
        self.assertEqual((code, "in the archive already" in said), (2, True))

    def test_what_the_record_says(self):
        self.sheet(lambda s: s["works"]["pahilo-katha"].update(note="One sentence more."))
        self.assertEqual(self.go("--yes", self.sign())[0], 0)
        story, poem = self.record("pahilo_katha"), self.record("kabita")
        self.assertEqual(story["description"], "From the collection मेरो किताब. One sentence more. Print damaged in the source is marked […] / [?] in the text; see text.gaps.")
        self.assertEqual((story["source"]["name"], poem["source"]["name"]), ("मेरो किताब (पृ. ५–६); one copy", "मेरो किताब (पृ. ७); one copy"))
        self.assertEqual((story["author"], story["rights"]["basis"], story["pages"], story["text"]["proofread"]), (AUTHOR, BASIS, 2, False))
        gap, = story["text"]["gaps"]
        self.assertEqual((gap["id"], gap["page"], gap["folio"], gap["checked_in"]), ("gap-1", 2, "६", "the scan, 4x crop"), "the page in the PDF kept with the work")
        self.assertEqual((poem["genre"], story["genre"], "gaps" in poem["text"]), (["kavita"], ["katha"], False))

    def test_a_folder_that_was_touched(self):
        for name, data in (("kabita.txt", "अर्कै\n"), ("book.pages.pdf", "%PDF-other")):
            self.package()
            (self.folder / name).write_text(data, encoding="utf-8")
            code, said = self.go("--author", "phalano")
            self.assertEqual((code, f"{name} was changed" in said), (2, True), said)
        self.package()
        (self.folder / "kabita.pdf").unlink()
        self.assertIn("missing, or not a file: kabita.pdf", self.go("--author", "phalano")[1])
        self.package(form="na-book/2")
        self.assertIn("only 'na-book/1' is known here", self.go("--author", "phalano")[1])
        self.package(works=[{"name": "../x", "title": None, "kind": "verse", "pages": [1]}])
        self.assertIn("not a name", self.go("--author", "phalano")[1])
        self.assertFalse((self.root / ".ingest-work").exists())

    def test_a_yes_holds_only_for_what_was_shown(self):
        self.sheet()
        seen = self.sign()
        self.assertEqual(self.sign(), seen, "the same is the same")
        self.sheet(lambda s: s["works"]["kabita"].update(title="कविता !"))
        code, said = self.go("--yes", seen)
        self.assertEqual((code, "something has changed" in said), (2, True))
        seen = self.sign()
        self.git("checkout", "-qb", "another")
        self.assertEqual(self.go("--yes", seen)[0], 2, "another branch is another question")
        self.unchanged()

    def test_never_over_something_that_is_there(self):
        self.sheet(lambda s: s["works"]["kabita"].update(id="purano"))
        before = (self.root / "archives/authors/phalano/purano/text.txt").read_bytes()
        code, said = self.go()
        self.assertEqual((code, "is there already" in said), (2, True))
        self.assertEqual((self.root / "archives/authors/phalano/purano/text.txt").read_bytes(), before)
        self.sheet(lambda s: s["works"]["kabita"].update(id="naya"))
        loose = self.root / "archives/authors/phalano/naya/scan.pdf"           # somebody is at work there
        loose.parent.mkdir()
        loose.write_bytes(b"x")
        self.assertIn("is there already, with other files", self.go()[1])
        self.sheet(lambda s: s["works"]["kabita"].update(id="pahilo_katha"))
        self.assertIn("the address must be new", self.go()[1])
        self.sheet(lambda s: s["works"]["kabita"].update(id="../kabita"))
        self.assertIn("the address must be new", self.go()[1])

    def test_it_says_what_may_be_here_already(self):
        self.works[1].update(title="पूरानो", text="बिहान भयो र घाम लाग्यो पहाड़मा।\nअर्को हरफ\n")
        self.package()
        self.sheet(lambda s: s["works"]["kabita"].update(id="arko"))
        self.assertIn("kabita: perhaps here already as phalano/purano (पुरानो)", self.go()[1])
        self.assertEqual(json.loads(subprocess.run([sys.executable, str(self.root / "pipeline/import_book.py"), "--known"], capture_output=True, text=True, check=True).stdout),
                         [{"title": "पुरानो", "begins": "बिहान भयो र घाम लाग्यो पहाडमा ।", "id": "phalano/purano"}])

    def test_a_text_can_stay_out_and_so_can_its_scan(self):
        self.sheet(lambda s: s["works"]["kabita"].update(skip="here already"))
        code, said = self.go()
        self.assertIn("left out: kabita (here already)", said)
        self.assertNotIn("phalano/kabita/", said)
        self.sheet(lambda s: (s["works"]["kabita"].update(skip=""), s["works"]["pahilo-katha"].update(scan=False)))
        code, said = self.go("--yes", self.sign())
        self.assertEqual(code, 0, said)
        self.assertEqual([p for p in self.git("show", "--name-only", "--format=").split() if p.endswith(".pdf")], ["archives/authors/phalano/kabita/kabita.pdf"])
        story = self.record("pahilo_katha")
        self.assertEqual((story["source"]["pdf"], story["formats"]["pdf"], story["text"]["gaps"][0]["page"]), (None, None, 8))

    def test_no_path_of_a_computer_becomes_public(self):
        self.sheet(lambda s: s.update(gaps_checked_in="/" + "home/somebody/scan.pdf"))
        self.assertIn("phalano/pahilo_katha/metadata.json: a path of a computer, or a key, would become public", self.go()[1])
        self.sheet(lambda s: s.update(message="Add /" + "mnt/disk/book"))
        self.assertIn("the message: a path of a computer", self.go()[1])

    def test_what_the_archive_would_refuse_is_said_before(self):
        self.works[0]["about"]["gaps"][0].update(cause=None)
        self.package()
        self.sheet()
        self.assertIn("works → pahilo-katha → gaps → gap-1 → cause", self.go()[1])
        self.sheet(lambda s: s["works"]["pahilo-katha"]["gaps"]["gap-1"].update(cause="rain"))
        self.assertIn("phalano/pahilo_katha: metadata fails schema: 'rain'", self.go()[1])
        self.sheet(lambda s: (s["works"]["pahilo-katha"]["gaps"]["gap-1"].update(cause="torn"), s.update(collection="डा. फलानो")))
        self.assertIn("a collection has no dot", self.go()[1])

    def test_the_scan_keeps_its_name(self):
        for name, short in (("Mero Kitab.pdf", "mero_kitab"), ("dhrub_charit.pdf", "dhrub_charit"), ("jaya-bhudi.v2.pdf", "jaya_bhudi_v2"), ("दश औतार.pdf", "dash_autar")):
            self.assertEqual(import_book._short({"source": {"file": name}}), short)

    def test_a_book_never_goes_straight_to_main(self):
        self.git("checkout", "-q", "main")
        self.assertIn("never goes straight to main", self.go("--author", "phalano")[1])

    def test_all_or_nothing(self):
        self.sheet()
        seen, real = self.sign(), import_book._git

        def fails(*args, **more):
            if args[0] == "commit":
                raise import_book.Refused("no room on the disk")
            return real(*args, **more)
        with mock.patch.object(import_book, "_git", fails):
            code, said = self.go("--yes", seen)
        self.assertEqual((code, "no room on the disk" in said), (2, True))
        self.unchanged()
        self.assertEqual(self.go("--yes", seen)[0], 0, "and then it goes through")

    def test_broken_off_it_goes_on(self):
        self.sheet()
        seen = self.sign()
        stage = self.root / ".ingest-work/books/mero_kitab-abababab/stage"     # the power went after two files and a half
        for path in ("kabita/text.txt", "kabita/metadata.json"):
            target = self.root / "archives/authors/phalano" / path
            target.parent.mkdir(exist_ok=True)
            shutil.copyfile(stage / "archives/authors/phalano" / path, target)
        (self.root / "archives/authors/phalano/kabita/.kabita.pdf.part").write_bytes(b"%PD")
        code, said = self.go("--yes", seen)
        self.assertEqual(code, 0, said)
        self.assertEqual(self.git("status", "--porcelain"), "")


if __name__ == "__main__":
    unittest.main()
