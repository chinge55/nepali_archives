#!/usr/bin/env python3
"""
gaps.py — damaged or missing print in a source (protocol: docs/gaps.md).

A gap is written in text.txt as one of two markers and described by one record in
metadata.json `text.gaps`:

    […]   missing text of unknown length
    [?]   exactly one character present but unidentifiable

`validate_gaps(work, metadata)` checks that markers and open records agree (used by
validate.py, so CI and book staging both enforce it). Run as a script to list every
open gap in the archive — the "wanted" list to take to another copy:

    python3 pipeline/gaps.py            # plain text
    python3 pipeline/gaps.py --json     # machine-readable
    python3 pipeline/gaps.py --all      # include filled gaps
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
AUTHORS = ROOT / "archives" / "authors"
MARKERS = ("[…]", "[?]")


def count_markers(text: str) -> dict[str, int]:
    return {marker: text.count(marker) for marker in MARKERS}


def validate_gaps(work: Path, metadata: dict) -> list[str]:
    """Return problems with this work's gap markers/records (empty list = fine)."""
    text_block = metadata.get("text") if isinstance(metadata.get("text"), dict) else {}
    records = text_block.get("gaps") or []
    tp = work / "text.txt"
    text = tp.read_text(encoding="utf-8", errors="replace") if tp.exists() else ""
    errors: list[str] = []

    if not isinstance(records, list):
        return ["text.gaps: must be an array"]
    seen: set[str] = set()
    open_by_marker = {marker: 0 for marker in MARKERS}
    for index, record in enumerate(records):
        prefix = f"text.gaps[{index}]"
        if not isinstance(record, dict):
            errors.append(f"{prefix}: must be an object")
            continue
        gap_id = record.get("id")
        if gap_id in seen:
            errors.append(f"{prefix}: duplicate id '{gap_id}'")
        seen.add(gap_id)
        if record.get("status") != "open":
            continue
        marker, context = record.get("marker"), record.get("context")
        if marker not in MARKERS or not isinstance(context, str):
            continue  # the schema reports these
        open_by_marker[marker] += 1
        if marker not in context:
            errors.append(f"{prefix} ({gap_id}): context does not contain its marker {marker}")
        occurrences = text.count(context)
        if occurrences != 1:
            errors.append(
                f"{prefix} ({gap_id}): context must occur exactly once in text.txt, "
                f"found {occurrences}"
            )

    for marker, found in count_markers(text).items():
        if found != open_by_marker[marker]:
            errors.append(
                f"text.txt has {found} '{marker}' marker(s) but text.gaps has "
                f"{open_by_marker[marker]} open record(s) for it (docs/gaps.md)"
            )
    return errors


def iter_gaps(authors: Path = AUTHORS, include_filled: bool = False):
    for meta_path in sorted(authors.glob("*/*/metadata.json")):
        try:
            metadata = json.loads(meta_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        text_block = metadata.get("text") if isinstance(metadata.get("text"), dict) else {}
        source = metadata.get("source") if isinstance(metadata.get("source"), dict) else {}
        formats = metadata.get("formats") if isinstance(metadata.get("formats"), dict) else {}
        for record in text_block.get("gaps") or []:
            if not isinstance(record, dict):
                continue
            if record.get("status") != "open" and not include_filled:
                continue
            yield {
                "work": meta_path.parent.relative_to(authors).as_posix(),
                "title": metadata.get("title"),
                "source": source.get("name"),
                "source_file": formats.get("pdf"),
                **record,
            }


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="List gaps in the archive's source texts.")
    ap.add_argument("--json", action="store_true", help="print JSON")
    ap.add_argument("--all", action="store_true", help="include filled gaps")
    ap.add_argument("--authors-root", type=Path, default=AUTHORS)
    args = ap.parse_args(argv)
    gaps = list(iter_gaps(args.authors_root.resolve(), include_filled=args.all))
    if args.json:
        json.dump(gaps, sys.stdout, ensure_ascii=False, indent=2)
        print()
        return 0
    if not gaps:
        print("no gaps recorded")
        return 0
    for gap in gaps:
        folio = f", printed p. {gap['folio']}" if gap.get("folio") else ""
        print(f"{gap['work']}  {gap['id']} [{gap['status']}]  {gap.get('title') or ''}")
        print(f"    scan page {gap['page']}{folio}  ({gap.get('source_file') or gap.get('source') or '?'})")
        print(f"    {gap['context']}")
        print(f"    {gap['cause']}: {gap['extent']}")
        if gap.get("conjecture"):
            print(f"    conjecture: {gap['conjecture']}")
    print(f"\n{len(gaps)} gap(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
