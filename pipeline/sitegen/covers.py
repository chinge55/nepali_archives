"""Covers drawn for the collections: assets/covers/<collection slug>.svg and the record beside it.

The record (<slug>.json) holds where the title and the author stand on the drawing, what the book
is, the author's line the cover rests on, and the proof in the texts for all that is shown.
"""

import json
import re
import shutil

from .assets import asset_version
from .text import esc

# Said wherever a drawn cover is shown: a reader must not take it for the book's own.
NOTE = "आवरण यो पुस्तक पढेर यस अभिलेखले कोरेको हो; पुस्तकको मूल आवरण होइन।"
SHELF_NOTE = "चित्र भएका आवरण यस अभिलेखले पुस्तक पढेर कोरेका हुन्; पुस्तकका मूल आवरण होइनन्।"
WIDTH, HEIGHT = 500, 700


def type_cover(name, author):
    """A book without a drawing: its cover is set in type, in the colour of its main genre."""
    return f'<span class="cover"><b>{esc(name)}</b><span>{esc(author)}</span></span>'


def words(tag, text, place):
    """The title or the author as real text, placed and sized in parts of the cover's width."""
    x, y, width = place["box"]
    return (f'<{tag} style="left:{x / WIDTH:.1%};top:{y / HEIGHT:.1%};width:{width / WIDTH:.1%};'
            f'--s:{place["size"] / WIDTH * 100:.1f};color:{place["color"]};text-align:{place["align"]}">{esc(text)}</{tag}>')


class Covers:
    def __init__(self, root):
        self.folder = root / "assets" / "covers"
        self.records = {path.stem: json.loads(path.read_text(encoding="utf-8"))
                        for path in sorted(self.folder.glob("*.json"))}
        self.versions = {slug: asset_version((self.folder / f"{slug}.svg").read_text(encoding="utf-8"))
                         for slug in self.records}

    def html(self, slug, name, author, base):
        """The cover in its ground colour with its words; the drawing itself comes when it is near."""
        record = self.records.get(slug)
        if not record:
            return type_cover(name, author)
        author = record.get("by", author)    # where the author's name alone would claim too much
        name = re.sub(r"\s*\([^()]*\)$", "", name)    # "भिखारी (कवितासङ्ग्रह)": the bracket is ours, not the book's title
        return (
            f'<span class="cover art" style="background:{record["ground"]}">'
            f'<picture><img src="{base}covers/{slug}.svg?v={self.versions[slug]}" alt="" '
            f'width="{WIDTH}" height="{HEIGHT}" loading="lazy" decoding="async"></picture>'
            f'{words("b", name, record["title"])}{words("span", author, record["author"])}</span>'
        )

    def install(self, site):
        if self.records:
            shutil.copytree(self.folder, site / "covers", ignore=shutil.ignore_patterns("*.md", "*.json"))
