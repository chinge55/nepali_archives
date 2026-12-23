"""Home, collection, genre, and author browse pages."""

from functools import partial
from pathlib import Path

from ..config import AUTHOR_GROUPS, GENRE, GENRE_ORDER, SITE_NAME
from ..introductions import GENRE_INTROS
from ..text import devnum, esc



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
    rows = []
    for other, meta in hosted.get(work["id"], []):
        lang = meta.get("language") or "und"
        label = "अङ्ग्रेजीमा" if lang == "en" else "अर्को भाषामा"
        rows.append(
            f'<a class="companion-row" href="{href_for(other)}">'
            f'<span class="lang-tag">{label}</span> '
            f'<span lang="{esc(lang)}">{esc(meta["title"])}</span></a>'
        )
    return "".join(rows)

def write_catalogue_pages(context, page, assets, catalogue):
    page = partial(page, surface="catalogue")
    site = context.site

    collection_dir = site / "collections"
    collection_dir.mkdir(parents=True, exist_ok=True)

    def collection_cards(entries, base):
        cards = []
        for collection, items in entries:
            authors = list(dict.fromkeys(meta["author"]["name"] for _, meta in items))
            cards.append(
                f'<a class="card" href="{base}{catalogue.collection_slugs[collection]}/">'
                f'<b>{esc(collection)}</b><span class="en">{esc(" · ".join(authors))}</span>'
                f'<span class="n">{devnum(len(items))} कृति</span></a>'
            )
        return '<div class="shelf">' + "".join(cards) + '</div>'

    collection_groups = []
    for author in catalogue.author_order:
        entries = sorted(
            (name, items) for name, items in catalogue.collections.items()
            if any(catalogue.author_slug(work) == author for work, _ in items)
        )
        if entries:
            name = catalogue.author_info(author, catalogue.by_author[author][0][1])[0]
            collection_groups.append(
                f'<section><h2><a href="../authors/{author}/">{esc(name)}</a></h2>'
                + collection_cards(entries, "") + '</section>'
            )
    collections_body = (
        f'<nav class="crumb"><a href="../">← {esc(SITE_NAME)}</a></nav>'
        '<h1>सङ्ग्रह</h1><p class="genre-intro">प्रकाशित सङ्ग्रहभित्रका कविता, गीत र निबन्धलाई छुट्टाछुट्टै पढ्नुहोस्।</p>'
        f'<p class="lead">{devnum(len(catalogue.collections))} सङ्ग्रह। तलका सङ्ख्या यहाँ उपलब्ध कृतिका हुन्।</p>'
        + "".join(collection_groups)
    )
    (collection_dir / "index.html").write_text(
        page("सङ्ग्रह — " + SITE_NAME, collections_body, css_depth=1, active="works",
             desc="नेपाली साहित्यका प्रकाशित सङ्ग्रह लेखकअनुसार खोज्नुहोस्। प्रत्येक सङ्ग्रहमा उपलब्ध रचनाको सूची, छोटो परिचय, मूल पाठ र डाउनलोडका विकल्प हेर्नुहोस्।", canon="collections/"),
        encoding="utf-8",
    )
    for alias, names in catalogue.collection_aliases.items():
        output = collection_dir / alias
        output.mkdir(parents=True, exist_ok=True)
        body = ('<nav class="crumb"><a href="../">← सङ्ग्रह</a></nav>'
                '<h1>सङ्ग्रह छान्नुहोस्</h1><p class="genre-intro">पढ्न चाहनुभएको भाग छान्नुहोस्।</p>'
                + collection_cards([(name, catalogue.collections[name]) for name in names], "../"))
        (output / "index.html").write_text(
            page(" / ".join(names) + " — सङ्ग्रह छान्नुहोस्", body, css_depth=2,
                 desc=" र ".join(names) + " का उपलब्ध भाग र तिनका कृतिहरू हेर्नुहोस्। पढ्न चाहनुभएको सङ्ग्रहको भाग छानेर रचनाको सूची र मूल पाठमा जानुहोस्।",
                 active="works", canon=f"collections/{alias}/"), encoding="utf-8",
        )

    for collection, items in catalogue.collections.items():
        output = collection_dir / catalogue.collection_slugs[collection]
        output.mkdir(parents=True, exist_ok=True)
        list_items = "".join(
            catalogue.work_list_item(
                work,
                meta,
                (
                    "../../"
                    + esc(
                        Path(work["path"])
                        .relative_to("archives")
                        .as_posix()
                    )
                    + "/"
                ),
                chip=True,
            )
            for work, meta in items
        )
        body = (
            f'<nav class="crumb"><a href="../">← सङ्ग्रह</a></nav>'
            f'<h1>{esc(collection)}</h1><p class="genre-intro">यस सङ्ग्रहबाट अभिलेखमा उपलब्ध {devnum(len(items))} कृति छुट्टाछुट्टै पढ्नुहोस्।</p>'
            '<div class="catalogue-search"><label for="q">यस सङ्ग्रहभित्र खोज्नुहोस्</label><input id="q" type="search" placeholder="शीर्षक वा पाठ (रोमनमा पनि)" '
            'autocomplete="off" aria-describedby="hint"></div><p class="hint" id="hint"></p>'
            f'<div id="ft" data-base="../../" data-scope-collection="{esc(collection)}"></div>'
            f'<ul class="works">{list_items}</ul>'
            f'<script src="../../search.js?v={assets.search_version}" defer></script>'
        )
        (output / "index.html").write_text(
            page(
                f"{collection} — सङ्ग्रह",
                body,
                css_depth=2,
                active="works",
                desc=(f"‘{collection}’ सङ्ग्रहका उपलब्ध {devnum(len(items))} कृति पढ्नुहोस्। "
                      "रचनाको परिचय, मूल पाठ र उपलब्ध स्रोत पृष्ठ हेर्नुहोस्; शीर्षक वा पाठभित्र खोज्न सकिन्छ।"),
                canon=(
                    f"collections/{catalogue.collection_slugs[collection]}/"
                ),
            ),
            encoding="utf-8",
        )

    for genre in catalogue.genres_present:
        genre_name, genre_english = GENRE.get(genre, (genre, ""))
        genre_items = catalogue.by_genre[genre]
        groups = []
        for author in catalogue.author_order:
            author_items = sorted(
                (
                    item
                    for item in genre_items
                    if catalogue.author_slug(item[0]) == author
                ),
                key=lambda item: item[1]["title"],
            )
            if not author_items:
                continue
            author_name = catalogue.author_info(
                author, author_items[0][1]
            )[0]
            author_items, hosted = split_companions(author_items)
            list_items = "".join(
                catalogue.work_list_item(
                    work,
                    meta,
                    f'../../authors/{author}/{esc(work["id"])}/',
                    extra_html=companion_rows(
                        hosted, work, lambda other, a=author: f'../../authors/{a}/{esc(other["id"])}/'),
                )
                for work, meta in author_items
            )
            groups.append(
                f'<div class="group" style="--n:{len(author_items)}"><h2><a href="../../authors/{author}/">'
                f"{esc(author_name)}</a> "
                f'<span class="count">{len(author_items)}</span></h2>'
                f'<ul class="works">{list_items}</ul></div>'
            )
        body = (
            f'<nav class="crumb"><a href="../../">← {esc(SITE_NAME)}</a></nav>'
            f'<h1>{esc(genre_name)}</h1><p class="byline">{esc(genre_english)}</p>'
            f'<p class="genre-intro">{esc(GENRE_INTROS.get(genre, ""))}</p>'
            f'<p class="lead">{devnum(len(genre_items))} कृति।</p>'
            f'<div class="catalogue-search"><label for="q">{esc(genre_name)}भित्र खोज्नुहोस्</label><input id="q" type="search" placeholder="शीर्षक वा पाठ (रोमनमा पनि)" '
            'autocomplete="off" aria-describedby="hint"></div><p class="hint" id="hint"></p>'
            f'<div id="ft" data-base="../../" data-scope-genre="{genre}"></div>'
            f'{"".join(groups)}'
            f'<script src="../../search.js?v={assets.search_version}" defer></script>'
        )
        output = site / "genres" / genre
        output.mkdir(parents=True, exist_ok=True)
        (output / "index.html").write_text(
            page(
                f"{genre_name} — {SITE_NAME}",
                body,
                css_depth=2,
                active="works",
                desc=(
                    f"{genre_name} — {GENRE_INTROS.get(genre, '')} "
                    f"यहाँ {devnum(len(genre_items))} कृति पढ्नुहोस्।"
                ),
                canon=f"genres/{genre}/",
            ),
            encoding="utf-8",
        )

    genres_body = (
        f'<nav class="crumb"><a href="../">← {esc(SITE_NAME)}</a></nav>'
        f'<h1>विधा</h1><p class="lead">{devnum(len(catalogue.genres_present))} विधा · '
        f"{devnum(len(catalogue.records))} कृति।</p>"
        + catalogue.genre_cards("../")
    )
    (site / "genres").mkdir(parents=True, exist_ok=True)
    (site / "genres" / "index.html").write_text(
        page(
            "विधा — " + SITE_NAME,
            genres_body,
            css_depth=1,
            active="works",
            desc=(
                f"नेपाली साहित्यका {devnum(len(catalogue.records))} कृति विधाअनुसार खोज्नुहोस्। "
                "कविता, कथा, निबन्ध, नाटक र काव्यका सूचीबाट रुचिको रचना छानेर मूल पाठ नि:शुल्क पढ्नुहोस्।"
            ),
            canon="genres/",
        ),
        encoding="utf-8",
    )

    devkota_titles = {
        work["id"]: meta["title"]
        for work, meta, _ in catalogue.by_author.get("devkota", [])
    }
    for author in catalogue.author_order:
        author_records = catalogue.by_author[author]
        author_name, author_roman, author_dates = catalogue.author_info(
            author, author_records[0][1]
        )
        by_genre = {}
        for work, meta, _ in author_records:
            genre = meta["genre"][0] if meta["genre"] else "kavita"
            by_genre.setdefault(genre, []).append((work, meta))
        present = [
            genre
            for genre in GENRE_ORDER
            + [key for key in by_genre if key not in GENRE_ORDER]
            if by_genre.get(genre)
        ]
        toc = " ".join(
            f'<a href="#{genre}">{esc(GENRE.get(genre, (genre, ""))[0])} '
            f'<span class="count">{len(by_genre[genre])}</span></a>'
            for genre in present
        )
        author_collections = [
            collection
            for collection in sorted(
                catalogue.collections,
                key=lambda item: -len(catalogue.collections[item]),
            )
            if any(
                catalogue.author_slug(work) == author
                for work, _ in catalogue.collections[collection]
            )
        ]
        collection_links = " · ".join(
            f'<a href="../../collections/{catalogue.collection_slugs[collection]}/">'
            f"{esc(collection)}</a>"
            for collection in author_collections
        )
        groups = []
        for genre in present:
            items, hosted = split_companions(sorted(
                by_genre[genre], key=lambda item: item[1]["title"]
            ))
            genre_name, genre_english = GENRE.get(genre, (genre, ""))
            list_items = "".join(
                catalogue.work_list_item(
                    work, meta, f'{esc(work["id"])}/',
                    extra_html=companion_rows(hosted, work, lambda other: f'{esc(other["id"])}/'),
                )
                for work, meta in items
            )
            groups.append(
                f'<div class="group" id="{genre}" style="--n:{len(items)}"><h2>'
                f'<a href="../../genres/{genre}/">{esc(genre_name)}</a> '
                f'<span class="count">{genre_english} · {len(items)}</span></h2>'
                f'<ul class="works">{list_items}</ul></div>'
            )
        contribution_note = (
            '<p class="genre-intro">स्रष्टाको योगदान — यस अभिलेखमा रहेका आफ्ना '
            'कृति लेखकले सार्वजनिक डोमेनमा समर्पित गर्नुभएको छ।</p>'
            if AUTHOR_GROUPS.get(author) == "contributions"
            and all(meta.get("rights", {}).get("status") == "public-domain"
                    and meta["rights"].get("public_domain_basis") == "author-dedication"
                    for _, meta, _ in author_records)
            else ""
        )
        page_title = f"{author_name} — कृतिहरू"
        selected_works = ""
        if author == "devkota":
            page_title = f"{author_name}का कृतिहरू"
            links = " ".join(
                f'<a href="{slug}/">{esc(devkota_titles[slug])}</a>'
                for slug in ("munamadan", "pagal", "shakuntala")
                if slug in devkota_titles
            )
            if links:
                selected_works = f'<nav class="hint" aria-label="चयनित कृति">चयनित कृति: {links}</nav>'
        body = f"""<nav class="crumb" aria-label="पढाइको बाटो"><a href="../../">गृह</a><span aria-hidden="true">/</span><a href="../">लेखकहरू</a></nav>
<header class="page-heading">
<h1>{esc(author_name)}</h1>
<p class="byline">{esc(author_roman)}{' · ' + author_dates if author_dates else ''}</p>
<p class="lead">{devnum(len(author_records))} कृति</p>
{contribution_note}
</header>
<div class="catalogue-search"><label for="q">{esc(author_name)}का कृतिभित्र खोज्नुहोस्</label><input id="q" type="search" placeholder="शीर्षक वा पाठ (रोमनमा पनि)" autocomplete="off" aria-describedby="hint"></div>
<p class="hint" id="hint"></p>
<div id="ft" data-base="../../" data-scope-author="{esc(author_name)}"></div>
{selected_works}
<nav class="section-index" aria-label="लेखकका विधा">{toc}</nav>
{f'<details class="collection-index"><summary>सङ्ग्रहअनुसार हेर्नुहोस्</summary><p>{collection_links}</p></details>' if collection_links else ''}
{''.join(groups)}
<script src="../../search.js?v={assets.search_version}" defer></script>"""
        output = site / "authors" / author
        output.mkdir(parents=True, exist_ok=True)
        (output / "index.html").write_text(
            page(
                page_title,
                body,
                css_depth=2,
                active="works",
                desc=(f"{author_name}का {devnum(len(author_records))} कृति नि:शुल्क पढ्नुहोस्। "
                      "शीर्षक वा पाठभित्र खोज्नुहोस् र उपलब्ध मूल पाठ, PDF तथा EPUB डाउनलोड गर्नुहोस्।"),
                canon=f"authors/{author}/",
            ),
            encoding="utf-8",
        )

    def author_list_item(author, base):
        name, roman, _ = catalogue.author_info(
            author, catalogue.by_author[author][0][1]
        )
        return (
            f'<li><a class="row-link" href="{base}authors/{author}/"><span class="author-name">{esc(name)}</span>'
            f'<span class="r">{esc(roman)}</span>'
            f'<span class="author-count">{devnum(len(catalogue.by_author[author]))} कृति</span></a></li>'
        )

    def author_sections(base, heading_level=2):
        return "".join(
            f'<section class="home-sec author-section" id="authors-{key}" '
            f'aria-labelledby="authors-{key}-title">'
            f'<h{heading_level} id="authors-{key}-title">{esc(title)}</h{heading_level}>'
            f'<p class="genre-intro">{esc(intro)}</p><ul class="works">'
            + "".join(author_list_item(author, base) for author in authors)
            + '</ul></section>'
            for key, title, intro, authors in catalogue.author_sections()
        )

    authors_body = (
        f'<nav class="crumb"><a href="../">← {esc(SITE_NAME)}</a></nav>'
        f'<h1>लेखकहरू</h1><p class="lead">{len(catalogue.by_author)} लेखक · '
        f'{len(catalogue.records)} कृति।</p>'
        + author_sections("../")
    )
    (site / "authors").mkdir(parents=True, exist_ok=True)
    (site / "authors" / "index.html").write_text(
        page(
            "लेखकहरू — " + SITE_NAME,
            authors_body,
            css_depth=1,
            active="works",
            desc=(
                f"{devnum(len(catalogue.by_author))} लेखकका {devnum(len(catalogue.records))} नेपाली साहित्यिक कृति खोज्नुहोस्। "
                "लेखक छानेर रचनाको सूची, छोटो परिचय, मूल पाठ र उपलब्ध डाउनलोड हेर्नुहोस्।"
            ),
            canon="authors/",
        ),
        encoding="utf-8",
    )

    muna_reader = (
        '<a href="authors/devkota/munamadan/">मुना मदन पढ्नुहोस्</a>'
        if "munamadan" in devkota_titles else ""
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
<div class="library-heading"><h2>लेखकहरू</h2><p>{devnum(len(catalogue.by_author))} लेखक · {devnum(len(catalogue.records))} कृति</p></div>
<nav class="browse-links" aria-label="कृति खोज्ने तरिका"><a href="authors/">लेखकअनुसार</a><a href="genres/">विधाअनुसार</a><a href="collections/">सङ्ग्रहअनुसार</a><a href="chhandas/">छन्दअनुसार</a></nav>
{author_sections("", heading_level=3)}
<div class="home-sec"><h2><a href="genres/">विधा</a></h2>{catalogue.genre_cards("")}</div>
<div class="home-sec"><h2><a href="collections/">सङ्ग्रह</a></h2>
{collection_cards(sorted(catalogue.collections.items(), key=lambda item: (-len(item[1]), item[0]))[:6], "collections/")}
<p><a href="collections/">सबै {devnum(len(catalogue.collections))} सङ्ग्रह हेर्नुहोस् →</a></p></div>
<p class="statlink"><a href="stats/">अभिलेख एक नजरमा — तथ्याङ्क र रोचक तथ्य →</a></p>
</div>
<script src="search.js?v={assets.search_version}" defer></script>"""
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
