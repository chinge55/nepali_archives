"""Static discovery pages for reviewed metres and located passages."""

from functools import partial
from pathlib import Path

from prosody import FREE_VERSE, POETIC_GENRES, published_metres

from ..config import SITE_NAME
from ..listing import group, listing, page_head, rows, trail, ways, work_row
from ..prosody_guides import load_guides, metre_guide
from ..text import devnum, esc
from .catalogue import BEAT_NOTE, author_name, by_author, metre_tiles, save


def prosody_badge(annotation, metres, up):
    if not annotation:
        return ""
    if annotation["kind"] == "mixed":
        return 'छन्द: <a href="#chhanda-details">मिश्रित</a>'
    identifier = published_metres(annotation)[0]
    label = metres[identifier]["name"]
    return f'छन्द: <a href="{up}chhandas/{identifier}/">{esc(label)}</a>'


def passage_details(annotation, targets, metres, up):
    if not annotation or annotation["kind"] != "mixed":
        return ""
    items = "".join(
        f'<li><a href="{up}{esc(p["url"])}">{esc(metres[p["metre"]]["name"])} · {esc(p["label"])}</a></li>'
        for p in targets
    )
    return ('<details class="prosody-details" id="chhanda-details" data-pagefind-ignore>'
            '<summary>छन्दका अंशहरू</summary><p>यस कृतिमा फरक छन्दका अंश छन्। '
            'तलका लिङ्कबाट पहिचान गरिएका अंश पढ्नुहोस्।</p>'
            f'<ul>{items}</ul></details>')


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
            "<p>छन्द छानेर त्यसमा लेखिएका कविता र लामो काव्यका मिल्दा अंश पढ्नुहोस्। "
            f"{devnum(poetic_count)} काव्यात्मक कृतिमध्ये {devnum(catalogue.prosody_count)} कृतिको छन्द पहिचान समीक्षा गरिएको छ; "
            f"एउटै कृति एकभन्दा धेरै छन्दमा पर्न सक्छ।</p><p>{BEAT_NOTE}</p>"))
        + ways("../", "chhandas") + listing(metre_tiles(catalogue, present, ""), len(present))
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


def metre_row(catalogue, identifier, work, meta):
    """A work in this metre, or the first passage of a longer one that is, with links to the others."""
    targets = [target for target in catalogue.extras[work["path"]].get("prosody_targets", [])
               if target["metre"] == identifier]
    links = ", ".join(f'<a href="../../{esc(target["url"])}">{esc(target["label"])}</a>' for target in targets)
    path = targets[0]["url"] if targets else Path(work["path"]).relative_to("archives").as_posix() + "/"
    return work_row(catalogue, work, meta, "../../" + esc(path),
                    extra=f'<p class="prosody-passages">मिल्दा अंश: {links}</p>' if links else "")
