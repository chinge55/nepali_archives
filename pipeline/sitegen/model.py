"""Loaded archive catalogue and shared browse-page helpers."""

from __future__ import annotations

from dataclasses import dataclass
import json
import hashlib
from pathlib import Path

from devanagari_slug import slugify
from prosody import FREE_VERSE, load_metres, published_metres, published_prosody, validate_prosody

from .adults import offers_files
from .config import AUTHORS, AUTHOR_GROUPS, AUTHOR_SECTIONS, GENRE_ORDER
from .context import BuildContext


WorkRecord = tuple[dict, dict, str]


@dataclass
class Catalogue:
    records: list[WorkRecord]
    extras: dict[str, dict[str, object]]
    by_author: dict[str, list[WorkRecord]]
    author_order: list[str]
    collections: dict[str, list[tuple[dict, dict]]]
    collection_slugs: dict[str, str]
    collection_aliases: dict[str, list[str]]
    by_genre: dict[str, list[tuple[dict, dict]]]
    genres_present: list[str]
    metres: dict[str, dict]
    by_metre: dict[str, list[tuple[dict, dict, dict]]]
    prosody_count: int

    @staticmethod
    def author_slug(work: dict) -> str:
        return Path(work["path"]).relative_to("archives").parts[1]

    @staticmethod
    def author_info(slug: str, sample_meta: dict) -> tuple[str, str, str]:
        if slug in AUTHORS:
            return AUTHORS[slug]
        author = sample_meta["author"]
        return (author["name"], author.get("name_roman") or "", "")

    @staticmethod
    def author_group(author):
        group = AUTHOR_GROUPS.get(author, "other")
        return group if group in AUTHOR_SECTIONS else "other"

    def author_rank(self, author):
        """The writers of the heritage come before everybody else in every list, however many works each has."""
        return list(AUTHOR_SECTIONS).index(self.author_group(author))

    def author_sections(self):
        """Partition authors once, retaining unclassified authors without guessing."""
        groups = {key: [] for key in AUTHOR_SECTIONS}
        for author in self.author_order:
            groups[self.author_group(author)].append(author)
        return [(key, *AUTHOR_SECTIONS[key], authors)
                for key, authors in groups.items() if authors]


def collection_routes(names):
    """Keep existing routes, disambiguating names whose romanization collides."""
    groups = {}
    for name in sorted(names):
        groups.setdefault(slugify(name), []).append(name)
    routes, aliases = {}, {}
    used = set(groups)
    digits = str.maketrans("०१२३४५६७८९", "0123456789")
    for base, members in groups.items():
        if len(members) == 1:
            routes[members[0]] = base
            continue
        aliases[base] = members
        for name in members:
            candidate = slugify(name.translate(digits))
            if candidate in used:
                candidate = base + "_" + hashlib.sha256(name.encode()).hexdigest()[:10]
            suffix = 2
            unique = candidate
            while unique in used:
                unique = f"{candidate}_{suffix}"
                suffix += 1
            routes[name] = unique
            used.add(unique)
    return routes, aliases


def load_catalogue(context: BuildContext) -> Catalogue:
    metres = load_metres(context.root)
    works = json.loads(
        (context.archives / "index.json").read_text(encoding="utf-8")
    )["works"]
    records: list[WorkRecord] = []
    extras: dict[str, dict[str, object]] = {}
    for work in works:
        work_dir = context.root / work["path"]
        meta = json.loads(
            (work_dir / "metadata.json").read_text(encoding="utf-8")
        )
        text = (work_dir / "text.txt").read_text(encoding="utf-8")
        errors = validate_prosody(work_dir, meta, metres=metres)
        if errors:
            raise ValueError(f"{work['path']}: {'; '.join(errors)}")
        records.append((work, meta, text))
        extras[work["path"]] = {
            "min": round(len(text.split()) / 200),
            "pdf": bool(meta.get("formats", {}).get("pdf")) and offers_files(meta),
            "prosody": published_prosody(meta, text),
        }

    by_author: dict[str, list[WorkRecord]] = {}
    for record in records:
        by_author.setdefault(Catalogue.author_slug(record[0]), []).append(record)

    def genre_key(meta: dict) -> tuple[int, str]:
        genre = meta["genre"][0] if meta["genre"] else "kavita"
        order = (
            GENRE_ORDER.index(genre)
            if genre in GENRE_ORDER
            else len(GENRE_ORDER)
        )
        return (order, meta["title"])

    for author in by_author:
        by_author[author].sort(key=lambda record: genre_key(record[1]))
    author_order = sorted(by_author, key=lambda author: -len(by_author[author]))

    collections: dict[str, list[tuple[dict, dict]]] = {}
    for work, meta, _ in records:
        for collection in work.get("collection") or []:
            collections.setdefault(collection, []).append((work, meta))
    collection_slugs, collection_aliases = collection_routes(collections)
    for collection in collections:
        collections[collection].sort(key=lambda item: item[1]["title"])

    by_genre: dict[str, list[tuple[dict, dict]]] = {}
    for work, meta, _ in records:
        genre = meta["genre"][0] if meta["genre"] else "kavita"
        by_genre.setdefault(genre, []).append((work, meta))
    genres_present = [
        genre
        for genre in GENRE_ORDER
        + sorted(
            key for key in by_genre if key not in GENRE_ORDER
        )
        if by_genre.get(genre)
    ]
    by_metre = {}
    prosody_count = 0
    for work, meta, _ in records:
        annotation = extras[work["path"]]["prosody"]
        if annotation:
            prosody_count += 1
        for identifier in published_metres(annotation):
            by_metre.setdefault(identifier, []).append((work, meta, annotation))
    metres[FREE_VERSE["id"]] = FREE_VERSE
    return Catalogue(
        records=records,
        extras=extras,
        by_author=by_author,
        author_order=author_order,
        collections=collections,
        collection_slugs=collection_slugs,
        collection_aliases=collection_aliases,
        by_genre=by_genre,
        genres_present=genres_present,
        metres=metres,
        by_metre=by_metre,
        prosody_count=prosody_count,
    )
