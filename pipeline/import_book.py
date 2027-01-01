#!/usr/bin/env python3
"""
import_book.py — take a finished book into the archive: check, show, ask, commit. It never pushes.

A book is read and proofread elsewhere, with any tool. What arrives here is a folder with
`book.package.json` (form `na-book/1`, described in docs/ocr-workflow.md): the texts, the pages they
stand on, and the fingerprint of every file. That folder says what is printed. What only the archive
can say (author, rights, who may read it, address, genre, description) goes into a sheet, `book.json`.

    python3 pipeline/import_book.py FOLDER --author ID    # 1. checks the folder and writes the sheet
    python3 pipeline/import_book.py FOLDER                # 2. shows exactly what would come in, with a sign
    python3 pipeline/import_book.py FOLDER --yes SIGN     # 3. after a person's yes: writes, validates, commits

The sign stands for exactly what was shown: the files, the message and the branch. If anything changes,
it changes too. Only new works come in; nothing that is there is overwritten, and a file that somebody
else put there is never touched. If something fails, everything this command wrote is taken away again; if it
was broken off, the next call does that first.

No PDF comes in that shows a page of a text that stays out, and none of a text we ask the reader's age for.

    python3 pipeline/import_book.py --known [--author ID]   # the works that are here, for a tool that asks

Sheet and preview lie in the ignored `.ingest-work/books/`. Needs jsonschema, as validate.py does.
"""
from __future__ import annotations

import argparse
import contextlib
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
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
# Rights that come from the author's death hold for all of the author's works. Any other basis holds for the work it was written for.
DIED = re.compile(r"Author died (\d{4})\b")
# What the sheet says, and nothing else: a word that is not known here would be passed over in silence.
NONE = type(None)
SHEET = {"author": dict, "rights": dict, "adults_only": bool, "collection": (str, NONE), "publisher": (str, NONE), "source": str,
         "scan": (str, NONE), "pages_allowed": dict, "added": str, "message": str, "works": dict}
SHEET_MAY = {"genre": (str, list), "gaps_checked_in": str}
TEXT = {"skip": str, "id": str, "title": str, "title_roman": str, "genre": (str, list, NONE), "first_published": (dict, NONE), "note": str,
        "pages": str, "scan": bool, "adults_only": (bool, NONE), "adults_chapters": list, "notice": str}
TEXT_MAY = {"gaps": dict}
MEANS = {"adults_only": "true or false: only for readers of 18 and over? One text can say it for itself",
         "rights → status": "public-domain or permission-granted", "rights → basis": "why, for exactly these works"}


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
        pages = work["pages"]
        if not (isinstance(pages, list) and pages and all(type(p) is int and p > 0 for p in pages)):
            raise Refused(f"{work['name']}: the pages must be numbers, from 1: {pages!r}")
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

def _author(author: str) -> tuple[dict, dict]:
    """The author as in the other works, and the rights if they come from the author's death, more than 50 years ago. Everything
    else (a contribution, an unknown author) was said of those works only, and has to be said anew."""
    works = [json.loads(f.read_text(encoding="utf-8")) for f in sorted((ROOT / "archives" / "authors" / author).glob("*/metadata.json"))]
    open_rights = {"status": OPEN, "basis": OPEN}
    if not works:
        from sitegen.config import AUTHORS
        if author not in AUTHORS:
            raise Refused(f"no author {author!r} here; see skills/add-author first")
        name, roman, _ = AUTHORS[author]
        return {"id": author, "name": name, "name_roman": roman}, open_rights
    bases = [m["rights"].get("basis") or "" for m in works]
    years = {int(died[1]) if (died := DIED.match(basis)) else None for basis in bases}
    if len(years) == 1 and None not in years and years.pop() + 50 < date.today().year and {m["rights"]["status"] for m in works} == {"public-domain"}:
        return works[0]["author"], {"status": "public-domain", "basis": max(sorted(set(bases)), key=bases.count)}
    return works[0]["author"], open_rights


