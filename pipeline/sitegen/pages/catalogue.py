"""Home, collection and genre browse pages."""

import re
from collections import Counter
from functools import partial
from pathlib import Path

from ..beat import load_beats, verse_line, wave
from ..config import AUTHOR_SHORT, GENRE, HOME_BOOKS, HOME_METRES, HOME_WORKS, SITE_NAME
from ..covers import NOTE, SHELF_NOTE, Covers
from ..introductions import GENRE_INTROS
from ..listing import (book_lists, book_tile, companion_rows, group, listing, page_head, rows,
                       split_companions, tile, tiles, trail, ways, work_row)
from ..prosody_guides import guide_example, load_guides, name_meaning
from ..text import devnum, esc
from .authors import Drawings


def write_catalogue_pages(context, page, assets, catalogue):
    listed = partial(page, surface="catalogue", active="browse")
    covers = Covers(context.root)
    covers.install(context.site)
    write_collections(context.site, listed, assets, catalogue, Drawings(context.root), covers)
    write_genres(context.site, listed, assets, catalogue)
    write_home(context, page, assets, catalogue, Drawings(context.root), covers)


def save(output, html):
    output.mkdir(parents=True, exist_ok=True)
    (output / "index.html").write_text(html, encoding="utf-8")


def author_name(catalogue, author):
    return catalogue.author_info(author, catalogue.by_author[author][0][1])[0]


def by_author(catalogue, items):
    """(author, their items): the heritage first, then the most works."""
    held = {}
    for item in items:
        held.setdefault(catalogue.author_slug(item[0]), []).append(item)
    return sorted(held.items(), key=lambda entry: (
        catalogue.author_rank(entry[0]), -len(entry[1]), catalogue.author_order.index(entry[0])))


def written_by(held):
    return ", ".join(dict.fromkeys(meta["author"]["name"] for _, meta in held))


def book_tiles(catalogue, covers, names, up, *, by=False):
    """Books as tiles. ``up`` leads to the root of the site; ``by`` names the author below the cover,
    where the page does not say it and the name on a small cover is too fine to read."""
    items = []
    for name in names:
        held, slug = catalogue.collections[name], catalogue.collection_slugs[name]
        genres = Counter((meta["genre"] or ["kavita"])[0] for _, meta in held)
        authors = dict.fromkeys(catalogue.author_slug(work) for work, _ in held)
        items.append(book_tile(f"{up}collections/{slug}/", covers.html(slug, name, written_by(held), up), len(held),
                               genre=genres.most_common(1)[0][0],
                               by=", ".join(AUTHOR_SHORT.get(author) or author_name(catalogue, author)
                                            for author in authors) if by else ""))
    return tiles(items, "books")


def genre_tiles(catalogue, base):
    return tiles((tile(f"{base}{genre}/", GENRE.get(genre, (genre,))[0], len(catalogue.by_genre[genre]),
                       note=esc(GENRE_INTROS.get(genre, "")), kind=f"g-{genre}")
                  for genre in catalogue.genres_present), "genres")


BEAT_NOTE = "छन्द भनेको कविताको चाल हो। लामो अक्षरको लहर ठूलो छ, छोटोको सानो।"


def metre_tiles(root, catalogue, metres, base):
    """Each metre by how it moves: a line of verse written in it, and the wave its syllables make."""
    beats, guides = load_beats(root), load_guides(root, catalogue.metres)
    items = []
    for metre in metres:
        example, line = guide_example(metre, guides[metre], catalogue), beats.get(metre, [""])[0]
        author = example and example[0]["author"]
        verse = (f'<span class="verse">{verse_line(guides[metre])} '
                 f'<span class="poet">{esc(AUTHOR_SHORT.get(author["id"]) or author["name"])}</span></span>') if example else ""
        meaning = name_meaning(guides[metre])
        items.append(f'<li><a class="tile" href="{base}{metre}/">{wave(line) if line else ""}{verse}'
                     f'<b>{esc(catalogue.metres[metre]["name"])}</b>{f"<small>{esc(meaning)}</small>" if meaning else ""}'
                     f'<span class="n">{devnum(len(catalogue.by_metre[metre]))} कृति</span></a></li>')
    return tiles(items, "metres")


