#!/usr/bin/env python3
"""
import_book.py — take a finished book into the archive: check, show, ask, commit. It never pushes.

A book is read and proofread elsewhere, with any tool. What arrives here is a folder with
`book.package.json` (form `na-book/1`, described in docs/ocr-workflow.md): the texts, the pages they
stand on, and the fingerprint of every file. That folder says what is printed. What only the archive
can say (author, rights, address, genre, description) goes into a sheet, `book.json`.

    python3 pipeline/import_book.py FOLDER --author ID    # 1. checks the folder and writes the sheet
    python3 pipeline/import_book.py FOLDER                # 2. shows exactly what would come in, with a sign
    python3 pipeline/import_book.py FOLDER --yes SIGN     # 3. after a person's yes: writes, validates, commits

The sign stands for exactly what was shown: the files, the message and the branch. If anything changes,
it changes too. Only new works come in; nothing that is there is overwritten. If step 3 was broken off,
the same command goes on; if something fails, everything it wrote is taken away again.

    python3 pipeline/import_book.py --known [--author ID]   # the works that are here, for a tool that asks

Sheet and preview lie in the ignored `.ingest-work/books/`. Needs jsonschema, as validate.py does.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import date
from difflib import SequenceMatcher
from pathlib import Path

from devanagari_slug import romanize, slugify
from sitegen.lines import WORD, fold

ROOT = Path(__file__).resolve().parent.parent
FORM = "na-book/1"
OPEN = "??"                               # in the sheet: somebody still has to say this
DIGITS = str.maketrans("0123456789", "०१२३४५६७८९")
GENRES = {"verse": ["kavita"], "drama": ["natak"]}      # prose may be an essay, a story or a novel: a person says it
LARGEST = 100_000_000                     # GitHub takes no larger file


class Refused(Exception):
    """Nothing was written."""


# --- the folder that arrives -----------------------------------------------------------------------------------------

def read_package(folder: Path) -> dict:
    """The list of the folder, after every file in it was held against its fingerprint."""
    listed = folder / "book.package.json"
    if not listed.is_file():
        raise Refused(f"{folder} has no book.package.json")
    package = json.loads(listed.read_text(encoding="utf-8"))
    if package.get("form") != FORM:
        raise Refused(f"this folder has the form {package.get('form')!r}; only {FORM!r} is known here")
    needed = {"book.pages.pdf"}
    for work in package["works"]:
        if not re.fullmatch(r"[A-Za-z0-9_-]+", work["name"]):
            raise Refused(f"not a name: {work['name']!r}")
        needed |= {f"{work['name']}.{kind}" for kind in ("txt", "json", "pdf")}
    if not package["works"]:
        raise Refused("there is no text in it")
    if missing := needed - package["files"].keys():
        raise Refused(f"not in the list of files: {', '.join(sorted(missing))}")
    for name in sorted(needed):
        file = folder / name
        if file.is_symlink() or not file.is_file():
            raise Refused(f"missing, or not a file: {name}")
        if _seal(file.read_bytes()) != package["files"][name]:
            raise Refused(f"{name} was changed after the book was finished; take the folder anew from the tool it came from")
        if name.endswith(".pdf") and not file.read_bytes().startswith(b"%PDF-"):
            raise Refused(f"not a PDF: {name}")
    for work in package["works"]:
        work["about"] = json.loads((folder / f"{work['name']}.json").read_text(encoding="utf-8"))
        work["text"] = (folder / f"{work['name']}.txt").read_text(encoding="utf-8")
    return package


def _seal(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


# --- what is here already ---------------------------------------------------------------------------------------------

def known(author: str | None = None) -> list[dict]:
    """Title and first line of the works in the archive."""
    out = []
    for file in sorted((ROOT / "archives" / "authors").glob(f"{author or '*'}/*/metadata.json")):
        meta = json.loads(file.read_text(encoding="utf-8"))
        text = file.with_name("text.txt")
        lines = text.read_text(encoding="utf-8").strip().split("\n", 1) if text.exists() else [""]
        out.append({"title": meta["title"], "begins": lines[0], "id": f"{file.parent.parent.name}/{file.parent.name}"})
    return out


def _folded(words: str) -> str:
    return " ".join(fold(w) for w in WORD.findall(words))


def _like(package: dict, sheet: dict) -> list[str]:
    """Works that are perhaps here already: the same title by this author, or almost the same first line by anybody."""
    there, out = [(k, _folded(k["title"]), _folded(k["begins"])) for k in known()], []
    for work in package["works"]:
        title, begins = _folded(sheet["works"][work["name"]]["title"]), _folded(work["text"].strip().split("\n", 1)[0])
        match = SequenceMatcher(None, autojunk=False)
        match.set_seq2(begins)
        for other, other_title, other_begins in there:
            match.set_seq1(other_begins)
            same_line = len(begins) > 12 and match.real_quick_ratio() > .85 and match.quick_ratio() > .85 and match.ratio() > .85
            if same_line or (title and title == other_title and other["id"].startswith(sheet["author"]["id"] + "/")):
                out.append(f"{work['name']}: perhaps here already as {other['id']} ({other['title']})")
    return out


# --- the sheet --------------------------------------------------------------------------------------------------------

def _author(author: str) -> tuple[dict, str]:
    """Name and basis of the rights as they stand in the author's other works; for the first one only the name."""
    for file in sorted((ROOT / "archives" / "authors" / author).glob("*/metadata.json")):
        meta = json.loads(file.read_text(encoding="utf-8"))
        return meta["author"], meta["rights"].get("basis") or OPEN
    from sitegen.config import AUTHORS
    if author not in AUTHORS:
        raise Refused(f"no author {author!r} here; see skills/add-author first")
    name, roman, _ = AUTHORS[author]
    return {"id": author, "name": name, "name_roman": roman}, OPEN


