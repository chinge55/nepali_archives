"""Reading pages, long-work sections, downloads, and PDF entry points."""

from collections import Counter
import json
from pathlib import Path
import re
import shutil
from urllib.parse import quote

from ..adults import AdultGate, closed_chapters, offers_files, without_files
from ..config import CONTACT, GENRE, PROSE_GENRES, SITE_URL
from ..introductions import work_intro
from ..listing import page_head, reading_time, trail
from ..text import devnum, esc, reader_sections, work_html
from .pdf_reader import write_pdf_reader
from .pdf_choices import edition_display_label, pdf_editions
from .prosody import passage_notes, prosody_badge
from prosody import annotation_anchors, published_metres, text_digest
from devanagari_slug import romanize


DEVANAGARI_WORD = re.compile(r"[ऀ-ॣ०-ॿ]+")


# Each group links in both directions. Excerpts retain the spelling in the archive.
RELATED_GROUPS = {
    "devkota": (
        {
            "kala_r_jiban": "कला भनेको सिर्जनात्मक कल्पनाद्वारा सत्यको सुन्दर प्रकाशन हो ।",
            "kalpana": "म त्यही भित्री आँखालाई कल्पना भन्दछु ।",
            "akar_r_abhipray": "विश्वमा आकारमा अन्धोपन देखिंदैन ।",
            "lekhne_bani": "तर मानव-आत्माको धुन अनौठो छ ।",
        },
        {
            "juba": "खेलको मुख्य आत्मा नै सजीव उत्साह हो ।",
            "paisa": "पैसा छ क्या चमकदार र मोलवाला",
            "pap_ko_gunaso": "‘पाप’ हो है नाम मेरो !",
        },
        {
            "guru_gyaanasinh": "गुरुमुताविकको चेलो यौटा न यौटा जरूर हुन्छ ।",
            "sadhuko_mahatmya": "जटाभन्दा हामीलाई टोप सुहाउँछ र लट्टामा शोभा छैन ।",
            "gadha_buddhiman_ki_guru": "बुद्धिमत्तामा दावा राख्न चाहनेहरू वास्तवमा बुद्धिमान् छन् त ?",
        },
        {
            "shishili_aphno_bihe_aphai_garchhin": "उसलाई घर नै रंगमंचजस्तै लाग्यो ।",
            "champa": "कोठा थियो पैसावाल मध्यवर्गीय ।",
            "naranari": "‘नर-नारी’ यी दुई शब्दमा एक विश्व छ ।",
        },
    ),
}


LANGUAGE_NAMES = {"en": ("अङ्ग्रेजी", "अङ्ग्रेजीमा")}


def language_attribute(meta):
    """Mark a non-Devanagari work's own text with its language; site chrome stays Nepali."""
    if meta.get("script", "Devanagari") == "Devanagari":
        return ""
    return f' lang="{esc(meta.get("language") or "und")}"'


def companion_note(meta, other, other_slug, genre_name):
    """One line linking an author's work with their own version in another language."""
    href = f'../{esc(other_slug)}/'
    if meta.get("companion_of"):
        return (f'<p class="companion">नेपाली {esc(genre_name)}: '
                f'<a href="{href}">{esc(other["title"])}</a></p>')
    language = LANGUAGE_NAMES.get(other.get("language"), ("अर्को भाषा", ""))[0]
    return (f'<p class="companion">{esc(meta["author"]["name"])}को {language} {esc(genre_name)}: '
            f'<a href="{href}"{language_attribute(other)}>{esc(other["title"])}</a></p>')


def report_line(title, route):
    """Below a text: where to tell us of a mistake. The letter already names the page, so the reader only adds the line."""
    subject, body = f"गल्ती: {title}", f"{SITE_URL}{route}\r\n\r\nगल्ती भएको हरफ:\r\n\r\nहुनुपर्ने:\r\n"
    letter = f"mailto:{CONTACT}?subject={quote(subject)}&body={quote(body)}"
    return f'<p class="report">गल्ती देख्नुभयो? <a href="{esc(letter)}">{CONTACT}</a> मा लेख्नुहोस्।</p>'