def new_sheet(package: dict, author: str) -> dict:
    """What can be known beforehand; everything else is “??”."""
    block, rights = _author(author)
    works, several = {}, len(package["works"]) > 1
    for work in package["works"]:
        title, about = work["title"] or OPEN, work["about"]
        spoken = re.sub(r"[-–—]", " ", work["title"] or "")
        one = {"skip": "", "id": slugify(spoken) if spoken else work["name"].replace("-", "_").lower(), "title": title,
               "title_roman": romanize(spoken).title() or OPEN, "genre": GENRES.get(work["kind"]),      # null: as the book
               "first_published": {"bs": None, "ad": None}, "note": "" if several else OPEN, "pages": _printed(work), "scan": True,
               "adults_only": None, "adults_chapters": [], "notice": ""}                                        # null: as the book
        if unclear := {f"gap-{n}": {k: OPEN for k in ("page", "cause", "extent") if not gap.get(k)}
                       for n, gap in enumerate(about["gaps"], 1) if not all(gap.get(k) for k in ("page", "cause", "extent"))}:
            one["gaps"] = unclear
        works[work["name"]] = one
    book = (package.get("book") or {}).get("title") or (works[package["works"][0]["name"]]["title"] if not several else OPEN)
    count = f" ({len(works)} works)" if several else ""
    sheet = {"author": block, "rights": rights, "adults_only": OPEN, "collection": book if several else None, "publisher": OPEN,
             "source": f"{book}, {block['name']}{{pages}}; {OPEN}", "scan": f"{_short(package)}.pdf", "pages_allowed": {},
             "added": date.today().isoformat(), "message": f"Add {block['name_roman']}'s {romanize(book).title() or OPEN}{count}", "works": works}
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


def _misfit(said: dict, must: dict, may: dict, where: str) -> list[str]:
    known_here = must | may
    return [f"{where}{key}: not known here" for key in said if key not in known_here] + [f"{where}{key}: is missing" for key in must if key not in said] + [
        f"{where}{key}: cannot be {value!r}" for key, value in said.items() if key in known_here and not isinstance(value, known_here[key])]


def check_sheet(sheet: dict, package: dict) -> None:
    """Every word in it is one we know and has the right form, so that nothing a person said is passed over."""
    names = {w["name"] for w in package["works"]}
    wrong = _misfit(sheet, SHEET, SHEET_MAY, "")
    if not wrong and sheet["works"].keys() != names:
        wrong = [f"the sheet and the folder name different texts: {', '.join(sorted(sheet['works'].keys() ^ names))}"]
    if not wrong:
        wrong = [w for name, told in sheet["works"].items() for w in (
            _misfit(told, TEXT, TEXT_MAY, f"{name} → ") if isinstance(told, dict) else [f"{name}: cannot be {told!r}"])]
        wrong += _misfit(sheet["rights"], {"status": str, "basis": str}, {}, "rights → ")
        wrong += [f"pages_allowed → {page}: a page number, and why it may be public" for page, why in sheet["pages_allowed"].items()
                  if not (page.isdecimal() and isinstance(why, str) and why.strip())]
    if wrong:
        raise Refused("\n  ".join(["not right in the sheet:", *wrong]))


# --- what would come in -----------------------------------------------------------------------------------------------

def _adults_only(told: dict, sheet: dict) -> bool:
    return sheet["adults_only"] if told["adults_only"] is None else told["adults_only"]


def _asks_age(told: dict, sheet: dict) -> bool:
    return bool(_adults_only(told, sheet) or told["adults_chapters"])


def _with_scan(told: dict, sheet: dict) -> bool:
    """A file never asks an age, so a text that asks has none."""
    return told["scan"] and not _asks_age(told, sheet)


def closed_pages(package: dict, sheet: dict) -> dict[int, list[str]]:
    """The pages that no PDF here may show, and the texts on them that stay out: left out, without a scan, or asking an age.
    A person can allow a page by saying why, but never one of a text that asks an age."""
    closed: dict[int, list[str]] = {}
    for work in package["works"]:
        told = sheet["works"][work["name"]]
        if told["skip"] or not _with_scan(told, sheet):
            for page in work["pages"]:
                if _asks_age(told, sheet) or str(page) not in sheet["pages_allowed"]:
                    closed.setdefault(page, []).append(work["name"])
    return closed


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
               "page": work["pages"].index(page) + 1 if _with_scan(told, sheet) and page in work["pages"] else page,
               "folio": work["about"].get("printed", {}).get(str(page)), "cause": gap["cause"], "extent": gap["extent"],
               "conjecture": gap["conjecture"], "checked_in": sheet["gaps_checked_in"], "checked_on": sheet["added"],
               **told.get("gaps", {}).get(f"gap-{n}", {})}
        gaps.append(gap)
    sentences = [f"From the collection {sheet['collection']}." if sheet["collection"] else "", told["note"],
                 "Print damaged in the source is marked […] / [?] in the text; see text.gaps." if gaps else ""]
    pdf = f"{told['id']}.pdf" if _with_scan(told, sheet) else None
    care = {"notice": told["notice"].strip(), "adults_only": _adults_only(told, sheet), "adults_chapters": told["adults_chapters"]}
    return {"id": told["id"], "title": told["title"], "title_roman": told["title_roman"], "subtitle": None, "author": sheet["author"],
            "language": "ne", "script": "Devanagari", "genre": _genre(told, sheet), "first_published": told["first_published"], "edition": None,
            "publisher": sheet["publisher"], "description": " ".join(s for s in sentences if s) or None,
            **{key: value for key, value in care.items() if value},
            "rights": {"status": sheet["rights"]["status"], "basis": sheet["rights"]["basis"]},
            "source": {"name": sheet["source"].replace("{pages}", told["pages"]), "url": None, "pdf": pdf, "html": None},
            "pages": len(work["pages"]),
            "text": {"extraction_method": "ocr", "ocr_status": "ocr-done", "proofread": False, "quality": None, **({"gaps": gaps} if gaps else {})},
            "formats": {"pdf": pdf, "txt": "text.txt", "html": "reader.html", "epub": "reader.epub"},
            "added": sheet["added"], "updated": sheet["added"]}