def new_sheet(package: dict, author: str) -> dict:
    """What can be known beforehand; everything else is “??”."""
    block, basis = _author(author)
    works, several = {}, len(package["works"]) > 1
    for work in package["works"]:
        title, about = work["title"] or OPEN, work["about"]
        spoken = re.sub(r"[-–—]", " ", work["title"] or "")
        one = {"skip": "", "id": slugify(spoken) if spoken else work["name"].replace("-", "_").lower(), "title": title,
               "title_roman": romanize(spoken).title() or OPEN, "genre": GENRES.get(work["kind"]),      # null: as the book
               "first_published": {"bs": None, "ad": None}, "note": "" if several else OPEN, "pages": _printed(work), "scan": True}
        if unclear := {f"gap-{n}": {k: OPEN for k in ("page", "cause", "extent") if not gap.get(k)}
                       for n, gap in enumerate(about["gaps"], 1) if not all(gap.get(k) for k in ("page", "cause", "extent"))}:
            one["gaps"] = unclear
        works[work["name"]] = one
    book = (package.get("book") or {}).get("title") or (works[package["works"][0]["name"]]["title"] if not several else OPEN)
    count = f" ({len(works)} works)" if several else ""
    sheet = {"author": block, "rights_basis": basis, "collection": book if several else None, "publisher": OPEN,
             "source": f"{book}, {block['name']}{{pages}}; {OPEN}", "scan": f"{_short(package)}.pdf", "added": date.today().isoformat(),
             "message": f"Add {block['name_roman']}'s {romanize(book).title() or OPEN}{count}", "works": works}
    if not all(w["genre"] for w in works.values()):
        sheet["genre"] = OPEN
    if any(w["about"]["gaps"] for w in package["works"]):
        sheet["gaps_checked_in"] = OPEN
    return sheet


def _short(package: dict) -> str:
    """The name of the scan as an address: dhrub-charit.pdf becomes dhrub_charit."""
    return slugify(re.sub(r"[\s._–—-]+", " ", Path(package["source"]["file"]).stem))


def _printed(work: dict) -> str:
    """The printed numbers of its pages, as they stand in the name of the source."""
    numbers = [work["about"].get("printed", {}).get(str(p)) for p in (work["pages"][0], work["pages"][-1])]
    if not all(numbers):
        return ""
    return f" (पृ. {'–'.join(dict.fromkeys(str(n).translate(DIGITS) for n in numbers))})"


def _unsaid(value, where="") -> list[str]:
    if isinstance(value, str) and OPEN in value:
        return [where]
    inside = value.items() if isinstance(value, dict) else enumerate(value) if isinstance(value, list) else ()
    return [found for key, one in inside if not (isinstance(one, dict) and isinstance(one.get("skip"), str) and one["skip"])
            for found in _unsaid(one, f"{where} → {key}" if where else str(key))]


