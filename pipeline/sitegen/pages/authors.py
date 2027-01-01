"""The authors page: the writers of the heritage in one picture, by birth, then one author at a time.

Whoever gave their own works to the archive stands apart, in a section after them."""

import re
import shutil

from ..assets import asset_version
from ..config import AUTHOR_WORKS, SITE_NAME
from ..introductions import AUTHOR_LINES, AUTHOR_NOTES, DRAWING_ORIGINS
from ..listing import page_head, trail, ways
from ..text import devnum, esc

DRAWING_NOTE = (
    "रेखाचित्रहरू लेखकका पुराना तस्बिर हेरेर यसै अभिलेखका लागि बनाइएका हुन्। "
    "माथिको सामूहिक चित्र ती छुट्टाछुट्टै रेखाचित्र जोडेर बनाइएको हो; यी लेखक एकै ठाउँमा उभिएका होइनन्। "
    "किताबले मुख छोपेको चित्र प्रतीक मात्र हो; ती लेखकको प्रमाणित चित्र हामीसँग छैन।"
)
# For the picture of everyone together: how much to enlarge a portrait so that the heads agree in size, and
# where the head begins and ends in it, in parts of a hundred of its width. A new portrait stands with (1, 20, 80).
HEADS = {
    "bhanubhakta_acharya": (1.07, 17, 61), "pahalman_singh_swar": (1.08, 26, 82), "lekhnath_paudyal": (1.04, 17, 83),
    "baburam_acharya": (1.09, 22, 74), "shambhuprasad_dhungyal": (1.06, 28, 78), "guruprasad_mainali": (1, 22, 80),
    "devkota": (1.06, 14, 82), "bhimnidhi_tiwari": (1.02, 21, 78), "hriday_chandra_sinh_pradhan": (1.07, 23, 78),
    "gopalaprasad_rimal": (1, 19, 79), "tarini_prasad_koirala": (.94, 9, 90), "shankar_lamichhane": (1.02, 21, 82),
    "bhairav_aryal": (1, 20, 78),
}
# Their shoulders end at the edge of the drawing: they stand behind their neighbours, who cover the straight cut.
BEHIND = {"lekhnath_paudyal", "guruprasad_mainali", "gopalaprasad_rimal", "shankar_lamichhane"}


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
    """The line portraits in assets/authors/, one small SVG per author with a known likeness.
    Every other author is shown by the same drawing, a reader whose face is behind a book."""

    DEFAULT = "default"

    def __init__(self, root):
        self.folder = root / "assets" / "authors"

    def is_portrait(self, author):
        return (self.folder / f"{author}.svg").exists()

    def html(self, author, base, *, wait=False):
        """Size and place are fixed in advance, so the text never moves. With wait, the
        drawing loads after the page's letters (see .quick in authors.css)."""
        name = author if self.is_portrait(author) else self.DEFAULT
        drawing = self.folder / f"{name}.svg"
        if not drawing.exists():
            return ""
        version = asset_version(drawing.read_text(encoding="utf-8"))
        return (
            f'<picture class="author-drawing"><img src="{base}drawings/{name}.svg?v={version}" alt="" '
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


def own_words(catalogue, author):
    """A line of the author's own writing, for an author whose face is not known."""
    slug, words = AUTHOR_LINES.get(author, (None, ""))
    title = next((meta["title"] for work, meta, _ in catalogue.by_author[author] if work["id"] == slug), None)
    if not title:
        return ""
    words = re.sub(" (?=[।॥])", "\N{NO-BREAK SPACE}", esc(words)).replace("\n", "<br>")
    return (f'<blockquote class="own-words"><p>{words}</p>'
            f'<cite>‘{esc(title)}’ बाट</cite></blockquote>')


def by_birth(catalogue, authors):
    return sorted(authors, key=lambda a: birth_year(
        catalogue.author_info(a, catalogue.by_author[a][0][1])[2]))


def together(authors, drawings, name):
    """Everyone whose face we know in one picture: shoulder to shoulder on one line, the middle ones in front.

    Each person has a strip of the picture that leads to their entry; the drawing reaches beyond it, behind or
    before the neighbours. All measures are parts of the picture's width, so it keeps its form on every screen."""
    if not authors:
        return ""
    people, end = [], None
    for author in authors:
        scale, left, right = HEADS.get(author, (1, 20, 80))
        start = 0 if end is None else end - 4 - scale * left    # heads touch lightly, faces stay free
        people.append((author, scale, start, start + scale * left, start + scale * right))
        end = start + scale * right
    width = people[-1][2] + 100 * people[-1][1]
    height = 120 * max(scale for _, scale, *_ in people)
    edges = [0, *((a[4] + b[3]) / 2 for a, b in zip(people, people[1:])), width]
    figures = []
    for n, (author, scale, start, _, _) in enumerate(people):
        strip = edges[n + 1] - edges[n]
        image = drawings.html(author, "../", wait=True).replace(
            '<picture class="author-drawing">',
            f'<picture style="left:{(start - edges[n]) / strip:.1%};width:{100 * scale / strip:.1%}">')
        depth = 1 if author in BEHIND else min(n, len(people) - 1 - n) + 2
        figures.append(
            f'<li style="left:{edges[n] / width:.2%};width:{strip / width:.2%};z-index:{depth}">'
            f'<a href="#{author}" title="{esc(name(author))}" aria-label="{esc(name(author))}">{image}</a></li>')
    return (f'<nav class="gathering" aria-label="लेखक छान्नुहोस्">\n<ul style="aspect-ratio:{width / height:.3f}">'
            f'{"".join(figures)}</ul></nav>\n')


def write_authors_page(context, page, assets, catalogue):
    drawings = Drawings(context.root)
    drawings.install(context.site)

    def full_name(author):
        return catalogue.author_info(author, catalogue.by_author[author][0][1])[0]

    def entry(author):
        records = catalogue.by_author[author]
        name, _, dates = catalogue.author_info(author, records[0][1])
        works = known_works(author, records)
        links = [f'<li><a href="{author}/{slug}/">{esc(title)}</a></li>' for slug, title in works.items()]
        if len(records) > len(works):
            links.append(f'<li class="all"><a href="{author}/">सबै {devnum(len(records))} कृति</a></li>')
        note = AUTHOR_NOTES.get(author)
        return (
            f'<article class="author" id="{author}">'
            f'{drawings.html(author, "../", wait=True)}'
            f'<header><h3><a href="{author}/">{esc(name)}</a></h3>'
            f'{f"<p>{esc(life_years(dates))}</p>" if dates else ""}</header>'
            f'{f"""<p class="author-note">{esc(note)}</p>""" if note else ""}'
            f'<ul class="author-works">{"".join(links)}</ul></article>'
        )

    groups = [(key, title, intro, by_birth(catalogue, authors)) for key, title, intro, authors in catalogue.author_sections()]
    everyone = [author for *_, authors in groups for author in authors]
    heritage = [author for key, *_, authors in groups if key == "heritage" for author in authors]
    counted = heritage or everyone
    gathering = together([author for author in heritage if drawings.is_portrait(author)], drawings, full_name)
    sections = "".join(
        f'<section class="author-section" id="authors-{key}" aria-labelledby="authors-{key}-title">'
        f'<header><h2 id="authors-{key}-title">{esc(title)}</h2><p>{esc(intro)}</p></header>'
        f'{"".join(map(entry, authors))}</section>'
        for key, title, intro, authors in groups
    )
    origins = [note for author, note in DRAWING_ORIGINS.items() if author in everyone and drawings.is_portrait(author)]
    body = f"""{trail(("../", "गृह"))}{page_head("लेखकहरू", facts=(f"{devnum(len(counted))} लेखक, जन्मका क्रममा", f"{devnum(sum(len(catalogue.by_author[author]) for author in counted))} कृति"))}{ways("../", "authors")}{gathering}{sections}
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