def build(package: dict, sheet: dict, folder: Path, stage: Path) -> list[Path]:
    """Write the preview: the new files as they would stand in the archive. Returns their paths there."""
    check_sheet(sheet, package)
    if "." in (sheet["collection"] or ""):
        raise Refused("the name of a collection has no dot: build_index.py reads it up to there")
    shutil.rmtree(stage, ignore_errors=True)
    author = Path("archives/authors") / sheet["author"]["id"]
    chosen, paths = [(w, sheet["works"][w["name"]]) for w in package["works"] if not sheet["works"][w["name"]]["skip"]], []
    closed = closed_pages(package, sheet)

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
        if _with_scan(told, sheet):
            if on := sorted(closed.keys() & set(work["pages"])):
                raise Refused("\n  ".join([f"the scan of {work['name']} would show what stays out:", *(f"page {p} also shows {', '.join(closed[p])}" for p in on),
                                          f"say \"scan\": false for {work['name']}" + ("" if any(_asks_age(sheet["works"][n], sheet) for p in on for n in closed[p])
                                                                                     else ", or in “pages_allowed” why such a page may be public")]))
            put(place / f"{told['id']}.pdf", (folder / f"{work['name']}.pdf").read_bytes())
    # The file of the whole book holds the pages of every text, so one closed page keeps it out.
    if sheet["scan"] and not closed:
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
           f"{sum((stage / p).stat().st_size for p in paths) / 1e6:.1f} MB, for the branch {branch}",
           f"  rights: {sheet['rights']['status']}. {sheet['rights']['basis']}", ""]
    everybody = []
    for work in package["works"]:
        told, about = sheet["works"][work["name"]], work["about"]
        if told["skip"]:
            out.append(f"  left out: {work['name']} ({told['skip']})")
            continue
        out.append(f"  {told['id']}: {told['title']} ({told['title_roman']}), {', '.join(_genre(told, sheet))}, {_many(len(work['pages']), 'page')}, {_many(len(work['text'].split()), 'word')}"
                   + ("" if _with_scan(told, sheet) else ", without its scan"))
        if _adults_only(told, sheet):
            out.append("      only for readers of 18 and over: the page asks first, and there is no file of it")
        elif told["adults_chapters"]:
            out.append(f"      asks the age before {', '.join(str(c.get('section')) + ' ' + str(c.get('chapter')) for c in told['adults_chapters'])}, and there is no file of it")
        else:
            everybody.append(told["id"])
        out += [f"      with the line: {told['notice']}"] if told["notice"] else []
        out += [f"      still in doubt, page {d['page']}: {d['before']} [{d['chosen'] or '(nothing)'}] {d['after']}" for d in about.get("decisions", ()) if d.get("open")]
        out += [f"      a reader was unsure, page {u['page']}: {u['word']}" for u in about.get("unsure", ())]
        out += [f"      damaged, page {g['page']}: {g['context']}" for g in about["gaps"]]
        out += [f"      page {s['page']} also shows «{s['title'] or 'a text without a title'}», by {s['by']}: may this page be public?" for s in about.get("shared", ()) if _with_scan(told, sheet)]
    out += [f"  page {page} may be public: {why}" for page, why in sheet["pages_allowed"].items()]
    if sheet["scan"] and not any(p.parent.name == "_source_books" for p in paths):
        out.append("  the file of the whole book stays out, because it would show pages of a text that stays out")
    out += [f"  open to everybody, children too: {', '.join(everybody)}"] if everybody else []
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


def _listed(command: list[str], paths) -> set[str]:
    return {p for p in _git(*command, "-z", "--", *(str(p) for p in paths)).split("\0") if p} if paths else set()


def _committed(paths) -> set[str]:
    return _listed(["ls-tree", "-r", "--name-only", "HEAD"], paths)