# --- what would come in -----------------------------------------------------------------------------------------------

def _genre(told: dict, sheet: dict) -> list[str]:
    said = told["genre"] or sheet.get("genre") or []
    return [said] if isinstance(said, str) else said


def metadata(work: dict, told: dict, sheet: dict) -> dict:
    """The record of one work. What is printed comes from the folder, the rest from the sheet."""
    gaps = []
    for n, gap in enumerate(work["about"]["gaps"], 1):
        page = gap["page"]
        gap = {"id": f"gap-{n}", "status": "open", **{k: gap[k] for k in ("marker", "context")},
               # the page in the PDF that is kept with the work (docs/gaps.md)
               "page": work["pages"].index(page) + 1 if told["scan"] and page in work["pages"] else page,
               "folio": work["about"].get("printed", {}).get(str(page)), "cause": gap["cause"], "extent": gap["extent"],
               "conjecture": gap["conjecture"], "checked_in": sheet["gaps_checked_in"], "checked_on": sheet["added"],
               **told.get("gaps", {}).get(f"gap-{n}", {})}
        gaps.append(gap)
    sentences = [f"From the collection {sheet['collection']}." if sheet["collection"] else "", told["note"],
                 "Print damaged in the source is marked […] / [?] in the text; see text.gaps." if gaps else ""]
    pdf = f"{told['id']}.pdf" if told["scan"] else None
    return {"id": told["id"], "title": told["title"], "title_roman": told["title_roman"], "subtitle": None, "author": sheet["author"],
            "language": "ne", "script": "Devanagari", "genre": _genre(told, sheet), "first_published": told["first_published"], "edition": None,
            "publisher": sheet["publisher"], "description": " ".join(s for s in sentences if s) or None,
            "rights": {"status": "public-domain", "basis": sheet["rights_basis"]},
            "source": {"name": sheet["source"].replace("{pages}", told["pages"]), "url": None, "pdf": pdf, "html": None},
            "pages": len(work["pages"]),
            "text": {"extraction_method": "ocr", "ocr_status": "ocr-done", "proofread": False, "quality": None, **({"gaps": gaps} if gaps else {})},
            "formats": {"pdf": pdf, "txt": "text.txt", "html": "reader.html", "epub": "reader.epub"},
            "added": sheet["added"], "updated": sheet["added"]}


def build(package: dict, sheet: dict, folder: Path, stage: Path) -> list[Path]:
    """Write the preview: the new files as they would stand in the archive. Returns their paths there."""
    names = {w["name"] for w in package["works"]}
    if sheet["works"].keys() != names:
        raise Refused(f"the sheet and the folder name different texts: {', '.join(sorted(sheet['works'].keys() ^ names))}")
    if "." in (sheet["collection"] or ""):
        raise Refused("the name of a collection has no dot: build_index.py reads it up to there")
    shutil.rmtree(stage, ignore_errors=True)
    author = Path("archives/authors") / sheet["author"]["id"]
    chosen, paths = [(w, sheet["works"][w["name"]]) for w in package["works"] if not sheet["works"][w["name"]]["skip"]], []

    def put(path: Path, data: bytes):
        if len(data) > LARGEST:
            raise Refused(f"{path} has {len(data) / 1e6:.0f} MB; GitHub takes no file above {LARGEST / 1e6:.0f} MB")
        (stage / path).parent.mkdir(parents=True, exist_ok=True)
        (stage / path).write_bytes(data)
        paths.append(path)

    if not chosen:
        raise Refused("every text is left out")
    for work, told in chosen:
        place = author / told["id"]
        if not re.fullmatch(r"[a-z0-9][a-z0-9_-]*", told["id"]) or place / "text.txt" in paths:
            raise Refused(f"{work['name']}: the address must be new, in small Latin letters, digits and _: {told['id']!r}")
        put(place / "text.txt", (folder / f"{work['name']}.txt").read_bytes())
        put(place / "metadata.json", (json.dumps(metadata(work, told, sheet), ensure_ascii=False, indent=2) + "\n").encode())
        if told["scan"]:
            put(place / f"{told['id']}.pdf", (folder / f"{work['name']}.pdf").read_bytes())
    # The file of the whole book holds the pages of every text in it, so one page that must stay out keeps it out.
    if sheet["scan"] and all(told["scan"] for told in sheet["works"].values()):
        if not re.fullmatch(r"[A-Za-z0-9_-]+\.pdf", sheet["scan"]):
            raise Refused(f"not a name for the scan: {sheet['scan']!r}")
        put(author / "_source_books" / sheet["scan"], (folder / "book.pages.pdf").read_bytes())
    return sorted(paths)


