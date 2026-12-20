"""Writer profile pages and the writer directory.

Every writer gets a page from work metadata. A writer with a publishable
author.json also gets a portrait, biography, reasons for renown, books, famous works
and sources; each part is left out when the profile does not have it.
"""

import json
import re
import shutil

from ..assets import asset_version
from ..config import GENRE, GENRE_ORDER, SITE_NAME, SITE_URL
from ..text import devnum, esc

AD_MONTHS = ("जनवरी", "फेब्रुअरी", "मार्च", "अप्रिल", "मे", "जुन",
             "जुलाई", "अगस्ट", "सेप्टेम्बर", "अक्टोबर", "नोभेम्बर", "डिसेम्बर")
BS_MONTHS = ("वैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज",
             "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत")

# Order and headings for books that are listed without a card.
BOOK_FORMS = (
    ("mahakavya", "महाकाव्य"), ("khandakavya", "खण्डकाव्य"), ("poetry", "कवितासङ्ग्रह"),
    ("songs", "गीत, गजल र भजन"), ("stories", "कथासङ्ग्रह"), ("novel", "उपन्यास"),
    ("essays", "निबन्ध"), ("drama", "नाटक र एकाङ्की"), ("children", "बालसाहित्य"),
    ("criticism", "समालोचना"), ("history", "इतिहास र जीवनी"), ("other", "अन्य"),
)


def event_date(event):
    """१२ नोभेम्बर १९०९ (वि.सं. १९६६ कात्तिक २७), or the years alone."""
    def parts(value):
        return [int(part) for part in value.split("-")]

    ad = parts(event["ad"])
    text = f"{devnum(ad[2])} {AD_MONTHS[ad[1] - 1]} {devnum(ad[0])}" if len(ad) == 3 else devnum(ad[0])
    if event.get("bs"):
        bs = parts(event["bs"])
        text += f" (वि.सं. {devnum(bs[0])}" + (
            f" {BS_MONTHS[bs[1] - 1]} {devnum(bs[2])})" if len(bs) == 3 else ")")
    return text


