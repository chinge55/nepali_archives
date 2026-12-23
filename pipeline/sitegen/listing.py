"""One way of listing works: the contents page of a book.

The pages for authors, genres, books and metres, the four indexes of them and the home
page are all built from these parts, so that they look and behave alike: a place to enter
is a tile, a work to read is a row. A list longer
than ``MANY_WORKS`` gets a search field and an index; a shorter one is simply read.
"""

from .config import GENRE
from .text import devnum, esc

BOOK_SIZE = 3     # a book with fewer works in a list joins the unnamed rest
MANY_WORKS = 20
WAYS = (("authors", "लेखक"), ("genres", "विधा"), ("collections", "सङ्ग्रह"), ("chhandas", "छन्द"))


def trail(*links):
    """The path from the home page to this one."""
    steps = '<span aria-hidden="true">/</span>'.join(f'<a href="{href}">{esc(name)}</a>' for href, name in links)
    return f'<nav class="crumb" aria-label="पढाइको बाटो">{steps}</nav>\n'


def ways(up, current=""):
    """The four ways into the archive, with the present one marked."""
    links = "".join(
        f'<a href="{up}{path}/"{" aria-current=page" if path == current else ""}>{label}</a>'
        for path, label in WAYS)
    return f'<nav class="browse-links" aria-label="कृति खोज्ने तरिका">{links}</nav>\n'


def page_head(title, *, facts=(), about="", figure="", kind="plain", lang=""):
    """What the page is about: a title, a line of facts and a paragraph, above one rule."""
    line = "".join(fact if fact.startswith("<details") else f"<span>{fact}</span>" for fact in facts if fact)
    tag = "div" if "<details" in line else "p"    # a paragraph cannot hold a list that opens
    return (f'<header class="page-head {kind}">{figure}<div class="who"><h1{f' lang="{lang}"' if lang else ""}>{esc(title)}</h1>'
            f'{f"""<{tag} class="byline">{line}</{tag}>""" if line else ""}</div>'
            f'{f"""<div class="about">{about}</div>""" if about else ""}</header>\n')


def reading_time(minutes):
    if minutes >= 90:
        return f"{devnum(int(minutes / 60 + .5))} घण्टा"
    return f"{devnum(max(minutes, 1))} मिनेट"


def work_row(catalogue, work, meta, href, *, summary=False, author=False, extra=""):
    # search.js reads the title as the text that follows .wmeta, and the roman title too.
    facts = catalogue.extras[work["path"]]
    about = (meta.get("summary") or "").strip() if summary else ""
    by = f'<span class="by">{esc(meta["author"]["name"])}</span>' if author else ""
    scan = '<span class="scan" title="PDF उपलब्ध">PDF</span> ' if facts["pdf"] else ""
    return (
        f'<li><a class="row-link" href="{href}"><span class="wmeta">{by}{scan}{reading_time(facts["min"])}</span>'
        f'{esc(meta["title"])}<span class="r">{esc(meta.get("title_roman") or "")}</span>'
        f'{f"""<span class="work-intro">{esc(about)}</span>""" if about else ""}</a>{extra}</li>'
    )


def tile(href, name, count, *, note="", figure="", kind=""):
    """A place to enter: an author, a genre or a metre. The whole tile is the link."""
    return (f'<li><a class="tile{kind and " " + kind}" href="{href}">{figure}<b>{esc(name)}</b>'
            f'{f"""<span class="note">{note}</span>""" if note else ""}<span class="n">{devnum(count)} कृति</span></a></li>')


def book_tile(href, cover, count, *, genre, by=""):
    """A collection as a book: its cover (see covers.py), and below it whose it is and its size."""
    return (f'<li><a class="tile g-{genre}" href="{href}">{cover}'
            f'<span class="n">{f"{esc(by)}<br>" if by else ""}{devnum(count)} कृति</span></a></li>')


def tiles(items, kind):
    return f'<ul class="tiles {kind}">{"".join(items)}</ul>'


def rows(items):
    return f'<ul class="works two">{"".join(items)}</ul>'


def line_rows(items):
    """Rows that each show a line of verse beside the name, one below the other."""
    return f'<ul class="works lines">{"".join(items)}</ul>'


