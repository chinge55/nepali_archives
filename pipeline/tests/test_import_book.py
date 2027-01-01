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
        sheet.update(publisher="एक प्रकाशन", source="मेरो किताब{pages}; one copy", genre=["katha"], gaps_checked_in="the scan, 4x crop", added="2027-01-01", adults_only=False)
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
        self.assertIn("  adults_only   (true or false", said)
        self.sheet()
        code, said = self.go()
        for told in ("2 works by फलानो लेखक", "पहिलो-कथा (Pahilo Katha), katha, 2 pages", "कविता (Kabita), kavita, 1 page,", "still in doubt, page 7: राम [घर] गयो",
                     "damaged, page 8: घर [?]यो", "page 7 also shows «भूमिका», by अर्को मान्छे: may this page be public?", "message: Add Phalano Lekhak's Mero Kitab (2 works)", f"rights: public-domain. {BASIS}", "open to everybody, children too: pahilo_katha, kabita"):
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
        self.assertEqual({"notice", "adults_only", "adults_chapters"} & story.keys(), set())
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

    def pdfs(self):
        """The PDFs that would come in."""
        code, said = self.go()
        self.assertEqual(code, 0, said)
        return sorted(line.split("phalano/")[1] for line in said.splitlines() if line.startswith("  archives/") and line.endswith(".pdf"))

    def test_a_text_can_stay_out_and_so_can_its_scan(self):
        self.sheet(lambda s: s["works"]["kabita"].update(skip="not ours to publish"))
        code, said = self.go()
        self.assertIn("left out: kabita (not ours to publish)", said)
        self.assertIn("the file of the whole book stays out", said)
        self.assertNotIn("phalano/kabita/", said)
        self.assertEqual(self.pdfs(), ["pahilo_katha/pahilo_katha.pdf"], "the whole book would show its page")
        self.sheet(lambda s: (s["works"]["kabita"].update(skip=""), s["works"]["pahilo-katha"].update(scan=False)))
        code, said = self.go("--yes", self.sign())
        self.assertEqual(code, 0, said)
        self.assertEqual([p for p in self.git("show", "--name-only", "--format=").split() if p.endswith(".pdf")], ["archives/authors/phalano/kabita/kabita.pdf"])
        story = self.record("pahilo_katha")
        self.assertEqual((story["source"]["pdf"], story["formats"]["pdf"], story["text"]["gaps"][0]["page"]), (None, None, 8))

    def test_a_page_that_stays_out_is_in_no_other_file(self):
        self.works[1]["pages"] = [8, 9]                             # the poem begins below the end of the story
        self.package()
        for stays_out in ({"scan": False}, {"skip": "here already"}):
            self.sheet(lambda s: s["works"]["pahilo-katha"].update({"scan": True, "skip": "", **stays_out}))
            code, said = self.go()
            self.assertEqual((code, "page 8 also shows pahilo-katha" in said, "pages_allowed" in said), (2, True, True), said)
        self.sheet(lambda s: s.update(pages_allowed={"8": "public with the story that is here"}))
        self.assertEqual(self.pdfs(), ["kabita/kabita.pdf"], "page 7 was not allowed, so the whole book stays out")
        self.assertIn("page 8 may be public: public with the story that is here", self.go()[1])
        self.sheet(lambda s: s["pages_allowed"].update({"7": "the same"}))
        self.assertEqual(self.pdfs(), ["_source_books/mero_kitab.pdf", "kabita/kabita.pdf"])
        self.sheet(lambda s: (s["works"]["kabita"].update(scan=False), s.update(pages_allowed={})))
        self.assertEqual(self.pdfs(), [])

    def test_pages_are_numbers(self):
        for pages in (["8"], [], [0], None, [True]):
            self.works[1]["pages"] = pages
            self.package()
            self.assertIn("kabita: the pages must be numbers", self.go("--author", "phalano")[1])

    def test_a_text_for_adults_asks_first_and_has_no_file(self):
        self.works[1]["pages"] = [8, 9]
        self.package()
        self.sheet(lambda s: s["works"]["kabita"].update(adults_only=True, notice="एउटा हरफ।"))
        code, said = self.go()
        self.assertEqual((code, "the scan of pahilo-katha would show what stays out" in said, "pages_allowed" in said), (2, True, False), said)
        self.sheet(lambda s: s.update(pages_allowed={"8": "no reason is good enough"}))
        self.assertIn("page 8 also shows kabita", self.go()[1])
        self.sheet(lambda s: (s.update(pages_allowed={}), s["works"]["pahilo-katha"].update(scan=False)))
        code, said = self.go()
        for told in ("only for readers of 18 and over", "with the line: एउटा हरफ।", "open to everybody, children too: pahilo_katha\n"):
            self.assertIn(told, said)
        self.assertEqual(self.pdfs(), [])
        self.assertEqual(self.go("--yes", self.sign())[0], 0)
        poem, story = self.record("kabita"), self.record("pahilo_katha")
        self.assertEqual((poem["adults_only"], poem["notice"], poem["source"]["pdf"], poem["formats"]["pdf"]), (True, "एउटा हरफ।", None, None))
        self.assertNotIn("adults_only", story)

    def test_for_the_whole_book_and_for_one_chapter(self):
        self.sheet(lambda s: s.update(adults_only=True))
        self.assertIn("must say why in 'notice'", self.go()[1])
        self.sheet(lambda s: (s.update(adults_only=True), [t.update(notice="एउटा हरफ।") for t in s["works"].values()]))
        self.assertEqual(self.pdfs(), [])
        self.assertNotIn("open to everybody", self.go()[1])
        self.works[0]["text"] = "पहिलो भाग\n\n१\nराम घर [?]यो ।\n\n२\nसीता आइन् ।\n\n३\nसकियो ।\n"
        self.package()
        self.sheet(lambda s: (s.update(adults_only=False), s["works"]["pahilo-katha"].update(notice="", adults_chapters=[{"section": "पहिलो भाग", "chapter": "२"}])))
        self.assertIn("asks the age before पहिलो भाग २", self.go()[1])
        self.assertEqual(self.pdfs(), ["kabita/kabita.pdf"])
        self.assertEqual(self.go("--yes", self.sign())[0], 0)
        self.assertEqual(self.record("pahilo_katha")["adults_chapters"], [{"section": "पहिलो भाग", "chapter": "२"}])

    def test_nothing_in_the_sheet_is_passed_over(self):
        for change, told in ((lambda s: s["works"]["kabita"].update(adult_only=True), "kabita → adult_only: not known here"),
                             (lambda s: s["works"]["kabita"].update(scan="false"), "kabita → scan: cannot be 'false'"),
                             (lambda s: s.update(adults_only="no"), "adults_only: cannot be 'no'"),
                             (lambda s: s["works"]["kabita"].pop("notice"), "kabita → notice: is missing"),
                             (lambda s: s.update(rights_basis="x"), "rights_basis: not known here"),
                             (lambda s: s.update(pages_allowed={"8": ""}), "pages_allowed → 8"),
                             (lambda s: s["works"].pop("kabita"), "name different texts: kabita")):
            shutil.rmtree(self.root / ".ingest-work", ignore_errors=True)
            self.sheet(change)
            code, said = self.go()
            self.assertEqual((code, told in said), (2, True), said)

    def test_rights_are_inherited_only_from_a_death(self):
        file = self.root / "archives/authors/phalano/purano/metadata.json"

        def rights(*bases, status="public-domain"):
            for n, basis in enumerate(bases):
                here = file if not n else file.parent.with_name(f"purano_{n}") / "metadata.json"
                here.parent.mkdir(exist_ok=True)
                here.write_text(json.dumps({**json.loads(file.read_text(encoding="utf-8")), "rights": {"status": status, "basis": basis}}), encoding="utf-8")
            return import_book._author("phalano")[1]
        unsaid = {"status": "??", "basis": "??"}
        self.assertEqual(rights("Author has waived all rights to these contributed works and dedicated them to the public domain."), unsaid)
        self.assertEqual(rights("Anonymous account written c. 1850s; the author cannot have lived past 1976."), unsaid)
        self.assertEqual(rights(f"Author died {import_book.date.today().year - 50}; not free before the end of the year."), unsaid)
        self.assertEqual(rights(BASIS, status="permission-granted"), unsaid)
        self.assertEqual(rights(BASIS, BASIS, f"{BASIS} (One edition carries an ISBN.)"), {"status": "public-domain", "basis": BASIS})
        self.assertEqual(rights(BASIS, "Author died 1901."), unsaid, "the works do not agree")
        self.assertEqual(rights(BASIS, "The author gave this one work."), unsaid)
        code, said = self.go("--author", "phalano")
        self.assertIn("  rights → status   (public-domain or permission-granted)", said)
        self.assertIn("  rights → basis   (why, for exactly these works)", said)
        self.sheet(lambda s: s.update(rights={"status": "somehow", "basis": "x"}))
        self.assertIn("'somehow'", self.go()[1])
        self.sheet(lambda s: s.update(rights={"status": "permission-granted", "basis": "A letter of the author."}))
        self.assertIn("rights: permission-granted. A letter of the author.", self.go()[1])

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

    def test_a_file_of_somebody_else_stays(self):
        self.sheet()
        seen = self.sign()
        stage, there = (self.root / base / "archives/authors/phalano/kabita" for base in (".ingest-work/books/mero_kitab-abababab/stage", ""))
        there.mkdir()
        for staged in (False, True):                                # even if it is the same to the last byte
            shutil.copyfile(stage / "text.txt", there / "text.txt")
            if staged:
                self.git("add", "archives/authors/phalano/kabita/text.txt")
            code, said = self.go("--yes", seen)
            self.assertEqual((code, "was never committed: somebody put it there" in said), (2, True), said)
            self.assertEqual((there / "text.txt").read_bytes(), self.works[1]["text"].encode())
        self.assertEqual(self.git("diff", "--cached", "--name-only").split(), ["archives/authors/phalano/kabita/text.txt"], "still staged")
        self.git("reset", "-q")
        (there / "text.txt").unlink()

        real = import_book.os.link

        def meanwhile(part, target):                                # it comes there while the command is at work
            if target.name == "text.txt" and target.parent.name == "pahilo_katha":
                target.write_bytes(b"mine")
            real(part, target)
        with mock.patch.object(import_book.os, "link", meanwhile):
            self.assertEqual(self.go("--yes", seen)[0], 2)
        self.assertEqual([(p.name, p.read_bytes()) for p in (there.parent / "pahilo_katha").iterdir()], [("text.txt", b"mine")])
        self.assertEqual(list(there.iterdir()), [], "a folder that was there stays, what the command wrote is gone")

    def test_what_is_committed_already_stays_as_it_is(self):
        self.sheet(lambda s: s["works"]["kabita"].update(skip="later"))
        self.assertEqual(self.go("--yes", self.sign())[0], 0)
        self.sheet(lambda s: s["works"]["kabita"].update(skip=""))
        seen, real = self.sign(), import_book._git
        with mock.patch.object(import_book, "_git", lambda *a, **k: (_ for _ in ()).throw(import_book.Refused("no")) if a[0] == "commit" else real(*a, **k)):
            self.assertEqual(self.go("--yes", seen)[0], 2)
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.assertEqual(self.go("--yes", seen)[0], 0)
        self.assertEqual(sorted(p.rsplit("/", 1)[1] for p in self.git("show", "--name-only", "--format=").split()), ["kabita.pdf", "mero_kitab.pdf", "metadata.json", "text.txt"])

    def stops_dead(self, seen, at):
        """Stop the process just after linking a text or as it calls git."""
        done = subprocess.run([sys.executable, "-c", f"""
import os, sys
sys.path.insert(0, {str(self.root / "pipeline")!r})
import import_book
if {at!r} == "link":
    link = os.link
    def stop_after_link(part, target):
        link(part, target)
        if target.name == "text.txt":
            os._exit(9)
    os.link = stop_after_link
else:
    real = import_book._git
    import_book._git = lambda *a, **k: os._exit(9) if a[0] == {at!r} else real(*a, **k)
import_book.main([{str(self.folder)!r}, "--yes", {seen!r}])"""], capture_output=True, text=True)
        self.assertEqual(done.returncode, 9, done.stdout + done.stderr)

    def test_retry_leaves_a_moved_text_alone(self):
        self.sheet()
        seen = self.sign()
        self.stops_dead(seen, "link")  # the text is there, but not yet in the log
        self.assertIn("move it away", self.go("--yes", seen)[1])
        text = self.root / "archives/authors/phalano/kabita/text.txt"
        backup = text.rename(self.root.parent / "backup.txt")
        expected = (self.folder / "kabita.txt").read_bytes()
        self.assertEqual(backup.read_bytes(), expected)
        code, said = self.go("--yes", seen)
        self.assertEqual(code, 0, said)
        self.assertEqual(backup.read_bytes(), expected)
        self.assertEqual(text.read_bytes(), expected)
        self.assertFalse(backup.samefile(text))

    def test_broken_off_it_goes_on(self):
        self.sheet()
        seen = self.sign()
        for at in ("add", "commit"):
            self.stops_dead(seen, at)
            self.assertNotEqual(self.git("status", "--porcelain"), "")
            code, said = self.go()
            self.assertEqual((code, "a run was broken off; what it had written is taken away: 7 files" in said), (0, True), said)
            self.unchanged()
        self.stops_dead(seen, "commit")
        code, said = self.go("--yes", seen)
        self.assertEqual(code, 0, said)
        self.assertEqual(self.git("status", "--porcelain"), "")

    def test_broken_off_and_changed_by_somebody_since(self):
        self.sheet()
        seen = self.sign()
        self.stops_dead(seen, "add")
        theirs = self.root / "archives/authors/phalano/kabita/text.txt"
        theirs.write_text("अर्कै\n", encoding="utf-8")
        self.assertIn("somebody put it there", self.go("--yes", seen)[1])
        self.assertEqual(self.git("status", "--porcelain", "-uall").split(), ["??", "archives/authors/phalano/kabita/text.txt"])
        self.assertEqual(theirs.read_text(encoding="utf-8"), "अर्कै\n")

    def test_broken_off_after_the_commit(self):
        self.sheet()
        self.stops_dead(self.sign(), "rev-parse")
        self.assertIn("in the archive already", self.go()[1])
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.assertEqual(len(self.git("show", "--name-only", "--format=").split()), 7)


if __name__ == "__main__":
    unittest.main()