class ProfileView:
    """HTML for the optional parts of one writer's page."""

    def __init__(self, profile, image_base, collection_slugs):
        self.profile = profile
        self.image_base = image_base
        self.collection_slugs = collection_slugs
        self.numbers = {source["id"]: number for number, source in enumerate(profile["sources"], 1)}

    def cite(self, item):
        links = " ".join(
            f'<a href="#source-{number}" aria-label="स्रोत {devnum(number)}">[{devnum(number)}]</a>'
            for number in sorted(self.numbers[source] for source in item["sources"])
        )
        return f'<sup class="cite">{links}</sup>'

    def image(self, image, css_class, lazy=False):
        return (
            f'<img class="{css_class}" src="{self.image_base}{image["file"]}?v={image["sha256"][:8]}" '
            f'width="{image["width"]}" height="{image["height"]}" alt="{esc(image["alt"])}"'
            f'{" loading=lazy" if lazy else ""}>'
        )

    def portrait(self):
        image = self.profile.get("portrait")
        if not image:
            if not self.profile.get("biography"):
                return ""
            return (
                '<figure class="writer-portrait"><span class="portrait-missing" aria-hidden="true">'
                f'{esc(initial(self.profile["names"]["ne"]))}</span>'
                '<figcaption>तस्बिर भेटिएको छैन</figcaption></figure>'
            )
        return (
            f'<figure class="writer-portrait">{self.image(image, "portrait")}'
            f'<figcaption>{esc(image["date"])}</figcaption></figure>'
        )

    def life(self):
        rows = ""
        for key, label in (("born", "जन्म"), ("died", "निधन")):
            event = (self.profile.get("life") or {}).get(key)
            if event:
                place = f'<br>{esc(event["place"])}' if event.get("place") else ""
                note = f'<span class="life-note">{esc(event["note"])}</span>' if event.get("note") else ""
                rows += f"<div><dt>{label}</dt><dd>{event_date(event)}{self.cite(event)}{place}{note}</dd></div>"
        return f'<dl class="writer-life">{rows}</dl>' if rows else ""

    def biography(self):
        biography = self.profile.get("biography") or {}
        sections = ""
        # English always follows Nepali.
        for language, heading in (("ne", "जीवनी"), ("en", "Biography")):
            if biography.get(language):
                paragraphs = "".join(
                    f'<p>{esc(paragraph["text"])}{self.cite(paragraph)}</p>'
                    for paragraph in biography[language]
                )
                anchor = "biography" if language == "ne" else "biography-en"
                attribute = "" if language == "ne" else ' lang="en"'
                sections += (f'<section class="writer-bio" id="{anchor}"{attribute}>'
                             f"<h2>{heading}</h2>{paragraphs}</section>")
        return sections

    def recognition(self):
        items = "".join(
            f'<li><b>{esc(item["title"])}</b><p>{esc(item["text"])}{self.cite(item)}</p></li>'
            for item in self.profile.get("recognition") or []
        )
        return (f'<section class="writer-recognition" id="recognition"><h2>किन प्रसिद्ध छन्?</h2><ul>{items}</ul></section>'
                if items else "")

    def book_year(self, book):
        """First publication, marked when it came after the writer's death."""
        year = book.get("first_published") or {}
        text = " / ".join(
            part for part in (
                f'सन् {devnum(year["ad"])}' if year.get("ad") else "",
                f'वि.सं. {devnum(year["bs"])}' if year.get("bs") else "",
            ) if part
        )
        died = (self.profile.get("life") or {}).get("died")
        late = book.get("posthumous") or bool(died and year.get("ad", 0) > int(died["ad"][:4]))
        return " · ".join(part for part in (text, "मरणोपरान्त" if late else "") if part)

    def book_link(self, book):
        href = label = ""
        if book.get("work"):
            href, label = f'{book["work"]}/', "कृति पढ्नुहोस्"
        elif book.get("collection"):
            href = f'../../collections/{self.collection_slugs[book["collection"]]}/'
            label = "सङ्ग्रह हेर्नुहोस्"
        return (f'<a class="book-link" href="{href}" aria-label="{esc(book["title"])} — {label}">{label} →</a>'
                if href else "")

    @staticmethod
    def other_title(item):
        """Roman and English titles under the Nepali one."""
        names = [f'<span lang="{lang}">{esc(item[key])}</span>'
                 for key, lang in (("title_roman", "ne-Latn"), ("title_en", "en")) if item.get(key)]
        return f'<span class="other-title">{" · ".join(names)}</span>' if names else ""

    def books(self):
        """Featured books as cards. Without any, the list of other books stands alone."""
        items = ""
        for book in self.profile.get("books") or []:
            if not book.get("featured"):
                continue
            cover = (
                self.image(book["cover"], "book-cover", lazy=True) if book.get("cover") else
                f'<span class="book-cover book-type" data-form="{book["form"]}" aria-hidden="true">'
                f'<i>{esc(book["kind"])}</i><b>{esc(book["title"])}</b>'
                f'<span>{esc(self.profile["names"]["ne"])}</span></span>'
            )
            lines = "".join(
                f"<span>{esc(line)}</span>" for line in
                (book.get("kind"), self.book_year(book), book.get("publisher"), book.get("edition")) if line
            )
            note = f'<p class="book-note">{esc(book["note"])}</p>' if book.get("note") else ""
            items += (f'<li class="book">{cover}<div class="book-details">'
                      f'<h3 class="book-title">{esc(book["title"])}</h3>{self.other_title(book)}'
                      f'<div class="book-facts">{lines}</div>'
                      f'<p>{esc(book["description"])}{self.cite(book)}</p>{note}{self.book_link(book)}</div></li>')
        made = any(book.get("featured") and not book.get("cover") for book in self.profile.get("books") or [])
        note = ('<p class="genre-intro">मूल आवरण नभेटिएका पुस्तकमा शीर्षक र लेखकको नाम राखी अभिलेखले '
                'बनाएको आवरण देखाइएको छ।</p>' if made else "")
        return ('<section id="books"><h2>प्रमुख प्रकाशित पुस्तकहरू</h2>'
                f'{note}<ul class="book-list">{items}</ul></section>' if items else "")

    def famous_works(self):
        items = ""
        for item in self.profile.get("famous_works") or []:
            title = esc(item["title"])
            if item.get("work"):
                title = f'<a href="{item["work"]}/">{title}</a>'
            items += (f'<li><h3>{title}</h3>{self.other_title(item)}<span class="famous-kind">{esc(item["kind"])}</span>'
                      f'<p>{esc(item["description"])}{self.cite(item)}</p></li>')
        return ('<section id="famous"><h2>प्रसिद्ध कृति तथा कविता</h2>'
                f'<ul class="famous-list">{items}</ul></section>' if items else "")

    def other_books(self):
        groups = {}
        for book in self.profile.get("books") or []:
            if not book.get("featured"):
                groups.setdefault(book["form"], []).append(book)
        if not groups:
            return ""
        sections = ""
        for form, label in BOOK_FORMS:
            items = ""
            for book in groups.get(form, []):
                facts = " · ".join(part for part in (
                    book.get("kind"), self.book_year(book), book.get("publisher")) if part)
                note = f'<span class="book-note">{esc(book["note"])}</span>' if book.get("note") else ""
                items += (f'<li><b>{esc(book["title"])}</b>{self.cite(book)}'
                          f'{f"<span>{esc(facts)}</span>" if facts else ""}{note}{self.book_link(book)}</li>')
            if items:
                sections += f'<div class="other-group"><h3>{label}</h3><ul>{items}</ul></div>'
        return ('<section id="other-books"><h2>अन्य प्रकाशित कृतिहरू</h2>'
                '<p class="genre-intro">स्रोतमा भेटिएका अरू पुस्तक। यो सूची पूर्ण नहुन सक्छ; '
                'वर्ष वा प्रकाशक पुष्टि नभएको ठाउँमा दिइएको छैन।</p>'
                f'<div class="other-books">{sections}</div></section>')

    def sources(self):
        # Plain text: profile pages do not send readers to other sites. The
        # addresses stay in author.json for reviewers.
        items = ""
        for number, source in enumerate(self.profile["sources"], 1):
            items += (f'<li id="source-{number}" lang="{source.get("lang", "en")}">'
                      f'{esc(source["citation"])}</li>')
        items = f"<ol>{items}</ol>" if items else ""
        credits = ""
        images = [(self.profile["names"]["ne"], self.profile.get("portrait"))]
        images += [(book["title"], book.get("cover")) for book in self.profile.get("books") or []]
        for label, image in images:
            if not image:
                continue
            credits += (
                f'<li><b>{esc(label)}</b> — {esc(image["credit"])}। {esc(image["date"])}। '
                f'सर्जक: {esc(image["creator"] or "अज्ञात")}। {esc(image["rights"]["label"])}</li>'
            )
        if credits:
            credits = f'<h3>तस्बिर</h3><ul>{credits}</ul>'
        if not items and not credits:
            return ""
        return f'<section class="writer-sources" id="sources"><h2>स्रोत</h2>{items}{credits}</section>'

    def jump_links(self, work_count):
        biography = self.profile.get("biography") or {}
        books = self.profile.get("books") or []
        links = [
            ("#biography", "जीवनी", biography.get("ne")),
            ("#biography-en", '<span lang="en">Biography</span>', biography.get("en")),
            ("#recognition", "प्रसिद्धि", self.profile.get("recognition")),
            ("#books", "प्रमुख पुस्तक", any(book.get("featured") for book in books)),
            ("#famous", "प्रसिद्ध कृति", self.profile.get("famous_works")),
            ("#other-books", "अन्य पुस्तक", any(not book.get("featured") for book in books)),
            ("#works", f"सम्पूर्ण कृति ({devnum(work_count)})", True),
            ("#sources", "स्रोत", self.profile["sources"] or self.profile.get("portrait")),
        ]
        return ('<nav class="section-index" aria-label="यस पृष्ठमा">'
                + "".join(f'<a href="{href}">{label}</a>' for href, label, shown in links if shown) + "</nav>")

    def linked_data(self, url, images_url):
        names, life = self.profile["names"], self.profile.get("life") or {}
        data = {"@context": "https://schema.org", "@type": "Person", "name": names["ne"], "url": url}
        alternates = [name for name in [names.get("roman"), *names.get("also", [])] if name]
        if alternates:
            data["alternateName"] = alternates
        for key, name in (("born", "birthDate"), ("died", "deathDate")):
            if life.get(key):
                data[name] = life[key]["ad"]
        if self.profile.get("portrait"):
            data["image"] = images_url + self.profile["portrait"]["file"]
        text = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
        return f'<script type="application/ld+json">{text}</script>\n'