def related_work_link(slug, meta, text, excerpt):
    """Use the destination's genre and quote only text still present in the work."""
    key = esc(slug)
    label = f"related-title-{key}"
    genre_html = ""
    if meta["genre"]:
        genre = meta["genre"][0]
        label += f" related-genre-{key}"
        genre_html = (f'<span class="reading-genre" id="related-genre-{key}">'
                      f'{esc(GENRE.get(genre, (genre, ""))[0])}</span>')
    description = quote = ""
    if excerpt in text:
        description = f' aria-describedby="related-excerpt-{key}"'
        quote = f'<q class="reading-excerpt" id="related-excerpt-{key}">{esc(excerpt)}</q>'
    return (
        f'<a class="reading-entry" href="../{key}/" aria-labelledby="{label}"{description}>'
        f'{genre_html}<span class="reading-title" id="related-title-{key}">{esc(meta["title"])}</span>'
        f'{quote}</a>'
    )


def related_navigation(author_slug, author_records):
    records = {work["id"]: (meta, text) for work, meta, text in author_records}
    positions = {slug: index for index, slug in enumerate(records)}
    navigation = {}
    for group in RELATED_GROUPS.get(author_slug, ()):
        cards = {slug: related_work_link(slug, *records[slug], excerpt)
                 for slug, excerpt in group.items() if slug in records}
        for current in cards:
            # Neighbours already have previous/next links.
            links = "".join(card for slug, card in cards.items()
                            if abs(positions[slug] - positions[current]) > 1)
            if links:
                navigation[current] = (
                    '<nav class="related-works" aria-labelledby="related-heading">'
                    '<h2 id="related-heading">सम्बन्धित कृतिहरू</h2>'
                    f'<div class="reading-list">{links}</div></nav>'
                )
    return navigation