def books(items):
    """Divide works into the books they were printed in, largest first, and the rest.

    A work printed in several books is listed once, in the smallest of them: the
    poet's own volume rather than a later collected edition.
    """
    size = {}
    for work, _ in items:
        for name in work.get("collection") or []:
            size[name] = size.get(name, 0) + 1
    shelves, rest = {}, []
    for item in items:
        names = [name for name in item[0].get("collection") or [] if size[name] >= BOOK_SIZE]
        if names:
            shelves.setdefault(min(names, key=lambda name: (size[name], name)), []).append(item)
        else:
            rest.append(item)
    for name in [name for name, held in shelves.items() if len(held) < BOOK_SIZE]:
        rest += shelves.pop(name)
    rest.sort(key=lambda item: item[1]["title"])
    return sorted(shelves.items(), key=lambda shelf: (-len(shelf[1]), shelf[0])), rest


def split_companions(items):
    """Separate works listed beneath another work (``companion_of``) from the rest.

    ``items`` are (work, meta) pairs; a companion whose host is not among them
    stays a normal entry.
    """
    ids = {work["id"] for work, _ in items}
    hosted = {}
    for work, meta in items:
        if meta.get("companion_of") in ids:
            hosted.setdefault(meta["companion_of"], []).append((work, meta))
    rest = [(work, meta) for work, meta in items
            if not (meta.get("companion_of") in ids)]
    return rest, hosted


def companion_rows(hosted, work, href_for):
    """The second line under a work: its companion in another language."""
    links = []
    for other, meta in hosted.get(work["id"], []):
        lang = meta.get("language") or "und"
        label = "अङ्ग्रेजीमा" if lang == "en" else "अर्को भाषामा"
        links.append(
            f'<a class="companion-row" href="{href_for(other)}">'
            f'<span class="lang-tag">{label}</span> '
            f'<span lang="{esc(lang)}">{esc(meta["title"])}</span></a>'
        )
    return "".join(links)


def book_lists(catalogue, genre, items, href_for):
    """Works of one genre as the books that hold them, each with its contents."""
    listed, hosted = split_companions(sorted(items, key=lambda item: item[1]["title"]))
    shelves, rest = books(listed)

    def contents(held):
        return rows(work_row(catalogue, work, meta, href_for(work), extra=companion_rows(hosted, work, href_for))
                    for work, meta in held)

    parts = [
        f'<div class="book"><h3><a href="../../collections/{catalogue.collection_slugs[title]}/">{esc(title)}</a>'
        f'{f""" <span class="count">{devnum(len(held))}</span>""" if len(held) < len(items) else ""}</h3>{contents(held)}</div>'
        for title, held in shelves
    ]
    if rest:
        label = esc(GENRE.get(genre, (genre,))[0])
        heading = f'<h3>अरू {label} <span class="count">{devnum(len(rest))}</span></h3>' if shelves else ""
        parts.append(f'<div class="book">{heading}{contents(rest)}</div>')
    return "".join(parts), len(parts)


def group(identifier, heading, count, body, *, parts=1, item=(2.6, 1.15)):
    """A headed part of a list. The page index and links from works point to its id."""
    # The height kept for it before it is laid out, in rem, on a phone and on a wide screen.
    phone, wide = (4 + 3.5 * parts + count * height for height in item)
    return (f'<section class="group" id="{identifier}" style="--phone:{phone:.0f}rem;--wide:{wide:.0f}rem">'
            f'<h2>{heading} <span class="count">{devnum(count)}</span></h2>{body}</section>')


def search_field(label):
    return (f'<div class="catalogue-search"><label for="q">{esc(label)}</label>'
            '<input id="q" type="search" placeholder="शीर्षक वा कुनै हरफ, रोमनमा पनि" autocomplete="off" '
            'aria-describedby="hint"><p class="hint" id="hint"></p></div>')


def listing(body, count, *, entries=(), index_label="", search_label="", scope="", before="", aside=False, script=""):
    """A list with the tools its length calls for.

    ``entries`` are the (id, name, count) of its groups, ``scope`` the search.js data
    attribute that limits a search to it, ``before`` what stands above it.
    """
    many = count > MANY_WORKS
    search = search_field(search_label) if many and search_label else ""
    index = ""
    if many and len(entries) > 1:
        links = '<a class="to-search" href="#q">खोज</a>' if search else ""
        links += "".join(f'<a href="#{identifier}">{esc(name)} <span class="count">{devnum(held)}</span></a>'
                         for identifier, name, held in entries)
        index = f'<nav class="section-index" aria-label="{esc(index_label)}">{links}</nav>'
    hits = f'<div id="ft" data-base="../../" {scope}></div>' if search else ""
    return (f'<div class="listing{" aside" if index or aside else ""}">{index}<div class="contents">{search}{before}'
            f'<div class="lists">\n{body}\n{hits}</div></div></div>\n{script if search else ""}')
