"""Deterministic title index and Roman-to-Devanagari search bridge."""

import hashlib
import json
import unicodedata

NOTES = 16  # descriptions in one piece


def plain(text):
    """As norm() in search.js reads a Roman title."""
    letters = "".join(c for c in unicodedata.normalize("NFD", text) if not "\u0300" <= c <= "\u036f")
    return " ".join(letters.lower().split())


def write_titles(site, search_rows):
    """The titles, which every search needs, and apart from them what each work is about.

    The descriptions are more than half of the whole. They come in small pieces, for the rows in view alone.
    """
    rows, notes = [], []
    for row in search_rows:
        note = row["d"]
        notes.append(note)
        # n: the letters that take up room, so that the row can keep the place of its description.
        rows.append({k: v for k, v in row.items() if k != "d" and not (k == "s" and v == plain(row["r"]))}
                    | {"n": sum(unicodedata.category(c) not in ("Mn", "Cf") for c in note)})
    pieces = [json.dumps(notes[i:i + NOTES], ensure_ascii=False, separators=(",", ":")) for i in range(0, len(notes), NOTES)]
    # The version keeps an older list of titles from taking the descriptions of a newer one.
    version = hashlib.sha256("\n".join(pieces).encode("utf-8")).hexdigest()[:8]
    folder = site / "search-notes" / version
    folder.mkdir(parents=True, exist_ok=True)
    for number, piece in enumerate(pieces):
        (folder / f"{number}.json").write_text(piece, encoding="utf-8")
    (site / "search-index.json").write_text(
        json.dumps({"notes": version, "per": NOTES, "works": rows}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )


def write_search_data(
    context,
    search_rows,
    word_counts,
    *,
    normalize_key,
    translit_word_keys,
):
    write_titles(context.site, search_rows)

    roman_map = {}
    for word in word_counts:
        keys = translit_word_keys(word)
        primary = normalize_key(word)
        for roman in keys:
            if roman:
                roman_map.setdefault(roman, {})[word] = roman != primary

    shards = {}
    for roman in sorted(roman_map):
        words = roman_map[roman]
        shard = (
            roman[0].lower()
            if roman[:1].isalpha()
            else "_"
        )
        ranked = sorted(
            words,
            key=lambda word: (
                words[word],
                -word_counts[word],
                word,
            ),
        )
        shards.setdefault(shard, {})[roman] = ranked[:12]

    output = context.site / "searchroman"
    output.mkdir(exist_ok=True)
    for shard in sorted(shards):
        (output / f"{shard}.json").write_text(
            json.dumps(
                shards[shard],
                ensure_ascii=False,
                separators=(",", ":"),
            ),
            encoding="utf-8",
        )