def faults(stage: Path, paths: list[Path], message: str) -> list[str]:
    """Everything the archive's own checks say about the preview."""
    from check_public_tree import MACHINE_PATH, SECRET_VALUE
    from validate import validate_authors
    out = [e.split("archives/authors/", 1)[-1] for e in validate_authors(stage / "archives" / "authors")[2]]
    written = [("the message", message)] + [(p, (stage / p).read_text(encoding="utf-8")) for p in paths if p.suffix != ".pdf"]
    return out + [f"{where}: a path of a computer, or a key, would become public" for where, text in written
                  if MACHINE_PATH.search(text) or SECRET_VALUE.search(text)]


def sign(stage: Path, paths: list[Path], message: str, branch: str) -> str:
    """Stands for exactly these files, this message and this branch."""
    return _seal(json.dumps([[p.as_posix(), _seal((stage / p).read_bytes())] for p in paths] + [message, branch]).encode())[:8]


def _many(count: int, what: str) -> str:
    return f"{count} {what}{'' if count == 1 else 's'}"


def show(package: dict, sheet: dict, stage: Path, paths: list[Path], branch: str) -> str:
    """What a person has to know before saying yes."""
    out = [f"{_many(len([t for t in sheet['works'].values() if not t['skip']]), 'work')} by {sheet['author']['name']}, {_many(len(paths), 'new file')}, "
           f"{sum((stage / p).stat().st_size for p in paths) / 1e6:.1f} MB, for the branch {branch}", ""]
    for work in package["works"]:
        told, about = sheet["works"][work["name"]], work["about"]
        if told["skip"]:
            out.append(f"  left out: {work['name']} ({told['skip']})")
            continue
        out.append(f"  {told['id']}: {told['title']} ({told['title_roman']}), {', '.join(_genre(told, sheet))}, {_many(len(work['pages']), 'page')}, {_many(len(work['text'].split()), 'word')}"
                   + ("" if told["scan"] else ", without its scan"))
        out += [f"      still in doubt, page {d['page']}: {d['before']} [{d['chosen'] or '(nothing)'}] {d['after']}" for d in about.get("decisions", ()) if d.get("open")]
        out += [f"      a reader was unsure, page {u['page']}: {u['word']}" for u in about.get("unsure", ())]
        out += [f"      damaged, page {g['page']}: {g['context']}" for g in about["gaps"]]
        out += [f"      page {s['page']} also shows «{s['title'] or 'a text without a title'}», by {s['by']}: may this page be public?" for s in about.get("shared", ()) if told["scan"]]
    if sheet["scan"] and not any(p.parent.name == "_source_books" for p in paths):
        out.append("  the pages of the whole book stay out, because one of its texts is without its scan")
    out += [f"  {line}" for line in _like(package, sheet)]
    return "\n".join(out + [""] + [f"  {p}" for p in paths] + ["", f"  message: {sheet['message']}"])


# --- into the archive -------------------------------------------------------------------------------------------------

def _git(*args: str, check=True) -> str:
    done = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True)
    if check and done.returncode:
        raise Refused(f"git {args[0]}: {done.stderr.strip() or done.stdout.strip()}")
    return done.stdout.strip()


def _branch() -> str:
    branch = _git("branch", "--show-current")
    if branch in ("", "main", "master"):
        raise Refused(f"a book never goes straight to {branch or 'a detached commit'}; make a branch for it first")
    return branch


