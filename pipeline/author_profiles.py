"""Optional writer profiles: loading and the checks a JSON schema cannot express.

A profile is archives/authors/<author>/author.json (author.schema.json), with its
images beside it. Standard library only: the site build runs these checks too, and
the deploy job does not install jsonschema.
"""
from __future__ import annotations

from datetime import date
import hashlib
import json
from pathlib import Path
import struct

PROFILE_NAME = "author.json"


def image_size(data: bytes) -> tuple[int, int] | None:
    """Return (width, height) of PNG or JPEG bytes, or None for anything else."""
    if data[:8] == b"\x89PNG\r\n\x1a\n" and len(data) >= 24:
        return struct.unpack(">II", data[16:24])
    if data[:2] != b"\xff\xd8":
        return None
    position = 2
    while position + 9 <= len(data):
        if data[position] != 0xFF:
            return None
        marker = data[position + 1]
        if marker == 0xFF:  # fill byte
            position += 1
            continue
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            height, width = struct.unpack(">HH", data[position + 5:position + 9])
            return width, height
        position += 2 + struct.unpack(">H", data[position + 2:position + 4])[0]
    return None


def profile_images(profile: dict):
    """Yield (label, image) for the portrait and every book cover."""
    if profile.get("portrait"):
        yield "portrait", profile["portrait"]
    for number, book in enumerate(profile.get("books") or [], 1):
        if book.get("cover"):
            yield f"books[{number}].cover", book["cover"]


def _cited(profile: dict):
    for name, event in (profile.get("life") or {}).items():
        yield f"life.{name}", event
    for language, paragraphs in (profile.get("biography") or {}).items():
        for number, paragraph in enumerate(paragraphs, 1):
            yield f"biography.{language}[{number}]", paragraph
    for key in ("recognition", "books", "famous_works"):
        for number, item in enumerate(profile.get(key) or [], 1):
            yield f"{key}[{number}]", item


def _bad_date(value: str) -> bool:
    try:
        date.fromisoformat(value)
    except ValueError:
        return True
    return False


def validate_profile(author_dir: Path, profile: dict, *, names, works, collections) -> list[str]:
    """Check citations, dates, archive links and image files.

    `names` is the Devanagari author names used in the work metadata, `works` the
    author's work ids, `collections` the names their works belong to.
    """
    errors = []
    if profile["id"] != author_dir.name:
        errors.append(f"id '{profile['id']}' must equal the author directory")
    # Search on the author page filters by the metadata name, so they must agree.
    if names and set(names) != {profile["names"]["ne"]}:
        errors.append(f"names.ne must equal the author name in work metadata: {', '.join(sorted(names))}")

    identifiers = [source["id"] for source in profile["sources"]]
    for identifier in sorted({i for i in identifiers if identifiers.count(i) > 1}):
        errors.append(f"duplicate source id '{identifier}'")
    used = set()
    for label, item in _cited(profile):
        if not item.get("sources"):
            errors.append(f"{label} has no source")
        for identifier in item.get("sources") or []:
            used.add(identifier)
            if identifier not in identifiers:
                errors.append(f"{label} cites unknown source '{identifier}'")
    for identifier in identifiers:
        if identifier not in used:
            errors.append(f"source '{identifier}' is never cited")

    dates = [("review.date", profile["review"].get("date"))]
    dates += [(f"source '{s['id']}' accessed", s.get("accessed")) for s in profile["sources"]]
    life = profile.get("life") or {}
    dates += [(f"life.{name}.ad", event["ad"]) for name, event in life.items() if len(event["ad"]) > 4]
    for label, value in dates:
        if value and _bad_date(value):
            errors.append(f"{label} is not a real date: {value}")
    if "born" in life and "died" in life and life["born"]["ad"][:4] > life["died"]["ad"][:4]:
        errors.append("life.born is later than life.died")

    for number, book in enumerate(profile.get("books") or [], 1):
        if book.get("work") and book["work"] not in works:
            errors.append(f"books[{number}] links to unknown work '{book['work']}'")
        if book.get("collection") and book["collection"] not in collections:
            errors.append(f"books[{number}] links to unknown collection '{book['collection']}'")

    for number, item in enumerate(profile.get("famous_works") or [], 1):
        if item.get("work") and item["work"] not in works:
            errors.append(f"famous_works[{number}] links to unknown work '{item['work']}'")
    for key in ("books", "famous_works"):
        for field in ("title", "work"):
            values = [item[field] for item in profile.get(key) or [] if item.get(field)]
            for value in sorted({value for value in values if values.count(value) > 1}):
                errors.append(f"{key} lists {field} '{value}' twice")

    if (profile.get("portrait") or {}).get("rights", {}).get("status") == "archive-scan":
        errors.append("portrait rights cannot be 'archive-scan'")
    for label, image in profile_images(profile):
        path = author_dir / image["file"]
        if Path(image["file"]).name != image["file"] or path.is_symlink() or not path.is_file():
            errors.append(f"{label} file is missing or not a plain file: {image['file']}")
            continue
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != image["sha256"]:
            errors.append(f"{label} sha256 does not match {image['file']}")
        if image_size(data) != (image["width"], image["height"]):
            errors.append(f"{label} width/height do not match {image['file']}")
    return errors


def load_profile(author_dir: Path) -> dict | None:
    path = Path(author_dir) / PROFILE_NAME
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None
