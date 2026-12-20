"""Write a run's staged source tree from its reconciled sections and one decisions file.

This replaces hand-written per-book staging scripts.  Every change made to a
reconciled text is declared in the decisions file, checked, and reported:

1. ``fixes`` — single-word corrections from the crop check, by crop item id
   (``{"crop": 58, "to": "तपाईंलाई"}``) or by section and offset
   (``{"section": "mapai", "offset": 812, "from": "तपाइ", "to": "तपाईं"}``).
   The word at the offset must contain ``from``.  Applied first, because the
   offsets refer to the reconciled text.
2. verifier repairs — every ``repaired`` issue of every completed verifier
   task, applied as ``original_text`` → ``replacement_text`` in its section.
   A repair without those fields must be listed in ``handled_repairs`` and
   written as a replacement instead.
3. ``replacements`` — exact ``from`` → ``to`` edits, each occurring once; then
   ``char_map`` — per-section character normalisation, counted in the report.
4. ASCII quotes become curly quotes (``curly_quotes``, default true); a first
   block equal to the title is dropped.

Then one work folder per planned work: ``text.txt`` (its sections in plan
order; sections after the first get their printed title as a heading,
unless ``section_headings`` gives another, or "" when the section's own text
already prints its heading further in, e.g. after an interlude; the first
section gets a heading only when ``section_headings`` names it),
``metadata.json`` and the work's page range of the source PDF, plus the
retained book scan.  ``book stage`` then manifests the tree for Gate 2.

Decisions file (JSON)::

    {
      "contract_version": "book-materialize/v1",
      "run_id": "...",
      "date": "2026-12-18",
      "collection": "जय भुँडी",
      "publisher": "कौवा प्रकाशन",
      "source_name": "जय भुँडी, … {pages} — कौवा प्रकाशन; scan provenance",
      "folio_offset": 60,
      "genre": {"nibandha": ["nibandha", "essay"]},
      "checked_in": "how the gaps were examined (for text.gaps)",
      "titles": {"mapai": "मपाईं"},
      "notes": {"mapai": "One more sentence for the description."},
      "gaps": {"pashu": [{"id": "gap-1", "marker": "[…]", "context": "…",
                           "page": 46, "folio": "१०६", "cause": "ink-loss",
                           "extent": "…", "conjecture": null}]},
      "fixes": [...], "replacements": [...], "handled_repairs": []
    }

``{pages}`` in ``source_name`` becomes `` (पृ. ६५–६९)`` from ``folio_offset``
(printed folio = PDF page + offset), or is removed when there is no offset;
``pages_label`` gives a work its own text instead (e.g. `` (preface)``).
Author block and rights basis come from the author's existing works unless
``author`` / ``rights_basis`` are given.
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

from .book_workflow import BookWorkflow, WorkflowError, sha256_file

CONTRACT = "book-materialize/v1"
_DIGITS = str.maketrans("0123456789", "०१२३४५६७८९")
_KNOWN = {
    "contract_version", "run_id", "date", "collection", "publisher", "source_name",
    "folio_offset", "genre", "checked_in", "titles", "notes", "gaps", "fixes",
    "replacements", "handled_repairs", "curly_quotes", "author", "rights_basis",
    "title_roman", "pages_label", "char_map", "section_headings",
}


def curly(text: str) -> str:
    out = []
    for i, ch in enumerate(text):
        if ch in "'\"":
            opening = (text[i - 1] if i else "\n") in " \n(–—[‘“"
            out.append(("‘" if opening else "’") if ch == "'" else ("“" if opening else "”"))
        else:
            out.append(ch)
    return "".join(out)


RETAINED_RECORD = "retained-scan.json"


def _page_count(pdf: Path) -> int:
    out = subprocess.run(["pdfinfo", str(pdf)], check=True, capture_output=True, text=True).stdout
    match = re.search(r"^Pages:\s+(\d+)", out, re.M)
    if not match:
        raise WorkflowError(f"cannot read page count of {pdf.name}")
    return int(match.group(1))


def _extract_pages(source_pdf: Path, target: Path, pages: list[int]) -> None:
    """Write the listed PDF pages (sorted, distinct) of ``source_pdf`` to ``target``."""
    ranges, start = [], pages[0]
    for prev, page in zip(pages, pages[1:] + [None]):
        if page != prev + 1:
            ranges.append(f"{start}-{prev}" if start != prev else str(start))
            start = page
    subprocess.run(["gs", "-q", "-dNOPAUSE", "-dBATCH", "-sDEVICE=pdfwrite",
                    f"-sPageList={','.join(ranges)}", f"-sOutputFile={target}", str(source_pdf)],
                   check=True, stderr=subprocess.DEVNULL)


def write_retained_scan(source_pdf: Path, target: Path, pages: list[int], run_dir: Path,
                        source_sha256: str) -> None:
    """Write the retained book scan: only the listed (public-domain) pages.

    When every page is kept the original file is copied byte for byte.  Otherwise
    the kept pages are extracted and ``retained-scan.json`` in the run records the
    pages and the resulting checksum, which promotion checks in place of the
    original's checksum.
    """
    total = _page_count(source_pdf)
    if not pages or pages[-1] > total:
        raise WorkflowError(f"retained pages must lie within 1..{total}")
    record = run_dir / RETAINED_RECORD
    if pages == list(range(1, total + 1)):
        shutil.copy2(source_pdf, target)
        record.unlink(missing_ok=True)
        return
    _extract_pages(source_pdf, target, pages)
    if _page_count(target) != len(pages):
        raise WorkflowError("retained scan page count does not match the plan")
    record.write_text(json.dumps({"source_sha256": source_sha256, "source_pages": total,
                                  "pages": pages, "sha256": sha256_file(target)}, indent=1) + "\n",
                      encoding="utf-8")


def _replace_once(text: str, old: str, new: str, where: str) -> str:
    count = text.count(old)
    if count != 1:
        raise WorkflowError(f"{where}: expected {old!r} once, found it {count} times")
    return text.replace(old, new)


def _author_defaults(repo_root: Path, author_id: str) -> tuple[dict | None, str | None]:
    for meta_file in sorted((repo_root / "archives" / "authors" / author_id).glob("*/metadata.json")):
        meta = json.loads(meta_file.read_text(encoding="utf-8"))
        return meta.get("author"), (meta.get("rights") or {}).get("basis")
    return None, None


def _repairs(workflow: BookWorkflow, run_id: str) -> list[dict]:
    run = workflow.load_run(run_id)
    found = []
    for node_id, node in sorted(run.nodes.items()):
        if not node_id.startswith("verify_") or not node.artifact_path:
            continue
        result = json.loads((workflow.run_dir(run_id) / node.artifact_path).read_text(encoding="utf-8"))
        found.extend(issue for issue in result.get("issues", []) if issue.get("verdict") == "repaired")
    return found


def materialize(workflow: BookWorkflow, run_id: str, decisions_path: str | Path) -> dict:
    from .book_graph import ApprovedStructurePlan, _approved_artifact
    from .book_workflow import ApprovalGate

    decisions = json.loads(Path(decisions_path).read_text(encoding="utf-8"))
    unknown = set(decisions) - _KNOWN
    if unknown:
        raise WorkflowError(f"unknown decisions keys: {sorted(unknown)}")
    if decisions.get("contract_version") != CONTRACT:
        raise WorkflowError(f"decisions contract_version must be {CONTRACT!r}")
    if decisions.get("run_id") != run_id:
        raise WorkflowError("decisions file names another run")
    for key in ("date", "source_name"):
        if not decisions.get(key):
            raise WorkflowError(f"decisions file needs {key!r}")

    run = workflow.load_run(run_id)
    run_dir = workflow.run_dir(run_id)
    plan = ApprovedStructurePlan.model_validate_json(
        _approved_artifact(workflow, run_id, ApprovalGate.structure).read_bytes())
    sections = [s for s in plan.sections if s.include]
    section_ids = {s.id for s in sections}
    work_ids = {w.id for w in plan.works}

    texts: dict[str, str] = {}
    for section in sections:
        node = run.nodes.get(f"reconcile_{section.id}")
        if node is None or not node.artifact_path:
            raise WorkflowError(f"section {section.id} has no completed reconciliation")
        texts[section.id] = json.loads((run_dir / node.artifact_path).read_text(encoding="utf-8"))["text"]

    # 1. crop fixes, by offset in the reconciled text, last offset first
    crops = {}
    crop_file = run_dir / "crops" / "diffs.json"
    if crop_file.is_file():
        crops = {item["id"]: item for item in json.loads(crop_file.read_text(encoding="utf-8"))}
    fixes = []
    for fix in decisions.get("fixes", []):
        if "crop" in fix:
            item = crops.get(fix["crop"])
            if item is None:
                raise WorkflowError(f"fix names unknown crop item {fix['crop']}")
            fix = {"section": item["section"], "offset": item["offset"],
                   "from": fix.get("from", item["text"]), "to": fix["to"], "crop": fix["crop"]}
        if fix["section"] not in section_ids:
            raise WorkflowError(f"fix names unknown section {fix['section']!r}")
        fixes.append(fix)
    for fix in sorted(fixes, key=lambda f: (f["section"], -f["offset"])):
        text = texts[fix["section"]]
        match = re.match(r"\S+", text[fix["offset"]:])
        token = match.group() if match else ""
        if fix["from"] not in token:
            raise WorkflowError(
                f"fix {fix.get('crop', fix['offset'])}: {fix['from']!r} is not at offset "
                f"{fix['offset']} of {fix['section']} (found {token!r})")
        start = fix["offset"]
        texts[fix["section"]] = text[:start] + token.replace(fix["from"], fix["to"], 1) + text[start + len(token):]

    # 2. verifier repairs
    handled = set(decisions.get("handled_repairs", []))
    applied_repairs, unhandled = [], []
    for issue in _repairs(workflow, run_id):
        if issue["issue_id"] in handled:
            continue
        if not (issue.get("section_id") and issue.get("original_text")):
            unhandled.append(issue["issue_id"])
            continue
        if issue["section_id"] not in texts:
            raise WorkflowError(f"repair {issue['issue_id']} names unknown section {issue['section_id']!r}")
        texts[issue["section_id"]] = _replace_once(
            texts[issue["section_id"]], issue["original_text"], issue["replacement_text"],
            f"repair {issue['issue_id']}")
        applied_repairs.append(issue["issue_id"])
    if unhandled:
        raise WorkflowError(
            "verifier repairs without section_id/original_text: " + ", ".join(unhandled)
            + "; write each as a replacement and list it in handled_repairs")

    # 3. exact replacements
    for rep in decisions.get("replacements", []):
        if rep["section"] not in texts:
            raise WorkflowError(f"replacement names unknown section {rep['section']!r}")
        texts[rep["section"]] = _replace_once(texts[rep["section"]], rep["from"], rep["to"],
                                              f"replacement in {rep['section']}")

    # 3b. per-section character normalisation (e.g. one dash glyph for a whole
    # play), declared as {"section": {"—": "–"}} and counted in the report.
    char_counts = {}
    for section_id, mapping in decisions.get("char_map", {}).items():
        if section_id not in texts:
            raise WorkflowError(f"char_map names unknown section {section_id!r}")
        for old_char, new_char in mapping.items():
            char_counts[f"{section_id}:{old_char}"] = texts[section_id].count(old_char)
            texts[section_id] = texts[section_id].replace(old_char, new_char)

    # 4. quotes and the title block
    titles = decisions.get("titles", {})
    straight = {}
    for section in sections:
        text = texts[section.id].replace("\r", "")
        if decisions.get("curly_quotes", True):
            straight[section.id] = len(re.findall("['\"]", text))
            text = curly(text)
        blocks = [b.strip("\n") for b in text.strip("\n").split("\n\n")]
        if blocks and blocks[0].strip() in {section.title_printed.strip(), titles.get(section.work_id, "")} - {""}:
            blocks = blocks[1:]
        texts[section.id] = "\n\n".join(blocks).strip()

    # works
    author, basis = _author_defaults(workflow.repo_root, run.author_id)
    author = decisions.get("author") or author
    basis = decisions.get("rights_basis") or basis
    if not author or not basis:
        raise WorkflowError("no existing work for this author: give author and rights_basis")
    stray = set(decisions.get("section_headings", {})) - {s.id for s in sections}
    if stray:
        raise WorkflowError(f"section_headings name unknown sections: {sorted(stray)}")
    for key in ("titles", "notes", "gaps"):
        stray = set(decisions.get(key, {})) - work_ids
        if stray:
            raise WorkflowError(f"{key} name unknown works: {sorted(stray)}")
    stage_root = run_dir / "stage"
    author_root = stage_root / "archives" / "authors" / run.author_id
    if stage_root.exists():
        shutil.rmtree(stage_root)
    author_root.mkdir(parents=True)
    source_pdf = Path(run.source_path)
    retained = stage_root / plan.retained_book_target
    retained.parent.mkdir(parents=True, exist_ok=True)
    write_retained_scan(source_pdf, retained, plan.retained_page_list(), run_dir, run.source_sha256)

    import sys
    sys.path.insert(0, str(workflow.repo_root / "pipeline"))
    from devanagari_slug import romanize

    offset = decisions.get("folio_offset")
    genre_map = decisions.get("genre", {})
    report = []
    for work in plan.works:
        members = [s for s in sections if s.work_id == work.id]
        if not members:
            continue
        if (workflow.repo_root / "archives" / "authors" / run.author_id / work.id).exists():
            raise WorkflowError(f"work {work.id} already exists in the archive")
        headings = decisions.get("section_headings", {})
        # The first section gets a heading only when section_headings names it
        # (e.g. the first काण्ड of a work in several काण्ड).
        opening = headings.get(members[0].id, "").strip()
        parts = [f"{opening}\n\n{texts[members[0].id]}" if opening else texts[members[0].id]]
        for section in members[1:]:
            heading = headings.get(section.id, section.title_printed).strip()
            parts.append(f"{heading}\n\n{texts[section.id]}" if heading else texts[section.id])
        text = "\n\n".join(parts).strip() + "\n"
        title = titles.get(work.id, work.title_printed)
        first, last = min(s.start_page for s in members), max(s.end_page for s in members)
        pages = ""
        if work.id in decisions.get("pages_label", {}):
            pages = decisions["pages_label"][work.id]
        elif offset is not None:
            span = str(first + offset).translate(_DIGITS)
            if last > first:
                span += "–" + str(last + offset).translate(_DIGITS)
            pages = f" (पृ. {span})"
        # A single-work book has no collection: its description is the notes alone.
        description = f"From the collection {decisions['collection']}." if decisions.get("collection") else ""
        if decisions.get("notes", {}).get(work.id):
            description = (description + " " + decisions["notes"][work.id]).strip()
        gaps = []
        for record in decisions.get("gaps", {}).get(work.id, []):
            if text.count(record["context"]) != 1:
                raise WorkflowError(f"gap {work.id}/{record['id']}: context must occur once in the text")
            gaps.append(dict(status="open", checked_in=decisions.get("checked_in"),
                             checked_on=decisions["date"], **record))
        if gaps:
            description += " Print damaged in the source is marked […] / [?] in the text; see text.gaps."
        roman = decisions.get("title_roman", {}).get(work.id) or re.sub(
            r"\s+", " ", romanize(re.sub(r"[‘’'\"?()·:–]", "", title))).strip().title()
        pdf_name = Path(work.source_pdf_target).name
        folder = author_root / work.id
        folder.mkdir()
        (folder / "text.txt").write_text(text, encoding="utf-8")
        # The work's PDF holds only its own sections' pages that the plan retains:
        # no excluded pages between sections, no duplicate scans.
        kept = set(plan.retained_page_list())
        work_pages = sorted({page for s in members for page in s.pages} & kept) or \
            sorted({page for s in members for page in s.pages})
        _extract_pages(source_pdf, folder / pdf_name, work_pages)
        meta = {
            "id": work.id, "title": title, "title_roman": roman, "subtitle": None,
            "author": author, "language": "ne", "script": "Devanagari",
            "genre": genre_map.get(work.genre, [work.genre]),
            "first_published": {"bs": None, "ad": None}, "edition": None,
            "publisher": decisions.get("publisher"), "description": description,
            "rights": {"status": "public-domain", "basis": basis},
            "source": {"name": decisions["source_name"].replace("{pages}", pages),
                       "url": None, "pdf": pdf_name, "html": None},
            "pages": len(work_pages),
            "text": {"extraction_method": "ocr", "ocr_status": "ocr-done",
                     "proofread": False, "quality": None},
            "formats": {"pdf": pdf_name, "txt": "text.txt", "html": "reader.html", "epub": "reader.epub"},
            "added": decisions["date"], "updated": decisions["date"],
        }
        if gaps:
            meta["text"]["gaps"] = gaps
        (folder / "metadata.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n",
                                              encoding="utf-8")
        report.append({"work": work.id, "title": title, "title_roman": roman, "pages": pages.strip(),
                       "chars": len(text), "gaps": len(gaps),
                       "straight_quotes_converted": sum(straight.get(s.id, 0) for s in members),
                       "last_block": text.strip().split("\n\n")[-1][:120]})
    return {"run_id": run_id, "stage": str(author_root), "fixes": len(fixes),
            "repairs_applied": applied_repairs, "replacements": len(decisions.get("replacements", [])),
            "char_map": char_counts,
            "works": report}


__all__ = ["materialize", "curly"]