def write_collections(site, page, assets, catalogue, drawings, covers):
    folder = site / "collections"
    unknown = covers.records.keys() - set(catalogue.collection_slugs.values())
    if unknown:
        raise ValueError(f"assets/covers: no such collection: {', '.join(sorted(unknown))}")
    shelf = {}    # author -> the names of their books
    for name, items in sorted(catalogue.collections.items()):
        for author in dict.fromkeys(catalogue.author_slug(work) for work, _ in items):
            shelf.setdefault(author, []).append(name)
    order = sorted(shelf, key=lambda author: (
        catalogue.author_rank(author), -len(shelf[author]), catalogue.author_order.index(author)))
    count = len(catalogue.collections)
    save(folder, page(
        "सङ्ग्रह — " + SITE_NAME,
        trail(("../", "गृह"))
        + page_head("सङ्ग्रह", facts=(f"{devnum(count)} सङ्ग्रह",),
                    about="<p>पुस्तकका रूपमा छापिएका कविता, गीत, कथा र निबन्धका सङ्ग्रह, लेखकअनुसार। "
                          "सङ्ख्याले यस अभिलेखमा भएका कृति जनाउँछ।"
                          f"{' ' + SHELF_NOTE if covers.records else ''}</p>")
        + ways("../", "collections")
        + listing(
            "\n".join(group(author, f'<a href="../authors/{author}/">{esc(author_name(catalogue, author))}</a>',
                            len(shelf[author]), book_tiles(catalogue, covers, shelf[author], "../"), item=(3.6, 2.8)) for author in order),
            count, index_label="लेखक",
            entries=[(author, author_name(catalogue, author), len(shelf[author])) for author in order]),
        css_depth=1, canon="collections/",
        desc="नेपाली साहित्यका प्रकाशित सङ्ग्रह लेखकअनुसार खोज्नुहोस्। प्रत्येक सङ्ग्रहमा उपलब्ध रचनाको सूची, छोटो परिचय, मूल पाठ र डाउनलोडका विकल्प हेर्नुहोस्।",
    ))
    path = trail(("../../", "गृह"), ("../", "सङ्ग्रह"))
    for alias, names in catalogue.collection_aliases.items():
        save(folder / alias, page(
            " / ".join(names) + " — सङ्ग्रह छान्नुहोस्",
            path + page_head("सङ्ग्रह छान्नुहोस्", about="<p>पढ्न चाहनुभएको भाग छान्नुहोस्।</p>")
            + listing(book_tiles(catalogue, covers, names, "../../"), len(names)),
            css_depth=2, canon=f"collections/{alias}/",
            desc=" र ".join(names) + " का उपलब्ध भाग र तिनका कृतिहरू हेर्नुहोस्। पढ्न चाहनुभएको सङ्ग्रहको भाग छानेर रचनाको सूची र मूल पाठमा जानुहोस्।",
        ))
    for name, items in catalogue.collections.items():
        slug = catalogue.collection_slugs[name]
        save(folder / slug, page(
            f"{name} — सङ्ग्रह",
            path + book_page(catalogue, drawings, covers, name, items, shelf, assets.search_script("../../")),
            css_depth=2, canon=f"collections/{slug}/",
            desc=(f"‘{name}’ सङ्ग्रहका उपलब्ध {devnum(len(items))} कृति पढ्नुहोस्। "
                  "रचनाको परिचय, मूल पाठ र उपलब्ध स्रोत पृष्ठ हेर्नुहोस्; शीर्षक वा पाठभित्र खोज्न सकिन्छ।"),
        ))


def about_book(catalogue, name, items, record):
    """What a book with a drawn cover is, and the line of the author's that the cover rests on."""
    author, identifier = record["from"].split("/")
    title = next(meta["title"] for work, meta in items
                 if (catalogue.author_slug(work), work["id"]) == (author, identifier))
    line = re.sub(r"\s(?=[।॥!?])", "\N{NO-BREAK SPACE}", esc(record["line"])).replace("\n", "<br>")
    return (f'<p>{esc(record["about"])}</p><blockquote class="own-words"><p>{line}</p>'
            f'<cite><a href="../../authors/{author}/{identifier}/">‘{esc(title)}’</a> बाट</cite></blockquote>'
            f'<p class="cover-note">{NOTE}</p>')