def write_work_pages(context, page, assets, catalogue):
    search_rows = []
    word_counts = Counter()
    gate = AdultGate(context.root)
    gate.install(context.site)
    for author_slug, author_records in catalogue.by_author.items():
        author_name = catalogue.author_info(
            author_slug, author_records[0][1]
        )[0]
        related = related_navigation(author_slug, author_records)
        by_id = {work["id"]: meta for work, meta, _ in author_records}
        companions = {}
        for work, meta, _ in author_records:
            if meta.get("companion_of") in by_id:
                companions.setdefault(meta["companion_of"], []).append(work["id"])
                companions.setdefault(work["id"], []).append(meta["companion_of"])
        for index, (work, meta, text) in enumerate(author_records):
            adults = bool(meta.get("adults_only"))
            if adults and not meta.get("notice"):
                raise ValueError(f"{work['path']}: a work for adults needs a notice")
            closed = closed_chapters(meta, text)
            files_offered = offers_files(meta)
            if not files_offered:
                meta = without_files(meta)
            if not adults:
                counted = text
                for _, _, chapter in closed:
                    counted = counted.replace(chapter, "")
                word_counts.update(DEVANAGARI_WORD.findall(counted))
            relative = Path(work["path"]).relative_to("archives")
            output = context.site / relative
            output.mkdir(parents=True, exist_ok=True)
            depth = len(relative.parts)
            up = "../" * depth
            collections = work.get("collection") or []
            introduction = work_intro(meta, collections)
            summary = f'<p class="work-intro">{esc(meta["summary"].strip())}</p>' if (meta.get("summary") or "").strip() else ""
            notice = f'<p class="notice">{esc(meta["notice"])}</p>\n' if meta.get("notice") and not adults else ""
            annotation = catalogue.extras[work["path"]]["prosody"]
            metre_ids = published_metres(annotation)

            def metre_filters(identifiers):
                return "".join(f'<span data-pagefind-filter="metre[data-v]" data-v="{esc(identifier)}"></span>' for identifier in identifiers)

            filters = (
                '<span data-pagefind-filter="author[data-v]" '
                f'data-v="{esc(meta["author"]["name"])}"></span>'
            )
            filters += "".join(
                '<span data-pagefind-filter="collection[data-v]" '
                f'data-v="{esc(collection)}"></span>'
                for collection in collections
            )
            if meta["genre"]:
                filters += (
                    '<span data-pagefind-filter="genre[data-v]" '
                    f'data-v="{esc(meta["genre"][0])}"></span>'
                )
            if annotation and annotation["kind"] != "mixed":
                filters += metre_filters(metre_ids)

            genre = meta["genre"][0] if meta["genre"] else ""
            verse = genre not in PROSE_GENRES
            genre_name = GENRE.get(genre, (genre, ""))[0] if genre else ""
            latin = meta.get("script", "Devanagari") == "Latin"
            lang_attr = language_attribute(meta)
            companion_html = "".join(
                companion_note(meta, by_id[other], other, genre_name)
                for other in companions.get(work["id"], [])
            )
            author_link = f'<a href="{up}authors/{author_slug}/">{esc(meta["author"]["name"])}</a>'
            facts = [author_link]
            if genre_name:
                facts.append(f'<a href="{up}genres/{genre}/">{esc(genre_name)}</a>')
            for collection in collections:
                facts.append(f'सङ्ग्रह: <a href="{up}collections/{catalogue.collection_slugs[collection]}/">{esc(collection)}</a>')
            chhanda_fact = len(facts)
            facts.append("")    # the metre, once its passages are located
            if lang_attr and meta.get("language") in LANGUAGE_NAMES:
                facts.append(LANGUAGE_NAMES[meta["language"]][1])
            language = meta.get("language") or "" if lang_attr else ""

            formats = meta.get("formats", {})
            source_info = meta.get("source", {})
            editions = source_info.get("pdf_editions") or []
            source_dir = context.root / work["path"]
            pdf_filename = formats.get("pdf")
            primary_edition = next(
                (edition for edition in editions if edition.get("file") == pdf_filename),
                None,
            )
            format_links = {}
            for kind in ("pdf", "epub", "txt") if files_offered else ():
                filename = formats.get(kind)
                if not filename:
                    continue
                if context.archive_base:
                    format_links[kind] = (
                        f'{context.archive_base.rstrip("/")}/{relative}/'
                        f"{esc(filename)}"
                    )
                elif (source_dir / filename).exists():
                    shutil.copy(source_dir / filename, output / filename)
                    format_links[kind] = esc(filename)

            # Every declared edition is a downloadable source.  The canonical
            # formats.pdf file is retained and copied only once when repeated.
            edition_links = []
            for edition in editions:
                filename = edition["file"]
                if context.archive_base:
                    direct = f'{context.archive_base.rstrip("/")}/{relative}/{esc(filename)}'
                elif (source_dir / filename).exists():
                    if filename != pdf_filename or "pdf" not in format_links:
                        shutil.copy(source_dir / filename, output / filename)
                    direct = esc(filename)
                else:
                    continue
                edition_links.append((edition, direct))

            files = [(format_links["pdf"], "PDF")] if "pdf" in format_links else []
            choices = pdf_editions(meta)
            if len(choices) > 1:
                direct_links = {edition["file"]: direct for edition, direct in edition_links}
                files = [(direct_links.get(file) or format_links.get("pdf"), f"PDF: {esc(label)}")
                         for file, _, label in choices if file in direct_links or file == pdf_filename and files]
            files += [(format_links[kind], label) for kind, label in (("epub", "EPUB"), ("txt", "मूल पाठ (TXT)"))
                      if kind in format_links]
            download_links = [f'<a href="{href}"{" download" if label.startswith("PDF") else ""}>{label}</a>'
                              for href, label in files]

            def tools(*links, download=""):
                """One quiet row between the head and the text; reader.js adds the explanation to it."""
                links = "".join(f'<a href="{href}">{label}</a>' for href, label in links)
                if download:
                    links += f'<a href="{download}" download>PDF डाउनलोड</a>'
                return f'<div class="browse-links tools">{links}</div>\n'

            def section_pdf_links(section_label):
                # The reader joins a printed heading/subtitle with an em dash.
                # Compare that layout form without changing the source label.
                def label_key(value):
                    return re.sub(r"\s+", " ", value.replace("\n", " — ")).strip()
                found = {}    # viewer -> its link to the page where this section begins
                for edition in sorted(editions, key=lambda edition: edition.get("file") != pdf_filename):
                    for section in edition.get("sections") or []:
                        labels = [section.get("label", "")] + section.get("aliases", [])
                        if not any(label_key(label) == label_key(section_label) for label in labels):
                            continue
                        viewer = "../pdf/" if edition.get("file") == pdf_filename else f'../pdf/{esc(edition["id"])}/'
                        found.setdefault(viewer, (f'{viewer}?page={int(section["page_start"])}',
                                                  f"PDF: {esc(edition_display_label(edition))}"))
                if len(found) == 1:
                    return [(href, "PDF हेर्नुहोस्") for href, _ in found.values()]
                return list(found.values())

            source_name = meta["source"].get("name") or ""
            source_url = meta["source"].get("url") or ""
            source_html = (
                f'<a href="{esc(source_url)}" rel="nofollow">'
                f"{esc(source_name or source_url)}</a>"
                if source_url
                else (esc(source_name) or "—")
            )

            sequence = []
            if index > 0:
                previous_id = author_records[index - 1][0]["id"]
                previous_title = author_records[index - 1][1]["title"]
                sequence.append(
                    f'<a class="pv" href="../{esc(previous_id)}/">'
                    '<span class="lbl">अघिल्लो</span>← '
                    f"{esc(previous_title)}</a>"
                )
            if index < len(author_records) - 1:
                next_id = author_records[index + 1][0]["id"]
                next_title = author_records[index + 1][1]["title"]
                sequence.append(
                    f'<a class="nx" href="../{esc(next_id)}/">'
                    '<span class="lbl">अर्को</span>'
                    f"{esc(next_title)} →</a>"
                )

            linked_data = json.dumps(
                {
                    "@context": "https://schema.org",
                    "@type": "CreativeWork",
                    "name": meta["title"],
                    "author": {
                        "@type": "Person",
                        "name": meta["author"]["name"],
                    },
                    "inLanguage": meta.get("language") or "ne",
                    "description": introduction,
                    "isAccessibleForFree": True,
                    **({"isFamilyFriendly": False, "typicalAgeRange": "18-"} if adults else {}),
                    **({"license": "https://creativecommons.org/publicdomain/mark/1.0/"}
                       if meta.get("rights", {}).get("status") == "public-domain" else {}),
                    "url": SITE_URL + str(relative) + "/",
                },
                ensure_ascii=False,
            )
            rights_label = ("अनुमतिप्राप्त" if meta.get("rights", {}).get("status") == "permission-granted"
                            else "सार्वजनिक डोमेन")
            if (meta.get("rights", {}).get("status") == "public-domain"
                    and meta["rights"].get("public_domain_basis") == "author-dedication"):
                rights_label = "लेखकद्वारा सार्वजनिक डोमेनमा समर्पित"
            text_status = "प्रुफरिड गरिएको" if meta.get("text", {}).get("proofread") else "प्रुफरिड गर्न बाँकी"
            downloads = (
                '<p class="downloads">'
                + (f'डाउनलोड: {" ".join(download_links) if download_links else "—"}<br>' if files_offered else "") +
                '<span style="font-size:.78rem">स्रोत: '
                f"{source_html} · {rights_label} · {text_status}</span></p>"
            )
            report = "" if adults else "\n  " + report_line(meta["title"], f"{relative}/")
            related_works = related.get(work["id"], "")
            sequence_nav = (f'<p class="return-to-author"><a href="{up}authors/{author_slug}/">'
                            f'← {esc(author_name)}का सबै कृति</a></p>'
                            f'<nav class="seqnav" aria-label="अरू कृति">{"".join(sequence)}</nav>')
            full_title = f"{meta['title']} — {meta['author']['name']}"

            revision = text_digest(text) if context.reader_endpoint else ""

            def reader_assets(prefix, section=""):
                if adults:
                    return gate.head(prefix)
                if not context.reader_assistance:
                    return ""
                base = prefix + "reader-assistance/"
                return (f'<link rel="stylesheet" href="{base}reader.css">\n'
                        f'<script type="module" src="{base}reader.js" '
                        f'data-reader-work="{esc(author_slug)}/{esc(work["id"])}" '
                        f'data-endpoint="{esc(context.reader_endpoint)}" data-revision="{revision}" '
                        f'data-section="{section}" data-genre="{esc(genre)}" '
                        f'data-title="{esc(meta["title"])}" data-author="{esc(meta["author"]["name"])}"></script>\n')

            rendered_text = work_html(text, verse, drama=genre == "natak", latin=latin)
            sections = reader_sections(text, rendered_text, latin=latin)
            if closed and not sections:
                raise ValueError(f"{work['path']}: adults_chapters needs a work that is split into sections")
            targets = []
            for passage in (annotation or {}).get("passages", []):
                path = str(relative) + "/"
                if sections:
                    matched = [section for section in sections if passage["start"] in section.content.splitlines()]
                    if len(matched) != 1:
                        raise ValueError(f"{work['path']}: cannot locate prosody passage {passage['id']}")
                    path += f"{matched[0].number}/"
                targets.append({**passage, "url": path + "#chhanda-" + passage["id"]})
            catalogue.extras[work["path"]]["prosody_targets"] = targets
            facts[chhanda_fact] = prosody_badge(annotation, targets, catalogue.metres, up)
            if annotation and annotation.get("passages"):
                rendered_text = work_html(text, verse, drama=genre == "natak", line_anchors=annotation_anchors(annotation, text),
                                          line_notes=passage_notes(annotation, catalogue.metres, text), latin=latin)

            head = (trail((up, "गृह"), (f"{up}authors/{author_slug}/", author_name)) + "<article>\n"
                    + page_head(meta["title"], facts=facts, about=summary + companion_html, lang=language)
                    + tools(*([("pdf/", "PDF हेर्नुहोस्")] if pdf_filename else []), download=format_links.get("pdf", "")) + notice
                    + (gate.question(meta, genre_name, up) + '<div class="after-age" hidden>\n' if adults else ""))
            after = "</div>\n" if adults else ""

            def reading_body(folder, html, filters):
                """The text on its page; that of a work for adults is packed beside it instead."""
                kind = "verse" if verse else "prose"
                if adults:
                    return f'  <div class="work {kind}"{lang_attr} {gate.seal(folder, html)}></div>'
                return f'  <div class="work {kind}"{lang_attr} data-pagefind-body>{filters}\n{html}\n  </div>'

            if not sections:
                page_filters = filters + (metre_filters(metre_ids) if annotation and annotation["kind"] == "mixed" else "")
                body = f"""{head}{reading_body(output, rendered_text, page_filters)}
  {related_works}
  {downloads}{report}
{after}</article>
{sequence_nav}"""
                (output / "index.html").write_text(
                    page(
                        full_title,
                        body,
                        desc=f"{full_title} — {introduction}",
                        css_depth=depth,
                        active="works",
                        canon=str(relative) + "/", noindex=adults,
                        extra_head=(
                            '<script type="application/ld+json">'
                            f"{linked_data}</script>\n" + reader_assets(up)
                        ),
                    ),
                    encoding="utf-8",
                )
            else:
                section_count = len(sections)
                contents = "".join(
                    f'<li><a href="{section.number}/"{lang_attr}>{esc(section.label)}</a>'
                    f'<span class="wmeta">{reading_time(round(len(section.content.split()) / 200))}</span></li>'
                    for section in sections
                )
                contents_body = f"""{head}  <h2 class="tochint">{devnum(section_count)} खण्ड</h2>
  <ol class="toc works">{contents}</ol>
  {related_works}
  {downloads}{report}
{after}</article>
{sequence_nav}"""
                (output / "index.html").write_text(
                    page(
                        full_title,
                        contents_body,
                        desc=f"{full_title} — {introduction}",
                        css_depth=depth,
                        active="works",
                        canon=str(relative) + "/", noindex=adults,
                        extra_head=(
                            '<script type="application/ld+json">'
                            f"{linked_data}</script>\n" + reader_assets(up)
                        ),
                    ),
                    encoding="utf-8",
                )
                for section_index, section in enumerate(sections):
                    label, content = section.label, section.content
                    section_dir = output / str(section.number)
                    section_dir.mkdir(parents=True, exist_ok=True)
                    section_depth = depth + 1
                    section_up = "../" * section_depth
                    local_targets = [target for target in targets if target["start"] in content.splitlines()]
                    local_ids = list(dict.fromkeys(target["metre"] for target in local_targets)) if annotation and annotation["kind"] == "mixed" else metre_ids
                    local_badge = ""
                    if local_ids:
                        links = ", ".join(f'<a href="{section_up}chhandas/{identifier}/">{esc(catalogue.metres[identifier]["name"])}</a>' for identifier in local_ids)
                        local_badge = f'<span class="prosody-section">छन्द: {links}</span>'
                    local_filters = filters + (metre_filters(local_ids) if annotation and annotation["kind"] == "mixed" else "")
                    section_nav = [
                        (
                            f'<a class="pv" href="../{sections[section_index - 1].number}/">'
                            '<span class="lbl">अघिल्लो</span>← '
                            f"{esc(sections[section_index - 1].label)}</a>"
                            if section_index > 0
                            else (
                                '<a class="pv" href="../">'
                                '<span class="lbl">सूची</span>← सूची</a>'
                            )
                        )
                    ]
                    if section_index < section_count - 1:
                        section_nav.append(
                            f'<a class="nx" href="../{sections[section_index + 1].number}/">'
                            '<span class="lbl">अर्को</span>'
                            f"{esc(sections[section_index + 1].label)} →</a>"
                        )
                    section_head = (
                        trail((section_up, "गृह"), (f"{section_up}authors/{author_slug}/", author_name), ("../", meta["title"]))
                        + "<article>\n"
                        + page_head(label, facts=(f'<a href="../"{lang_attr}>{esc(meta["title"])}</a>',
                                                  f"{devnum(section_count)} मध्ये खण्ड {devnum(section_index + 1)}", local_badge),
                                    lang=language)
                        + tools(*section_pdf_links(label))
                        + (gate.question(meta, genre_name, section_up) + '<div class="after-age" hidden>\n' if adults else ""))
                    section_text = work_html(content, verse, drama=genre == "natak", line_anchors=annotation_anchors(annotation, content),
                                             line_notes=passage_notes(annotation, catalogue.metres, content), latin=latin)
                    here = [chapter for _, _, chapter in closed if chapter in content]
                    for chapter in here:
                        section_text = gate.close_chapter(section_dir, section_text, work_html(chapter, verse, latin=latin), "verse" if verse else "prose")
                    section_nav = f'<nav class="seqnav">{"".join(section_nav)}</nav>'
                    section_body = f"""{section_head}{reading_body(section_dir, section_text, local_filters)}
{section_nav + after if adults else report_line(f"{meta['title']}, {label}", f"{relative}/{section.number}/")}</article>
{"" if adults else section_nav}"""
                    (section_dir / "index.html").write_text(
                        page(
                            f"{label} — {full_title}",
                            section_body,
                            desc=f"{full_title}को ‘{label}’ खण्ड। {introduction}",
                            css_depth=section_depth,
                            active="works",
                            noindex=adults, extra_head=reader_assets(section_up, section.number) + (gate.files(section_up) if here else ""),
                            canon=(
                                str(relative)
                                + f"/{section.number}/"
                            ),
                        ),
                        encoding="utf-8",
                    )

                    for alias in section.aliases:
                        alias_dir = output / str(alias)
                        alias_dir.mkdir(parents=True, exist_ok=True)
                        destination = f"../{section.number}/"
                        alias_body = (
                            f'<h1>{esc(label)}</h1><p>यस खण्डको पाठ '
                            f'<a href="{destination}">यहाँ पढ्नुहोस् →</a></p>'
                        )
                        (alias_dir / "index.html").write_text(
                            page(
                                f"{label} — {full_title}", alias_body,
                                desc="यस खण्डको शीर्षक र पाठ एउटै पृष्ठमा राखिएको छ।",
                                css_depth=section_depth, active="works", noindex=True,
                                canon=str(relative) + f"/{section.number}/",
                                extra_head=(f'<meta http-equiv="refresh" content="0;url={destination}">'
                                            '<meta name="archive-redirect" content="chapter-merge">'),
                            ), encoding="utf-8",
                        )

            if pdf_filename:
                write_pdf_reader(
                    context, page, assets, output, depth, relative,
                    pdf_filename, meta, author_slug, author_name,
                    reader_label=edition_display_label(primary_edition) if primary_edition else None,
                )
                for edition, _direct in edition_links:
                    if edition.get("file") == pdf_filename:
                        continue
                    write_pdf_reader(
                        context, page, assets, output, depth, relative,
                        edition["file"], meta, author_slug, author_name,
                        edition_id=edition["id"], reader_label=edition_display_label(edition),
                    )
            search_rows.append(
                {
                    "t": meta["title"],
                    "d": introduction,
                    "r": meta.get("title_roman") or "",
                    "s": work["id"].replace("_", " "),
                    "a": meta["author"].get("name_roman") or "",
                    "c": "; ".join(collections) if collections else "",
                    "g": genre,
                    "m": catalogue.extras[work["path"]]["min"],
                    "f": 1 if catalogue.extras[work["path"]]["pdf"] else 0,
                    "p": str(relative) + "/",
                    **({"ch": " ".join(f"{identifier} {catalogue.metres[identifier]['name']} {romanize(catalogue.metres[identifier]['name'])}" for identifier in metre_ids)} if metre_ids else {}),
                }
            )
    return search_rows, word_counts