def _free(stage: Path, paths: list[Path]) -> list[Path]:
    """Nothing that is there is overwritten. A file that is there already, to the last byte, is ours from a run that was broken
    off. Returns the paths that are not in the archive's history yet."""
    for path in paths:
        target = ROOT / path
        if any(p.is_symlink() for p in (target, *target.parents) if p != ROOT and p.is_relative_to(ROOT)):
            raise Refused(f"{path} leads somewhere else")
        if target.exists() and target.read_bytes() != (stage / path).read_bytes():
            raise Refused(f"{path} is there already; give this text another address in the sheet, or say in “skip” why it stays out")
        if path.name == "metadata.json" and target.parent.exists() and not target.exists() and any(
                f.name not in {p.name for p in paths if p.parent == path.parent} and f.name[0] != "." for f in target.parent.iterdir()):
            raise Refused(f"{path.parent} is there already, with other files")
    there = set(_git("ls-files", "--", *(p.as_posix() for p in paths)).splitlines())
    if not (new := [p for p in paths if p.as_posix() not in there]):
        raise Refused("these files are in the archive already")
    return new


def take_in(stage: Path, paths: list[Path], message: str) -> str:
    """Copy, validate the whole archive, commit exactly these files. All or nothing. Returns the commit."""
    made, names = [ROOT / p for p in _free(stage, paths)], [p.as_posix() for p in paths]
    try:
        for path in paths:
            target = ROOT / path
            target.parent.mkdir(parents=True, exist_ok=True)
            part = target.with_name(f".{target.name}.part")
            shutil.copyfile(stage / path, part)
            os.replace(part, target)
        checked = subprocess.run([sys.executable, str(ROOT / "pipeline" / "validate.py")], cwd=ROOT, capture_output=True, text=True)
        if checked.returncode:
            raise Refused(f"the archive does not validate with it:\n{checked.stdout}{checked.stderr}")
        _git("add", "--", *names)
        _git("commit", "--only", "-m", message, "--", *names)
    except BaseException:
        _git("reset", "-q", "--", *names, check=False)
        for target in made:
            target.unlink(missing_ok=True)
            target.with_name(f".{target.name}.part").unlink(missing_ok=True)
            for folder in (target.parent, target.parent.parent):
                if folder.is_dir() and not any(folder.iterdir()):
                    folder.rmdir()
        raise
    return _git("rev-parse", "--short", "HEAD")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Take a finished book into the archive: check, show, ask, commit. It never pushes.")
    ap.add_argument("folder", type=Path, nargs="?", help="the folder with book.package.json")
    ap.add_argument("--author", help="the author's id; needed once, for the sheet")
    ap.add_argument("--yes", metavar="SIGN", help="a person has seen exactly this and said yes")
    ap.add_argument("--known", action="store_true", help="list the works that are here, as JSON")
    args = ap.parse_args(argv)
    if args.known:
        print(json.dumps(known(args.author), ensure_ascii=False, indent=1))
        return 0
    if not args.folder:
        ap.error("which folder?")
    try:
        package, branch = read_package(args.folder), _branch()
        place = ROOT / ".ingest-work" / "books" / f"{_short(package)}-{package['source']['sha256'][:8]}"
        file, again = place / "book.json", f"python3 pipeline/import_book.py {args.folder}"
        if not file.exists():
            if not args.author:
                raise Refused("whose book is it? --author ID")
            sheet = new_sheet(package, args.author)
            place.mkdir(parents=True, exist_ok=True)
            file.write_text(json.dumps(sheet, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"the sheet of this book: {file}\n")
        sheet = json.loads(file.read_text(encoding="utf-8"))
        if unsaid := _unsaid(sheet):
            print(f"still to say in {file}, where “??” stands:", *(f"  {u}" for u in unsaid), f"then: {again}", sep="\n")
            return 1
        stage = place / "stage"
        paths = build(package, sheet, args.folder, stage)
        if wrong := faults(stage, paths, sheet["message"]):
            raise Refused("\n  ".join(["not right yet:", *wrong]))
        _free(stage, paths)
        mark = sign(stage, paths, sheet["message"], branch)
        if args.yes is None:
            print(show(package, sheet, stage, paths, branch), f"\neverything as it would stand there: {stage}", f"yes, by a person who has looked at it: {again} --yes {mark}", sep="\n")
            return 0
        if args.yes != mark:
            raise Refused(f"something has changed since {args.yes} was shown; look at it again: {again}")
        print(f"{len(paths)} files are in the archive, commit {take_in(stage, paths, sheet['message'])} on {branch}. Nothing was pushed.")
        return 0
    except (Refused, OSError, ValueError, KeyError) as error:
        print(f"import_book: {error if not isinstance(error, KeyError) else f'missing: {error}'}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
