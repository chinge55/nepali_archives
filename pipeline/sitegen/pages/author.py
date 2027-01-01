"""One author's page: who they are, where to start, and all their works."""

from ..config import AUTHOR_GROUPS, GENRE, GENRE_ORDER
from ..introductions import AUTHOR_NOTES, DRAWING_ORIGINS
from ..listing import book_lists, group, listing, page_head, trail, work_row
from ..text import devnum, esc
from .authors import Drawings, by_birth, known_works, life_years, own_words

FEW_WORKS = 3    # so few need no list: they are all shown at the top


def write_author_pages(context, page, assets, catalogue):
    drawings = Drawings(context.root)
    # Years order the authors; those without any stand outside the row.
    dated = [author for author in by_birth(catalogue, catalogue.author_order) if info(catalogue, author)[2]]
    for author in catalogue.author_order:
        name = info(catalogue, author)[0]
        count = len(catalogue.by_author[author])
        output = context.site / "authors" / author
        output.mkdir(parents=True, exist_ok=True)
        (output / "index.html").write_text(
            page(
                f"{name}का कृतिहरू" if author == "devkota" else f"{name} — कृतिहरू",
                trail(("../../", "गृह"), ("../", "लेखकहरू"))
                + author_head(catalogue, drawings, author)
                + author_works(catalogue, author, assets.search_script("../../"))
                + neighbours(catalogue, drawings, author, dated),
                css_depth=2,
                active="works",
                surface="catalogue",
                extra_head=f"<style>{assets.page_styles['author/']}</style>\n",
                desc=(f"{name}का {devnum(count)} कृति नि:शुल्क पढ्नुहोस्। "
                      "शीर्षक वा पाठभित्र खोज्नुहोस् र उपलब्ध मूल पाठ, PDF तथा EPUB डाउनलोड गर्नुहोस्।"),
                canon=f"authors/{author}/",
            ),
            encoding="utf-8",
        )


NO_LIKENESS = "यो प्रतीक चित्र हो; यी लेखकको प्रमाणित चित्र हामीसँग छैन।"


def info(catalogue, author):
    return catalogue.author_info(author, catalogue.by_author[author][0][1])


def author_head(catalogue, drawings, author):
    name, roman, dates = info(catalogue, author)
    portrait = drawings.is_portrait(author)
    figure = drawings.html(author, "../../")
    about = []
    if author in AUTHOR_NOTES:
        about.append(f'<p class="author-note">{esc(AUTHOR_NOTES[author])}</p>')
    if not portrait:
        about.append(own_words(catalogue, author))
    origin = DRAWING_ORIGINS.get(author, "") if portrait else NO_LIKENESS
    if figure and origin:
        about.append(f'<p class="hint">{esc(origin)}</p>')
    if AUTHOR_GROUPS.get(author) == "contributions" and all(
        meta.get("rights", {}).get("status") == "public-domain"
        and meta["rights"].get("public_domain_basis") == "author-dedication"
        for _, meta, _ in catalogue.by_author[author]
    ):
        about.append('<p class="hint">स्रष्टाको योगदान — यस अभिलेखमा रहेका आफ्ना '
                     'कृति लेखकले सार्वजनिक डोमेनमा समर्पित गर्नुभएको छ।</p>')
    return page_head(
        name,
        facts=(f'<span lang="en">{esc(roman)}</span>', esc(life_years(dates)) if dates else ""),
        about="".join(about), figure=figure,
        kind="drawn" if figure else "plain",
    )


def author_works(catalogue, author, script):
    records = catalogue.by_author[author]
    name = info(catalogue, author)[0]
    few = len(records) <= FEW_WORKS
    by_genre = {}
    for work, meta, _ in records:
        by_genre.setdefault((meta["genre"] or ["kavita"])[0], []).append((work, meta))
    genres = sorted(by_genre, key=lambda g: GENRE_ORDER.index(g) if g in GENRE_ORDER else len(GENRE_ORDER))

    def href(work):
        return f'{esc(work["id"])}/'

    chosen = list(known_works(author, records))
    starts = [(work, meta) for work, meta, _ in records if few or work["id"] in chosen]
    if not few:
        starts.sort(key=lambda item: chosen.index(item[0]["id"]))
    first = "".join(work_row(catalogue, work, meta, href(work), summary=True) for work, meta in starts)
    # While a reader searches, the results take the place of the chosen few.
    before = (f'<section class="starts" aria-labelledby="starts"><h2 id="starts">'
              f'{"कृति" if few else "यहाँबाट सुरु गर्नुहोस्"}</h2><ul class="works">{first}</ul></section>')
    groups, entries = [], []
    for genre in () if few else genres:
        label = GENRE.get(genre, (genre,))[0]
        body, parts = book_lists(catalogue, genre, by_genre[genre], href)
        count = len(by_genre[genre])
        groups.append(group(genre, f'<a href="../../genres/{genre}/">{esc(label)}</a>', count, body, parts=parts))
        entries.append((genre, label, count))
    return listing(
        "\n".join(groups), len(records), entries=entries, index_label="लेखकका विधा",
        search_label=f"{name}का {devnum(len(records))} कृतिमा खोज्नुहोस्",
        scope=f'data-scope-author="{esc(name)}"', before=before, aside=True, script=script,
    )


def neighbours(catalogue, drawings, author, dated):
    """The authors born just before and after, so that no page is a dead end."""
    place = dated.index(author) if author in dated else None
    links = []
    for step, label in ((-1, "यसअघि जन्मेका"), (1, "यसपछि जन्मेका")):
        if place is None or not 0 <= place + step < len(dated):
            continue
        other = dated[place + step]
        figure = drawings.html(other, "../../", wait=True)
        links.append(f'<a href="../{other}/">{figure}<span><small>{label}</small>{esc(info(catalogue, other)[0])}</span></a>')
    links = links or ['<a href="../"><span>सबै लेखक</span></a>']
    return f'<nav class="neighbours" aria-label="अरू लेखक">{"".join(links)}</nav>'
