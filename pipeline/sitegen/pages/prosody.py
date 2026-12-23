"""Static discovery pages for reviewed metres and located passages."""

import re
from functools import partial
from pathlib import Path

from prosody import FREE_VERSE, POETIC_GENRES, published_metres

from ..config import SITE_NAME
from ..listing import group, line_rows, listing, page_head, rows, trail, ways, work_row
from ..prosody_guides import guide_example, load_guides, metre_guide
from ..text import devnum, esc
from .catalogue import author_name, by_author, save

# The metres as a reader would look for them: the kinds of the catalogue, and their heading.
FAMILIES = (("lok", "लोकलय र मुक्तछन्द", ("folk", "free-verse")), ("shastriya", "शास्त्रीय छन्द", ("varnika", "matrika")),
            ("gajal", "गजलका बहर", ("bahr",)))
SYLLABLE = re.compile("[अ-औॠ]|[क-ह]़?(?![़्])")    # a vowel, or a consonant that is not joined to the next


def passage_places(targets):
    """Metre -> its first passage on each page: a long work returns to the same metre many times."""
    first = {}
    for target in targets:
        first.setdefault((target["metre"], target["url"].split("#")[0]), target)
    places = {}
    for target in first.values():
        places.setdefault(target["metre"], []).append(target)
    return places


def prosody_badge(annotation, targets, metres, up):
    """The metre in a work's line of facts. A work in several opens the list of its metres on the spot."""
    if not annotation:
        return ""
    if annotation["kind"] == "mixed":
        def item(name, places):
            if len(places) == 1:
                return f'<a href="{up}{esc(places[0]["url"])}">{esc(name)} · {esc(places[0]["label"])}</a>'
            return f"{esc(name)}: " + ", ".join(f'<a href="{up}{esc(p["url"])}">{esc(p["label"])}</a>' for p in places)
        items = "".join(f"<li>{item(metres[metre]['name'], places)}</li>" for metre, places in passage_places(targets).items())
        return ('<details class="prosody-details" id="chhanda-details"><summary>छन्द: <b>मिश्रित</b></summary>'
                f'<ul>{items}</ul></details>')
    identifier = published_metres(annotation)[0]
    label = metres[identifier]["name"]
    return f'छन्द: <a href="{up}chhandas/{identifier}/">{esc(label)}</a>'


def passage_notes(annotation, metres, text):
    """The metre to name softly above the line where it begins on a page.

    Not where the print names it itself, and not again while the same metre goes on.
    """
    lines = text.splitlines()
    passages = sorted((lines.index(p["start"]), lines.index(p["end"]), metres[p["metre"]]["name"])
                      for p in (annotation or {}).get("passages", []) if p["start"] in lines and p["end"] in lines)
    notes, current, ended = {}, None, 0
    for start, end, name in passages:
        printed = next((line for line in reversed(lines[:start]) if line.strip()), "")
        between = sum(len(line.split()) > 1 for line in lines[ended + 1:start])
        if (name != current or between > 4) and name not in printed:
            # A line printed twice cannot locate a passage; the metre still begins with its stanza.
            while start and lines[start - 1].strip() and lines.index(lines[start - 1]) == start - 1 and lines.count(lines[start - 1]) > 1:
                start -= 1
            notes[lines[start]] = f"छन्द: {name}"
        current, ended = name, end
    return notes


