import json
import sys
import tempfile
import unittest
from pathlib import Path

PIPELINE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PIPELINE))

from pipeline.validate import validate_authors

WORK = PIPELINE.parent / "archives/authors/sundarananda_banda/adhyatma_ramayan"
TEXT = "सुन्दरकाण्ड\n\n१\n\nपहिलो अध्यायको पाठ ।\n\n२\n\nदोस्रो अध्यायको पाठ ।\n\n३\n\nतेस्रो अध्यायको पाठ ।\n"


class FilesOfWorksForAdults(unittest.TestCase):
    """The reader is asked on the site every time; a file once downloaded never asks again."""

    def errors(self, pdf, listed):
        meta = json.loads((WORK / "metadata.json").read_text(encoding="utf-8"))
        meta["text"]["gaps"] = []
        meta["adults_chapters"] = [{"section": "सुन्दरकाण्ड", "chapter": "२"}]
        meta["formats"]["pdf"] = "scan.pdf" if listed else None
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "authors/sundarananda_banda/adhyatma_ramayan"
            folder.mkdir(parents=True)
            (folder / "metadata.json").write_text(json.dumps(meta), encoding="utf-8")
            (folder / "text.txt").write_text(TEXT, encoding="utf-8")
            if pdf:
                (folder / "scan.pdf").write_bytes(b"%PDF-1.4\n")
            return validate_authors(Path(tmp) / "authors")[2]

    def test_a_scan_beside_a_closed_chapter_is_refused(self):
        self.assertEqual(self.errors(pdf=False, listed=False), [])
        for listed in (True, False):
            self.assertIn("must have no PDF", "\n".join(self.errors(pdf=True, listed=listed)))


if __name__ == "__main__":
    unittest.main()