def _free(stage: Path, paths: list[Path]) -> list[Path]:
    """The files that are new. What is in the archive's history already, to the last byte, is left as it is; anything else that
    is there belongs to somebody, even if it looks the same."""
    names = [p.as_posix() for p in paths]
    committed, staged = _committed(names), _listed(["ls-files"], names)
    for path, name in zip(paths, names):
        target = ROOT / path
        if any(p.is_symlink() for p in (target, *target.parents) if p != ROOT and p.is_relative_to(ROOT)):
            raise Refused(f"{path} leads somewhere else")
        if name in committed:
            if not target.is_file() or target.read_bytes() != (stage / path).read_bytes():
                raise Refused(f"{path} is there already; give this text another address in the sheet, or say in “skip” why it stays out")
        elif target.exists() or name in staged:
            raise Refused(f"{path} is there already, but was never committed: somebody put it there. Look at it, and move it away or give this text another address")
        elif path.name == "metadata.json" and target.parent.exists() and any(
                f.name not in {p.name for p in paths if p.parent == path.parent} and f.name[0] != "." for f in target.parent.iterdir()):
            raise Refused(f"{path.parent} is there already, with other files")
    if not (new := [p for p, name in zip(paths, names) if name not in committed]):
        raise Refused("these files are in the archive already")
    return new


def take_back(log: Path) -> int:
    """Take away what a run has written that did not come to its end. Only what stands in its log, only while it is still exactly
    what the run wrote, and nothing that was committed. Returns how many files that were."""
    if not log.exists():
        return 0
    rows = []
    for line in log.read_text(encoding="utf-8").splitlines():
        with contextlib.suppress(ValueError):              # the last line may have been broken off too
            rows.append(json.loads(line))
    files = {name: seal for name, seal in rows if seal}
    committed = _committed(files)
    ours = [n for n, seal in files.items() if n not in committed and (ROOT / n).is_file() and _seal((ROOT / n).read_bytes()) == seal]
    if ours:
        _git("reset", "-q", "--", *ours)
    for name in ours:
        (ROOT / name).unlink()
    for name, seal in reversed(rows):
        if not seal:
            with contextlib.suppress(OSError):             # somebody has put something into the folder
                (ROOT / name).rmdir()
    log.unlink()
    return len(ours)


def take_in(stage: Path, paths: list[Path], message: str, log: Path) -> str:
    """Copy, validate the whole archive, commit exactly these files. All or nothing. Returns the commit."""
    new = _free(stage, paths)
    names = [p.as_posix() for p in new]
    try:
        with log.open("w", encoding="utf-8") as written:
            def wrote(name: str, seal: str | None):
                written.write(json.dumps([name, seal]) + "\n")
                written.flush()
            for path, name in zip(new, names):
                for folder in reversed([f for f in path.parents if not (ROOT / f).exists()]):
                    (ROOT / folder).mkdir()
                    wrote(folder.as_posix(), None)
                # A copy left by a crash may still be hard-linked to a file somebody moved aside.
                with tempfile.TemporaryDirectory(dir=stage) as scratch:
                    part = Path(scratch) / path.name
                    shutil.copyfile(stage / path, part)
                    seal = _seal(part.read_bytes())
                    os.link(part, ROOT / path)             # never overwrite a file that arrived meanwhile
                    wrote(name, seal)
        checked = subprocess.run([sys.executable, str(ROOT / "pipeline" / "validate.py")], cwd=ROOT, capture_output=True, text=True)
        if checked.returncode:
            raise Refused(f"the archive does not validate with it:\n{checked.stdout}{checked.stderr}")
        _git("add", "--", *names)
        _git("commit", "--only", "-m", message, "--", *names)
    except BaseException as error:
        try:
            take_back(log)
        except Refused as still:
            raise Refused(f"{error}\nwhat was written could not be taken away yet ({still}); the next call does it") from error
        raise
    log.unlink()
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
            print(f"still to say in {file}, where “??” stands:", *(f"  {u}" + (f"   ({MEANS[u]})" if u in MEANS else "") for u in unsaid), f"then: {again}", sep="\n")
            return 1
        stage, log = place / "stage", place / "written"
        if count := take_back(log):
            print(f"a run was broken off; what it had written is taken away: {_many(count, 'file')}\n")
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
        print(f"{_many(len(paths), 'file')} of this book in the archive, commit {take_in(stage, paths, sheet['message'], log)} on {branch}. Nothing was pushed.")
        return 0
    except (Refused, OSError, ValueError, KeyError) as error:
        print(f"import_book: {error if not isinstance(error, KeyError) else f'missing: {error}'}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