def initial(name):
    """The first written letter of a name, with its vowel sign: भी for भीमनिधि."""
    return re.match(r"(?:.्)*.[\u0900-\u0903\u093a-\u094c]*", name)[0]


def copy_profile_images(context, author, profile):
    images = [profile.get("portrait"), *(book.get("cover") for book in profile.get("books") or [])]
    for image in filter(None, images):
        output = context.site / "images" / "authors" / author
        output.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(context.archives / "authors" / author / image["file"], output / image["file"])


def author_list_item(catalogue, author, base, directory=False):
    name, roman, _ = catalogue.author_info(
        author, catalogue.by_author[author][0][1]
    )
    attributes = thumbnail = ""
    if directory:
        profile = catalogue.profiles.get(author) or {}
        names = [name, roman, author.replace("_", " "), *profile.get("names", {}).get("also", [])]
        attributes = f' data-names="{esc(" ".join(names))}"'
        image = profile.get("portrait")
        # Decorative: the name beside it already identifies the writer.
        thumbnail = (
            f'<img class="author-thumb" src="{base}images/authors/{author}/{image["file"]}?v={image["sha256"][:8]}" '
            f'width="{image["width"]}" height="{image["height"]}" alt="" loading="lazy">'
            if image else
            f'<span class="author-thumb portrait-missing" aria-hidden="true">{esc(initial(name))}</span>'
        )
    link_class = "row-link has-portrait" if thumbnail else "row-link"
    return (
        f'<li{attributes}><a class="{link_class}" href="{base}authors/{author}/">{thumbnail}<span class="author-name">{esc(name)}</span>'
        f'<span class="r">{esc(roman)}</span>'
        f'<span class="author-count">{devnum(len(catalogue.by_author[author]))} कृति</span></a></li>'
    )


