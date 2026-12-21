"""Crop-check sheets for reconciled sections (coordinator step after reconciliation).

Reconcilers read shrunk whole pages and cannot judge marks that are a few
pixels wide (ँ/ं, ब/व, झ/भ, ङ्क/ङ्ग).  This step aligns every reconciled
section word by word with Tesseract's word boxes and renders each disagreement
as an enlarged crop of the printed word, so a reviewer (any agent with image
reading, or a person) can decide from the ink.  It writes, under
``<run>/crops/``:

* ``diffs.json`` — one item per disagreement: section, text offset, the
  reconciled word, Tesseract's reading, kind, page and box;
* ``sheet-<kind>-<n>.png`` — numbered contact sheets (item ids in the corner);
* ``index.md`` — the items per sheet, for reading next to the images.

Nothing here edits a reconciled text.  Decisions go into the materialize
decisions file (``book materialize``) as ``fixes`` that cite section, offset
and the word being replaced.
"""
from __future__ import annotations

import difflib
import json
import re
import subprocess
from dataclasses import dataclass, asdict
from pathlib import Path

from .book_workflow import BookWorkflow, WorkflowError

# The marks that whole-page reading gets wrong.  The alignment skeleton
# collapses each pair, so words that differ only there still align and are
# reported; anything else that differs is a normal (unaligned) disagreement.
_PUNCT = re.compile(r"[^\u0900-\u097F]|[।॥]")
CONFUSABLE = re.compile(r"[ँंबवझभङ]")
KINDS = ("nasal", "nga", "ba", "jha", "mixed", "unaligned")


def core(word: str) -> str:
    return _PUNCT.sub("", word)


def skeleton(word: str) -> str:
    word = re.sub("[ँं]", "", core(word))
    return word.replace("ङ्ग", "ङ्क").replace("ब", "व").replace("झ", "भ")


def classify(ours: str, theirs: str) -> str:
    if re.sub("[ँं]", "", ours) == re.sub("[ँं]", "", theirs):
        return "nasal"
    if ours.replace("ङ्ग", "ङ्क") == theirs.replace("ङ्ग", "ङ्क"):
        return "nga"
    if ours.replace("ब", "व") == theirs.replace("ब", "व"):
        return "ba"
    if ours.replace("झ", "भ") == theirs.replace("झ", "भ"):
        return "jha"
    return "mixed"


@dataclass
class OcrWord:
    page: int
    box: tuple[int, int, int, int]  # left, top, width, height
    text: str


@dataclass
class CropItem:
    id: int
    section: str
    offset: int
    text: str
    tesseract: str
    kind: str
    page: int
    box: tuple[int, int, int, int]


def parse_tsv(page: int, tsv: str) -> list[OcrWord]:
    words = []
    for line in tsv.splitlines()[1:]:
        cells = line.split("\t")
        if len(cells) == 12 and cells[0] == "5" and cells[11].strip():
            left, top, width, height = map(int, cells[6:10])
            words.append(OcrWord(page, (left, top, width, height), cells[11]))
    return words


def align_section(section: str, text: str, words: list[OcrWord],
                  include_unaligned: bool = True) -> list[CropItem]:
    """Report every word whose reading differs from Tesseract's.

    Aligned words that differ only in a confusable mark get that kind.  Short
    unaligned runs whose reconciled text has a confusable letter are reported
    as ``unaligned`` with the union box of Tesseract's words for that run.
    """
    ours = [(m.start(), m.group()) for m in re.finditer(r"\S+", text)]
    a = [skeleton(word) for _, word in ours]
    b = [skeleton(word.text) for word in words]
    items: list[CropItem] = []
    matcher = difflib.SequenceMatcher(None, a, b, autojunk=False)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for k in range(i2 - i1):
                offset, word = ours[i1 + k]
                theirs = words[j1 + k]
                if a[i1 + k] and core(word) != core(theirs.text):
                    items.append(CropItem(0, section, offset, core(word), core(theirs.text),
                                          classify(core(word), core(theirs.text)),
                                          theirs.page, theirs.box))
        elif include_unaligned and tag == "replace" and i2 - i1 <= 4 and j2 > j1:
            phrase = " ".join(word for _, word in ours[i1:i2])
            run = words[j1:j2]
            theirs_text = "".join(w.text for w in run)
            if (sorted(CONFUSABLE.findall(phrase)) == sorted(CONFUSABLE.findall(theirs_text))
                    or len({w.page for w in run}) != 1):
                continue  # differs only in marks the crops are not for, or spans pages
            left = min(w.box[0] for w in run)
            top = min(w.box[1] for w in run)
            right = max(w.box[0] + w.box[2] for w in run)
            bottom = max(w.box[1] + w.box[3] for w in run)
            if bottom - top > 160:  # spans lines: no single crop shows it
                continue
            items.append(CropItem(0, section, ours[i1][0], phrase,
                                  " ".join(w.text for w in run), "unaligned",
                                  run[0].page, (left, top, right - left, bottom - top)))
    return items