def book_page(catalogue, drawings, covers, name, items, shelf, script):
    """One published collection: its author, its contents, and the author's other books."""
    authors = [author for author, _ in by_author(catalogue, items)]
    links = ", ".join(f'<a href="../../authors/{author}/">{esc(author_name(catalogue, author))}</a>' for author in authors)
    slug = catalogue.collection_slugs[name]
    record = covers.records.get(slug)
    figure, about, kind = "", "", "plain"
    if record:
        figure, kind = covers.html(slug, name, written_by(items), "../../"), "drawn"
        figure = figure.replace("<span ", '<span aria-hidden="true" ', 1).replace(' loading="lazy"', "")
        about = about_book(catalogue, name, items, record)
    elif len(authors) == 1:
        figure, kind = drawings.html(authors[0], "../../"), "drawn book"
    genres = {}
    for work, meta in items:
        genres.setdefault((meta["genre"] or ["kavita"])[0], []).append((work, meta))
    lists = []
    for genre in sorted(genres, key=lambda genre: -len(genres[genre])):
        listed, hosted = split_companions(genres[genre])

        def href(work):
            return "../../" + esc(Path(work["path"]).relative_to("archives").as_posix()) + "/"

        body = rows(work_row(catalogue, work, meta, href(work), extra=companion_rows(hosted, work, href))
                    for work, meta in listed)
        lists.append(body if len(genres) == 1 else group(
            genre, f'<a href="../../genres/{genre}/">{esc(GENRE.get(genre, (genre,))[0])}</a>',
            len(genres[genre]), body))
    others = [other for author in authors for other in shelf[author] if other != name]
    return (
        page_head(name, facts=(links, f"यहाँ {devnum(len(items))} कृति"),
                  figure=figure, kind=kind, about=about)
        + listing("\n".join(lists), len(items), search_label=f"यस सङ्ग्रहका {devnum(len(items))} कृतिमा खोज्नुहोस्",
                  scope=f'data-scope-collection="{esc(name)}"', script=script)
        + (f'<section class="more-books"><h2>{esc(", ".join(author_name(catalogue, author) for author in authors))}का अरू सङ्ग्रह</h2>{book_tiles(catalogue, covers, others, "../../")}</section>'
           if others else "")
    )


def write_genres(site, page, assets, catalogue):
    works = len(catalogue.records)
    save(site / "genres", page(
        "विधा — " + SITE_NAME,
        trail(("../", "गृह"))
        + page_head("विधा", facts=(f"{devnum(len(catalogue.genres_present))} विधा", f"{devnum(works)} कृति"))
        + ways("../", "genres") + listing(genre_tiles(catalogue, ""), len(catalogue.genres_present)),
        css_depth=1, canon="genres/",
        desc=(f"नेपाली साहित्यका {devnum(works)} कृति विधाअनुसार खोज्नुहोस्। "
              "कविता, कथा, निबन्ध, नाटक र काव्यका सूचीबाट रुचिको रचना छानेर मूल पाठ नि:शुल्क पढ्नुहोस्।"),
    ))
    for genre in catalogue.genres_present:
        name, english = GENRE.get(genre, (genre, ""))
        items = catalogue.by_genre[genre]
        groups, entries = [], []
        for author, held in by_author(catalogue, items):
            body, parts = book_lists(
                catalogue, genre, held, lambda work, author=author: f'../../authors/{author}/{esc(work["id"])}/')
            groups.append(group(author, f'<a href="../../authors/{author}/">{esc(author_name(catalogue, author))}</a>',
                                len(held), body, parts=parts))
            entries.append((author, author_name(catalogue, author), len(held)))
        intro = GENRE_INTROS.get(genre, "")
        save(site / "genres" / genre, page(
            f"{name} — {SITE_NAME}",
            trail(("../../", "गृह"), ("../", "विधा"))
            + page_head(name, facts=(f'<span lang="en">{esc(english)}</span>', f"{devnum(len(items))} कृति",
                                     f"{devnum(len(entries))} लेखक"),
                        about=f"<p>{esc(intro)}</p>" if intro else "")
            + listing("\n".join(groups), len(items), entries=entries, index_label="लेखक",
                      search_label=f"यस विधाका {devnum(len(items))} कृतिमा खोज्नुहोस्",
                      scope=f'data-scope-genre="{genre}"', script=assets.search_script("../../")),
            css_depth=2, canon=f"genres/{genre}/",
            desc=f"{name} — {intro} यहाँ {devnum(len(items))} कृति पढ्नुहोस्।",
        ))