def author_sections(catalogue, base, heading_level=2, directory=False):
    return "".join(
        f'<section class="home-sec author-section" id="authors-{key}" '
        f'aria-labelledby="authors-{key}-title">'
        f'<h{heading_level} id="authors-{key}-title">{esc(title)}</h{heading_level}>'
        f'<p class="genre-intro">{esc(intro)}</p><ul class="works">'
        + "".join(author_list_item(catalogue, author, base, directory) for author in authors)
        + '</ul></section>'
        for key, title, intro, authors in catalogue.author_sections()
    )

def write_author_pages(context, page, assets, catalogue):
    site = context.site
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
            items = sorted(
                by_genre[genre], key=lambda item: item[1]["title"]
            )
            genre_name, genre_english = GENRE.get(genre, (genre, ""))
            list_items = "".join(
                catalogue.work_list_item(
                    work, meta, f'{esc(work["id"])}/'
                )
                for work, meta in items
            )
            groups.append(
                f'<div class="group" id="{genre}"><h2>'
                f'<a href="../../genres/{genre}/">{esc(genre_name)}</a> '
                f'<span class="count">{genre_english} · {len(items)}</span></h2>'
                f'<ul class="works">{list_items}</ul></div>'
            )
        contribution_note = (
            '<p class="genre-intro">स्रष्टाको योगदान — यस अभिलेखमा रहेका आफ्ना '
            'कृति लेखकले सार्वजनिक डोमेनमा समर्पित गर्नुभएको छ।</p>'
            if catalogue.author_groups.get(author) == "contributions"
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
        profile = catalogue.profiles.get(author)
        portrait = life = story = sources = extra_head = ""
        if profile:
            view = ProfileView(
                profile, f"../../images/authors/{author}/",
                catalogue.collection_slugs,
            )
            copy_profile_images(context, author, profile)
            portrait, life, sources = view.portrait(), view.life(), view.sources()
            story = view.jump_links(len(author_records)) + view.biography()
            story += view.recognition() + view.books() + view.famous_works() + view.other_books()
            extra_head = view.linked_data(
                f"{SITE_URL}authors/{author}/", f"{SITE_URL}images/authors/{author}/"
            )
        works_heading = (
            '<h2 id="works">सम्पूर्ण साहित्यिक योगदान</h2>'
            f'<p class="genre-intro">अभिलेखमा उपलब्ध {devnum(len(author_records))} कृति, विधाअनुसार।</p>'
        )
        heading_class = "page-heading writer-heading" if portrait else "page-heading"
        body = f"""<nav class="crumb" aria-label="पढाइको बाटो"><a href="../../">गृह</a><span aria-hidden="true">/</span><a href="../">लेखकहरू</a></nav>
<header class="{heading_class}">
{portrait}<h1>{esc(author_name)}</h1>
<p class="byline">{esc(author_roman)}{' · ' + author_dates if author_dates else ''}</p>
<p class="lead">{devnum(len(author_records))} कृति</p>
{contribution_note}{life}
</header>
{story}{works_heading}<div class="catalogue-search"><label for="q">{esc(author_name)}का कृतिभित्र खोज्नुहोस्</label><input id="q" type="search" placeholder="शीर्षक वा पाठ (रोमनमा पनि)" autocomplete="off" aria-describedby="hint"></div>
<p class="hint" id="hint"></p>
<div id="ft" data-base="../../" data-scope-author="{esc(author_name)}"></div>
{selected_works}
<nav class="section-index" aria-label="लेखकका विधा">{toc}</nav>
{f'<details class="collection-index"><summary>सङ्ग्रहअनुसार हेर्नुहोस्</summary><p>{collection_links}</p></details>' if collection_links else ''}
{''.join(groups)}{sources}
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
                extra_head=extra_head,
            ),
            encoding="utf-8",
        )

    script = (context.root / "assets" / "site" / "authors.js").read_text(encoding="utf-8")
    (site / "authors.js").write_text(script, encoding="utf-8")
    authors_body = (
        f'<nav class="crumb"><a href="../">← {esc(SITE_NAME)}</a></nav>'
        f'<h1>लेखकहरू</h1><p class="lead">{len(catalogue.by_author)} लेखक · '
        f'{len(catalogue.records)} कृति।</p>'
        # Shown by authors.js; without it the full list is simply there.
        + '<div class="catalogue-search" id="author-filter" hidden><label for="q">लेखकको नाम खोज्नुहोस्</label>'
        '<input id="q" type="search" placeholder="नेपाली वा रोमनमा" autocomplete="off" aria-describedby="author-hint">'
        '<p class="hint" id="author-hint" role="status"></p></div>'
        + author_sections(catalogue, "../", directory=True)
        + f'<script src="../authors.js?v={asset_version(script)}" defer></script>'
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
