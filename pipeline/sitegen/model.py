"""Loaded archive catalogue and shared browse-page helpers."""

from __future__ import annotations

from dataclasses import dataclass
import json
import hashlib
from pathlib import Path

from author_profiles import load_profile, validate_profile
from devanagari_slug import slugify
from prosody import FREE_VERSE, load_metres, published_metres, published_prosody, validate_prosody

from .config import AUTHORS, AUTHOR_GROUPS, AUTHOR_SECTIONS, GENRE, GENRE_ORDER
from .context import BuildContext
from .introductions import GENRE_INTROS, work_intro
from .text import devnum, esc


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
    # Publishable writer profiles, and editorial groups (which drafts may set).
    profiles: dict[str, dict]
    author_groups: dict[str, str]

    @staticmethod
    def author_slug(work: dict) -> str:
        return Path(work["path"]).relative_to("archives").parts[1]

    def author_info(self, slug: str, sample_meta: dict) -> tuple[str, str, str]:
        """Names and life years: published profile, then registry, then metadata."""
        profile = self.profiles.get(slug)
        if profile:
            names, life = profile["names"], profile.get("life") or {}
            born, died = (life[key]["ad"][:4] if key in life else "" for key in ("born", "died"))
            # "1902–" would read as a living writer when only the birth is known.
            years = f"{born}–{died}" if born and died else f"जन्म {born}" if born else f"निधन {died}" if died else ""
            return names["ne"], names.get("roman") or "", years
        if slug in AUTHORS:
            return AUTHORS[slug]
        author = sample_meta["author"]
        return (author["name"], author.get("name_roman") or "", "")

    def author_sections(self):
        """Partition authors once, retaining unclassified authors without guessing."""
        groups = {key: [] for key in AUTHOR_SECTIONS}
        for author in self.author_order:
            group = self.author_groups.get(author, "other")
            groups[group if group in groups else "other"].append(author)
        return [(key, *AUTHOR_SECTIONS[key], authors)
                for key, authors in groups.items() if authors]

    def work_list_item(
        self, work: dict, meta: dict, href: str, *, chip: bool = False, extra_html: str = ""
    ) -> str:
        extra = self.extras[work["path"]]
        genre = meta["genre"][0] if meta["genre"] else ""
        reading_time = (
            "छोटो"
            if extra["min"] == 0
            else f"~{devnum(extra['min'])} मिनेट"
        )
        metadata = (
            (
                f'<span class="chip g-{genre}">'
                f'{esc(GENRE.get(genre, (genre, ""))[0])}</span>'
                if chip and genre
                else ""
            )
            + f'<span class="rt">{reading_time}</span>'
            + (
                '<span class="scan" title="PDF उपलब्ध">PDF</span>'
                if extra["pdf"]
                else ""
            )
        )
        return (
            f'<li><a class="row-link" href="{href}">'
            f'<span class="wmeta">{metadata}</span>{esc(meta["title"])}'
            f'<span class="r">{esc(meta.get("title_roman") or "")}</span>'
            f'<span class="work-intro">{esc(work_intro(meta, work.get("collection") or []))}</span></a>{extra_html}</li>'
        )

    def genre_cards(self, base: str) -> str:
        cards = "".join(
            f'<a class="card g-{genre}" href="{base}genres/{genre}/">'
            f'<b>{esc(GENRE.get(genre, (genre, ""))[0])}</b>'
            f'<span class="en">{esc(GENRE.get(genre, (genre, ""))[1])}</span>'
            f'<span class="card-intro">{esc(GENRE_INTROS.get(genre, ""))}</span>'
            f'<span class="n">{devnum(len(self.by_genre[genre]))} कृति</span></a>'
            for genre in self.genres_present
        )
        return f'<div class="shelf genre-shelf">{cards}</div>'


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


def load_profiles(context, by_author):
    """Check every profile; return those this build may show, and all groups."""
    profiles, groups = {}, dict(AUTHOR_GROUPS)
    for author, records in by_author.items():
        directory = context.archives / "authors" / author
        profile = load_profile(directory)
        if profile is None:
            continue
        errors = validate_profile(
            directory, profile,
            names={meta["author"]["name"] for _, meta, _ in records},
            works={work["id"] for work, _, _ in records},
            collections={name for work, _, _ in records for name in work.get("collection") or []},
        )
        if errors:
            raise ValueError(f"{author}/author.json: {'; '.join(errors)}")
        groups[author] = profile["group"]
        if profile["review"]["status"] != "draft" or context.draft_profiles:
            profiles[author] = profile
    return profiles, groups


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
            "pdf": bool(meta.get("formats", {}).get("pdf")),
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
    profiles, author_groups = load_profiles(context, by_author)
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
        profiles=profiles,
        author_groups=author_groups,
    )