def write_home(context, page, assets, catalogue, drawings, covers):
    site = context.site

    def author_tiles(authors):
        return tiles((tile(f"authors/{author}/", author_name(catalogue, author), len(catalogue.by_author[author]),
                           figure=drawings.html(author, "", wait=True)) for author in authors), "authors")

    def section(folder, title, body, more="", intro=""):
        """A way into the archive: its heading, tiles, and the way to the rest of it."""
        more = f'<a href="{folder}/">{more}</a>' if more else ""
        intro = f'<p class="genre-intro">{intro}</p>' if intro else ""
        return (f'<section class="home-sec"><header><h2><a href="{folder}/">{title}</a></h2>{more}</header>'
                f'{intro}{body}</section>\n')

    works = {(catalogue.author_slug(work), work["id"]): (work, meta) for work, meta, _ in catalogue.records}
    starts = "".join(
        work_row(catalogue, *works[key], f"authors/{key[0]}/{key[1]}/", summary=True, author=True)
        for key in HOME_WORKS if key in works)
    if starts:
        starts = (f'<section class="starts" aria-labelledby="starts"><h2 id="starts">यहाँबाट सुरु गर्नुहोस्</h2>'
                  f'<ul class="works">{starts}</ul></section>')
    # The heritage first; every other group apart from it, with a word on what it is.
    people = "".join(
        f'<section id="authors-{key}" aria-label="{esc(title)}">{author_tiles(authors)}</section>' if key == "heritage" else
        f'<section class="given" id="authors-{key}" aria-labelledby="given-{key}"><h3 id="given-{key}">{esc(title)}</h3><p>{esc(intro)}</p>{author_tiles(authors)}</section>'
        for key, title, intro, authors in catalogue.author_sections())
    named = {slug: name for name, slug in catalogue.collection_slugs.items() if name in catalogue.collections}
    books = [named[slug] for slug in HOME_BOOKS if slug in named] or sorted(
        catalogue.collections, key=lambda name: (-len(catalogue.collections[name]), name))[:6]
    metres = [metre for metre in HOME_METRES if metre in catalogue.by_metre] or sorted(
        catalogue.by_metre, key=lambda metre: (-len(catalogue.by_metre[metre]), metre))[:6]
    library = starts + section(
        "authors", "लेखक", people, "सबै लेखकको परिचय"
    ) + section("genres", "विधा", genre_tiles(catalogue, "genres/"))
    if books:
        library += section("collections", "सङ्ग्रह", book_tiles(catalogue, covers, books, "", by=True),
                           f"सबै {devnum(len(catalogue.collections))} सङ्ग्रह", SHELF_NOTE if covers.records else "")
    if metres:
        library += section("chhandas", "छन्द", metre_tiles(context.root, catalogue, metres, "chhandas/"),
                           f"सबै {devnum(len(catalogue.by_metre))} छन्द", BEAT_NOTE)
    muna_reader = (
        '<a href="authors/devkota/munamadan/">मुनामदन पढ्नुहोस्</a>'
        if any(work["id"] == "munamadan" for work, *_ in catalogue.by_author.get("devkota", [])) else ""
    )
    home_body = f"""<section class="home-hero" aria-labelledby="home-title">
<h1 class="home-title" id="home-title">नेपाली साहित्य,<span>सबैका लागि।</span></h1>
<p class="home-intro">नेपाली साहित्यका संरक्षित कृतिहरू यहाँ नि:शुल्क पढ्नुहोस्, खोज्नुहोस् र डाउनलोड गर्नुहोस्।</p>
<div class="home-discovery">
<div class="home-search"><label for="q">पढ्न चाहनुभएको कृति खोज्नुहोस्</label><input id="q" type="search" placeholder="शीर्षक, लेखक वा सम्झनुभएको पङ्क्ति" autocomplete="off" aria-describedby="examples hint"></div>
<p class="hint"><span id="examples">रोमनमा पनि: <a href="?q=muna madan">muna madan</a><a href="?q=pagal">pagal</a></span> {muna_reader}</p>
<p class="hint" id="hint"></p>
<ul class="works" id="results" data-base=""></ul>
<div id="ft"></div>
</div>
<a class="library-link" href="#library">अभिलेख हेर्नुहोस् <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v16m-6-6 6 6 6-6"/></svg></a>
</section>
<div class="home-browse" id="library" tabindex="-1">
{library}<p class="statlink"><a href="stats/">अभिलेख एक नजरमा: तथ्याङ्क र रोचक तथ्य</a></p>
</div>
{assets.search_script("")}"""
    (site / "index.html").write_text(
        page(
            SITE_NAME,
            home_body,
            desc=(f"{devnum(len(catalogue.by_author))} लेखकका {devnum(len(catalogue.records))} नेपाली साहित्यिक कृति नि:शुल्क पढ्नुहोस्। "
                  "लेखक, विधा वा सङ्ग्रहअनुसार खोज्नुहोस्; नेपाली वा रोमनमा पाठभित्र पनि खोज्न सकिन्छ।"),
            css_depth=0,
            active="home",
            surface="home",
            canon="",
        ),
        encoding="utf-8",
    )