def write_prosody_pages(context, page, assets, catalogue):
    page = partial(page, surface="catalogue", active="browse")
    output = context.site / "chhandas"
    present = sorted(catalogue.by_metre, key=lambda key: catalogue.metres[key]["name"])
    guides = load_guides(context.root, catalogue.metres)
    poetic_count = sum((meta.get("genre") or [""])[0] in POETIC_GENRES for _, meta, _ in catalogue.records)
    save(output, page(
        "छन्दअनुसार नेपाली कविता — " + SITE_NAME,
        trail(("../", "गृह"))
        + page_head("छन्द", facts=(f"{devnum(len(present))} छन्द",), about=(
            "<p>छन्द भनेको कविताको लय हो। यहाँ हरेक छन्द त्यसैमा लेखिएको एउटा हरफसँग छ, छोटो हरफदेखि लामोसम्म। "
            f"{devnum(poetic_count)} काव्यात्मक कृतिमध्ये {devnum(catalogue.prosody_count)} कृतिको छन्द हालसम्म जाँचिएको छ।</p>"))
        + ways("../", "chhandas") + listing(metre_lists(catalogue, present, guides), len(present))
        + '<p class="closing"><a href="../kavita-lekhan/">छन्दमा कविता लेख्नुहोस्</a></p>',
        css_depth=1, canon="chhandas/", noindex=not present,
        desc="छन्दअनुसार नेपाली कविता खोज्नुहोस्। समीक्षा गरिएका छन्दका रचना, लेखक र लामो काव्यका मिल्दा अंश पढ्नुहोस्।",
    ))
    for identifier in present:
        metre, guide = catalogue.metres[identifier], guides[identifier]
        records = sorted(catalogue.by_metre[identifier], key=lambda item: item[1]["title"])
        authors = by_author(catalogue, records)
        heading = "मुक्तछन्दका कविता" if identifier == FREE_VERSE["id"] else f"{metre['name']} छन्दका कविता"
        groups = "\n".join(
            group(author, f'<a href="../../authors/{author}/">{esc(author_name(catalogue, author))}</a>', len(held),
                  rows(metre_row(catalogue, identifier, work, meta) for work, meta, _ in held))
            for author, held in authors)
        save(output / identifier, page(
            f"{heading} — {SITE_NAME}",
            trail(("../../", "गृह"), ("../", "छन्द"))
            + page_head(heading, facts=(f"{devnum(len(records))} कृति", f"{devnum(len(authors))} लेखक"),
                        about=f'<p>{esc(guide["description"])}</p>' + metre_guide(identifier, metre, guide, catalogue))
            + listing(groups, len(records), index_label="लेखक",
                      entries=[(author, author_name(catalogue, author), len(held)) for author, held in authors],
                      search_label=f"यस छन्दका {devnum(len(records))} कृतिमा खोज्नुहोस्",
                      scope=f'data-scope-metre="{identifier}"', script=assets.search_script("../../")),
            css_depth=2, canon=f"chhandas/{identifier}/",
            desc=f"{heading} पढ्नुहोस्। {devnum(len(records))} कृतिमा समीक्षा गरिएका छन्द, लेखकअनुसार छनोट र मूल पाठका अंश हेर्नुहोस्।",
        ))


def metre_lists(catalogue, present, guides):
    """The metres by family, each with a line written in it, from the shortest line to the longest.

    So the verses themselves show what a metre is: the steps they form are the design.
    """
    def verse(identifier):
        return guides[identifier]["example"]["lines"][0].strip()

    def entry(identifier):
        example = guide_example(identifier, guides[identifier], catalogue)
        line = f'<span class="work-intro">{esc(verse(identifier))}</span>' if example else ""
        return (f'<li><a class="row-link" href="{identifier}/"><span class="wmeta">{devnum(len(catalogue.by_metre[identifier]))} कृति</span>'
                f'{esc(catalogue.metres[identifier]["name"])}{line}</a></li>')

    parts = []
    for name, heading, kinds in FAMILIES:
        held = sorted((key for key in present if catalogue.metres[key]["kind"] in kinds),
                      key=lambda key: (len(SYLLABLE.findall(verse(key))), -len(catalogue.by_metre[key]), key))
        if held:
            parts.append(group(name, heading, len(held), line_rows(entry(key) for key in held)))
    return "\n".join(parts)


def metre_row(catalogue, identifier, work, meta):
    """A work in this metre, or the first passage of a longer one that is, with links to the others."""
    targets = passage_places(catalogue.extras[work["path"]].get("prosody_targets", [])).get(identifier, [])
    links = ", ".join(f'<a href="../../{esc(target["url"])}">{esc(target["label"])}</a>' for target in targets)
    path = targets[0]["url"] if targets else Path(work["path"]).relative_to("archives").as_posix() + "/"
    return work_row(catalogue, work, meta, "../../" + esc(path),
                    extra=f'<p class="prosody-passages">मिल्दा अंश: {links}</p>' if links else "")
