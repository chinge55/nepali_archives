"""The authors page: everyone together in order of birth, then one author at a time."""

import re
import shutil

from ..assets import asset_version
from ..config import AUTHOR_SHORT, AUTHOR_WORKS, SITE_NAME
from ..introductions import AUTHOR_LINES, AUTHOR_NOTES, DRAWING_ORIGINS
from ..text import devnum, esc

DRAWING_NOTE = (
    "रेखाचित्रहरू लेखकका पुराना तस्बिर हेरेर यसै अभिलेखका लागि बनाइएका हुन्। "
    "चित्र नभएका लेखकको ठाउँमा उनकै रचनाका शब्द राखिएका छन्।"
)

NO_DRAWING = "चित्र नभएका:"


def birth_year(dates):
    """The first year named, for the order; authors without a year come last."""
    found = re.search(r"\d{4}", dates)
    return int(found.group()) if found else 9999


def life_years(dates):
    """The registry's years in Nepali: "c. 1783–after 1834" is सन् १७८३ तिर – १८३४ पछि.

    The era is named because the descriptions count in वि.सं.
    """
    if not dates:
        return ""
    if dates.startswith("born c. "):
        return devnum(f"जन्म सन् {dates[8:]} तिर")
    years = [re.sub(r"^c\. (\d+)$", r"\1 तिर", re.sub(r"^after (\d+)$", r"\1 पछि", year))
             for year in dates.split("–")]
    return devnum("सन् " + ("–" if all(map(str.isdigit, years)) else " – ").join(years))


class Drawings:
    """The line portraits in assets/authors/, one small SVG per author with a known likeness."""

    def __init__(self, root):
        self.folder = root / "assets" / "authors"

    def is_portrait(self, author):
        return (self.folder / f"{author}.svg").exists()

    def html(self, author, base, *, wait=False):
        """Size and place are fixed in advance, so the text never moves. With wait, the
        drawing loads after the page's letters (see .quick in authors.css)."""
        version = asset_version((self.folder / f"{author}.svg").read_text(encoding="utf-8"))
        return (
            f'<picture class="author-drawing"><img src="{base}drawings/{author}.svg?v={version}" alt="" '
            f'width="100" height="120"{" loading=lazy" if wait else ""} decoding="async"></picture>'
        )

    def install(self, site):
        if self.folder.exists():
            shutil.copytree(self.folder, site / "drawings", ignore=shutil.ignore_patterns("*.md", "*.json"))


def known_works(author, records):
    """Works that stand for the author: chosen in config, otherwise the first ones listed."""
    titles = {work["id"]: meta["title"] for work, meta, _ in records}
    chosen = {slug: titles[slug] for slug in AUTHOR_WORKS.get(author, ()) if slug in titles}
    return chosen or dict(list(titles.items())[:3])


def write_authors_page(context, page, assets, catalogue):
    drawings = Drawings(context.root)
    drawings.install(context.site)

    def full_name(author):
        return catalogue.author_info(author, catalogue.by_author[author][0][1])[0]

    def face(author):
        return (f'<li><a href="#{author}">{drawings.html(author, "../", wait=True)}'
                f'<span>{esc(AUTHOR_SHORT.get(author) or full_name(author))}</span></a></li>')

    def own_words(author):
        slug, words = AUTHOR_LINES.get(author, (None, ""))
        title = next((meta["title"] for work, meta, _ in catalogue.by_author[author] if work["id"] == slug), None)
        if not title:
            return ""
        words = re.sub(" (?=[।॥])", "\N{NO-BREAK SPACE}", esc(words)).replace("\n", "<br>")
        return (f'<blockquote class="own-words"><p>{words}</p>'
                f'<cite>‘{esc(title)}’ बाट</cite></blockquote>')

    def entry(author):
        records = catalogue.by_author[author]
        name, _, dates = catalogue.author_info(author, records[0][1])
        portrait = drawings.is_portrait(author)
        works = known_works(author, records)
        links = [f'<li><a href="{author}/{slug}/">{esc(title)}</a></li>' for slug, title in works.items()]
        if len(records) > len(works):
            links.append(f'<li class="all"><a href="{author}/">सबै {devnum(len(records))} कृति</a></li>')
        note = AUTHOR_NOTES.get(author)
        return (
            f'<article class="author{"" if portrait else " wordly"}" id="{author}">'
            f'{drawings.html(author, "../", wait=True) if portrait else own_words(author)}'
            f'<header><h3><a href="{author}/">{esc(name)}</a></h3>'
            f'{f"<p>{esc(life_years(dates))}</p>" if dates else ""}</header>'
            f'{f"""<p class="author-note">{esc(note)}</p>""" if note else ""}'
            f'<ul class="author-works">{"".join(links)}</ul></article>'
        )

    def by_birth(authors):
        return sorted(authors, key=lambda a: birth_year(
            catalogue.author_info(a, catalogue.by_author[a][0][1])[2]))

    groups = [(key, title, intro, by_birth(authors)) for key, title, intro, authors in catalogue.author_sections()]
    everyone = [author for *_, authors in groups for author in authors]
    sections = "".join(
        f'<section class="author-section" id="authors-{key}" aria-labelledby="authors-{key}-title">'
        f'<header><h2 id="authors-{key}-title">{esc(title)}</h2><p>{esc(intro)}</p></header>'
        f'{"".join(map(entry, authors))}</section>'
        for key, title, intro, authors in groups
    )
    origins = [note for author, note in DRAWING_ORIGINS.items() if author in everyone and drawings.is_portrait(author)]
    body = f"""<nav class="crumb" aria-label="पढाइको बाटो"><a href="../">गृह</a></nav>
<header class="page-heading"><h1>लेखकहरू</h1><p class="lead">{devnum(len(everyone))} लेखकका {devnum(len(catalogue.records))} कृति, लेखकको जन्मका क्रममा।</p></header>
<nav class="gathering" aria-label="लेखक छान्नुहोस्">
<ul class="faces">{"".join(face(a) for a in everyone if drawings.is_portrait(a))}</ul>
<p>{NO_DRAWING} {", ".join(f'<a href="#{a}">{esc(full_name(a))}</a>' for a in everyone if not drawings.is_portrait(a))}</p></nav>
{sections}
<p class="drawing-note">{esc(" ".join([DRAWING_NOTE, *origins]))}</p>"""
    output = context.site / "authors"
    output.mkdir(parents=True, exist_ok=True)
    (output / "index.html").write_text(
        page(
            "लेखकहरू — " + SITE_NAME,
            body,
            css_depth=1,
            active="works",
            surface="authors",
            desc=(
                f"{devnum(len(everyone))} लेखकका {devnum(len(catalogue.records))} नेपाली साहित्यिक कृति। "
                "लेखक छानेर रचनाको सूची, मूल पाठ र उपलब्ध डाउनलोड हेर्नुहोस्।"
            ),
            canon="authors/",
        ),
        encoding="utf-8",
    )