def _contact_sheets(items: list[CropItem], images: dict[int, Path], out: Path,
                    kind: str, scale: int) -> list[str]:
    from PIL import Image, ImageDraw

    cells = []
    opened: dict[int, Image.Image] = {}
    for item in items:
        if item.page not in opened:
            opened[item.page] = Image.open(images[item.page]).convert("L")
        x, y, w, h = item.box
        crop = opened[item.page].crop((max(0, x - 25), max(0, y - 30), x + w + 25, y + h + 25))
        crop = crop.resize((crop.width * scale, crop.height * scale), Image.LANCZOS)
        cell = Image.new("L", (crop.width + 70, crop.height), 255)
        cell.paste(crop, (70, 0))
        ImageDraw.Draw(cell).text((4, 4), f"{item.id}\np{item.page}", fill=0)
        cells.append((item, cell))
    width, height = 1500, 1500
    sheets, rows, row, row_width = [], [], [], 0
    for entry in cells:
        if row and row_width + entry[1].width > width:
            rows.append(row)
            row, row_width = [], 0
        row.append(entry)
        row_width += entry[1].width + 12
    if row:
        rows.append(row)
    page, used = [], 0

    def flush(page):
        total = sum(max(c.height for _, c in r) + 12 for r in page)
        sheet = Image.new("L", (width, total), 255)
        y = 0
        for r in page:
            x = 0
            for _, c in r:
                sheet.paste(c.crop((0, 0, min(c.width, width - x), c.height)), (x, y))
                x += c.width + 12
            y += max(c.height for _, c in r) + 12
        name = f"sheet-{kind}-{len(sheets) + 1}.png"
        sheet.save(out / name)
        sheets.append((name, [i.id for r in page for i, _ in r]))

    for r in rows:
        h = max(c.height for _, c in r) + 12
        if page and used + h > height:
            flush(page)
            page, used = [], 0
        page.append(r)
        used += h
    if page:
        flush(page)
    return sheets


def build_crops(workflow: BookWorkflow, run_id: str, *, scale: int = 3,
                include_unaligned: bool = True, tesseract: Path | None = None,
                lang: str | None = None) -> dict:
    """Align every completed reconciliation with Tesseract and write crop sheets."""
    from .book_graph import ApprovedStructurePlan, _approved_artifact
    from .book_ocr import validate_ocr_job
    from .book_workflow import ApprovalGate
    from .config import Settings

    run = workflow.load_run(run_id)
    if not run.ocr_job_id:
        raise WorkflowError("run has no OCR job attached")
    plan = ApprovedStructurePlan.model_validate_json(
        _approved_artifact(workflow, run_id, ApprovalGate.structure).read_bytes())
    checked = validate_ocr_job(run, run.ocr_job_id, workflow.ocr_jobs_root)
    images = {int(p.stem.split("-")[1]): p for p in checked.pages}
    settings = Settings()
    binary = Path(tesseract or settings.tesseract_bin).expanduser()
    lang = lang or settings.tesseract_lang
    out = workflow.run_dir(run_id) / "crops"
    (out / "tsv").mkdir(parents=True, exist_ok=True)
    for old in out.glob("sheet-*.png"):
        old.unlink()

    def page_words(page: int) -> list[OcrWord]:
        cached = out / "tsv" / f"pg-{page:03d}.tsv"
        if not cached.is_file():
            done = subprocess.run([str(binary), str(images[page]), "stdout", "-l", lang, "tsv"],
                                  capture_output=True, text=True)
            if done.returncode != 0:
                raise WorkflowError(f"tesseract failed on page {page}: {done.stderr.strip()[:200]}")
            cached.write_text(done.stdout, encoding="utf-8")
        return parse_tsv(page, cached.read_text(encoding="utf-8"))

    items: list[CropItem] = []
    missing = []
    for section in plan.sections:
        if not section.include:
            continue
        node = run.nodes.get(f"reconcile_{section.id}")
        if node is None or not node.artifact_path:
            missing.append(section.id)
            continue
        result = json.loads((workflow.run_dir(run_id) / node.artifact_path).read_text(encoding="utf-8"))
        words = [w for page in range(section.start_page, section.end_page + 1) for w in page_words(page)]
        items.extend(align_section(section.id, result["text"], words, include_unaligned))
    for number, item in enumerate(items, 1):
        item.id = number
    (out / "diffs.json").write_text(
        json.dumps([asdict(i) for i in items], ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    index = ["# Crop check", "",
             "Each item: id · section · page · reconciled text ⇢ Tesseract. Decide from the ink only;",
             "record changes as `fixes` (section, offset, from, to) in the materialize decisions file.", ""]
    sheets = {}
    for kind in KINDS:
        chosen = [i for i in items if i.kind == kind]
        if not chosen:
            continue
        for name, ids in _contact_sheets(chosen, images, out, kind, scale):
            sheets[name] = ids
            index.append(f"## {name}")
            for item in (i for i in chosen if i.id in ids):
                index.append(f"- {item.id} · {item.section} · p{item.page} · offset {item.offset} · "
                             f"`{item.text}` ⇢ `{item.tesseract}`")
            index.append("")
    if missing:
        index.append("Not yet reconciled (no crops): " + ", ".join(missing))
    (out / "index.md").write_text("\n".join(index) + "\n", encoding="utf-8")
    counts = {kind: sum(1 for i in items if i.kind == kind) for kind in KINDS}
    return {"run_id": run_id, "directory": str(out), "items": len(items), "by_kind": counts,
            "sheets": sheets, "not_reconciled": missing}


__all__ = ["align_section", "build_crops", "classify", "parse_tsv", "skeleton"]
