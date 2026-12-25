"""How a scanned book becomes text: one real book, told in pictures.

The two printed places are traced from its scan (assets/ocr/print.json). Its numbers come from the records of its
own run (37 tasks, 61 connections): 69 pages (PAGES); 12 of them left out; 14,618 words on the other 57, of which the two readings differ in 1,292;
12 works, each read by two agents; 11 doubtful places, of which 5 could not be read and are marked in the texts.
"""

import json
import re

from ..config import SITE_NAME
from ..listing import page_head, trail

LINE = "झर्रो वियाकरन र ‘सबदका कन्तूर’"
# the pages in their order: how many, and whether they belong to a work; then the pages with a doubtful place
PAGES = ((11, False), (1, True), (1, False), *((n, True) for n in (3, 5, 4, 6, 5, 6, 7, 6, 5, 4, 5)))
DOUBTFUL = {18, 20, 27, 29, 30, 37}
METHOD = "https://github.com/chinge55/nepali_archives/blob/main/docs/ocr-workflow.md"

# The graph of its run, level by level: who, what, how, what it was in this book, and the nodes of the level
# (a drawing and where its middle stands, 0 to 240). Every node waits for all the nodes above it.
WORKS = tuple(("kaam", 10 + 20 * place) for place in range(12))    # each a page with two agents: at the text, and at its foot
GRAPH = (
    ("सफ्टवेयर", "पुस्तकको स्क्यान", "हरेक पानाको तस्बिर बन्छ।", "६९ पाना", (("pustak", 120),)),
    ("OCR सफ्टवेयर", "दुई थरी OCR", "एउटै पाना दुई सफ्टवेयरले छुट्टाछुट्टै पढ्छन्।", "१४,६१८ मध्ये १,२९२ शब्दमा पढाइ मिलेन", (("ocr-1", 60), ("ocr-2", 180))),
    ("एजेन्ट", "तीन एजेन्ट, सँगसँगै", "भित्र के-के छ? पाना क्रममा छन्? कृति पहिल्यै छ?", "", (("nazar-1", 40), ("nazar-2", 120), ("nazar-3", 200))),
    ("एजेन्ट", "पुस्तकको नक्सा", "तीनैको पढाइ एउटै नक्सामा जोडिन्छ।", "", (("naksa", 120),)),
    ("मानिस", "पहिलो स्वीकृति", "के राख्ने, के छोड्ने भन्ने मानिसले तय गर्छ।", "", (("manis", 120),)),
    ("एजेन्ट", "पाठ उतार्ने, सँगसँगै", "हरेक रचनामा दुई एजेन्ट: एउटाले अक्षर-अक्षर पृष्ठसँग मिलाउँछ, अर्कोले पादटिप्पणी मात्र खोज्छ।", "१२ रचना, २४ एजेन्ट", WORKS),
    ("सफ्टवेयर र एजेन्ट", "शङ्का फेरि हेर्ने", "शङ्का भए अर्को एजेन्टले हेर्छ र फेरि जाँचिन्छ, बढीमा दुई पटक। अझै नसुल्झे काम रोकिन्छ र मानिसले हेर्छ।", "११ शङ्का, ५ ठाउँ पढ्नै नसकिने", (("jaanch", 120),)),
    ("मानिस", "दोस्रो स्वीकृति", "राखिने फाइल नै हेरेर। फाइल बदलिए स्वीकृति रद्द हुन्छ।", "", (("manis", 120),)),
    ("सफ्टवेयर", "अभिलेखमा", "स्वीकृत फाइल मात्र राखिन्छ।", "", (("abhilekh", 120),)),
)
SCALE = {1: .75, 2: .62, 3: .56, 12: 1}
TOPS = {"pustak": 34, "ocr-1": 16, "nazar-1": 20, "naksa": -5, "manis": 0, "kaam": 28, "jaanch": 12, "abhilekh": 16}
SIGNS = (("सफ्टवेयर", "who-software"), ("एजेन्ट", "who-agent"), ("मानिस", "who-human"))

HIDING = (
    ("पानाको क्रम", "छापिएको पृष्ठाङ्क पढेर मिलाइन्छ।"),
    ("अरूको भूमिका", "लेखकको आफ्नै भूमिका राखिन्छ, आधुनिक सम्पादकको राखिँदैन।"),
    ("दोहोरिने शीर्षक", "पाठमा मिसिन दिइँदैन।"),
    ("श्लोकको अङ्क", "छापिएको छ भने मात्र राखिन्छ।"),
    ("पादटिप्पणी", "हरेक पानाको पुछार छुट्टै हेरिन्छ।"),
)


def write_ocr_page(context, page):
    drawings = context.root / "assets/ocr"
    prints = json.loads((drawings / "print.json").read_text(encoding="utf-8"))

    def drawing(name, label=""):
        svg = re.sub(r"\s*\n\s*", "", (drawings / f"{name}.svg").read_text(encoding="utf-8")).replace(' xmlns="http://www.w3.org/2000/svg"', "")
        return svg.replace("<svg", f'<svg role="img" aria-label="{label}"' if label else '<svg aria-hidden="true"', 1)

    def inside(name):
        return re.search(r"<svg[^>]*>(.*)</svg>", drawing(name)).group(1)

    def row(who, words, kind="", wrong=None):
        cells = "".join(f"<mark>{word}</mark>" if place == wrong else f"<i>{word}</i>" for place, word in enumerate(words))
        return f'<p class="reading {kind}"><b>{who}</b><span>{cells.replace("<i>", "<span>").replace("</i>", "</span>")}</span></p>'

    def print_row(key, text):
        cells = "".join(f'<svg viewBox="0 0 {w} {h}" aria-hidden="true"><path d="{d}"/></svg>' for w, h, d in prints[key])
        return f'<p class="reading"><b>छापिएको</b><span role="img" aria-label="{text}">{cells}</span></p>'

    def columns(key):    # every word as wide as it is printed
        return " ".join(f"minmax(0,{w}fr)" for w, _, _ in prints[key])

    def work(slug, name):
        there = (context.archives / "authors/bhairav_aryal" / slug).is_dir()
        return f'<a href="../authors/bhairav_aryal/{slug}/">{name}</a>' if there else name

    words, number, sheets = LINE.split(" "), 0, ""
    for many, kept in PAGES:
        sheets += f'<span{"" if kept else " class=out"}>'
        for number in range(number + 1, number + many + 1):
            sheets += "<i class=doubt></i>" if number in DOUBTFUL else "<i></i>"
        sheets += "</span>"
    def strokes(kind, paths):    # stretched to any height, so the lines of the graph never break
        return f'<svg class="{kind}" viewBox="0 0 240 40" preserveAspectRatio="none" aria-hidden="true"><path d="{paths}"/></svg>'

    sheet_map = f"""<div class="sheets" role="img" aria-label="६९ पानाको नक्सा: १२ रचनाका ५७ पाना राखिए, १२ पाना छोडिए, ६ पानामा शङ्का थियो">{sheets}</div>
<p class="fact">हरेक समूह एउटा रचना हो। <span class="key out"><i></i>छोडिएका १२: आवरण, विषयसूची आदि</span> <span class="key"><i class="doubt"></i>शङ्का लागेका</span></p>"""
    def curves(above, below):
        return "".join(f"M{a} 0C{a} 24 {b} 16 {b} 40" for a in above for b in below)

    def node(name, x, size):    # its middle below the line; the person sits left of the middle of the drawing
        wide, high = map(float, re.search(r'viewBox="0 0 (\S+) (\S+)"', (drawings / f"{name}.svg").read_text(encoding="utf-8")).groups())
        middle = 52 if name == "manis" else wide / 2
        return f'<g transform="translate({x - middle * size:g} {76 - high * size:g})scale({size})">{inside(name)}</g>'

    levels = [tuple(x for _, x in nodes) for *_, nodes in GRAPH]
    steps, one = "", (120,)
    for place, (who, title, how, fact, nodes) in enumerate(GRAPH):
        at, above = levels[place], levels[place - 1] if place else ()
        below = levels[place + 1] if place + 1 < len(GRAPH) else ()
        top = TOPS[nodes[0][0]]    # where the drawing begins, so that the line from above ends at it
        pictures = "".join(node(name, x, SCALE[len(nodes)]) for name, x in nodes)
        signs = "".join(drawing(sign) for word, sign in SIGNS if word in who)
        # many lines that lead to one node meet at once, below their own nodes; one line that leads to many parts just above them
        meet = below == one and len(at) > 1
        lines = (strokes("edges", curves(one if at == one else above, at)) if above else "",
                 strokes("edges", curves(at, one)) if meet else "",
                 strokes("on-down", "".join(f"M{x} 0V40" for x in (one if meet else at))) if below else "")
        steps += (f'<li{" class=human" if who == "मानिस" else ""}><div class="knot">{lines[0]}'
                  f'<svg class="nodes{" small" if len(nodes) > 3 else ""}" viewBox="0 {top} 240 {77 - top}" aria-hidden="true">{pictures}</svg>{lines[1]}{lines[2]}</div>'
                  f'<div class="told"><p class="who">{signs}{who}</p><p><strong>{title}</strong>{how}</p>'
                  f'{f"""<p class="fact">{fact}</p>""" if fact else ""}{sheet_map if title == "पुस्तकको नक्सा" else ""}</div></li>')
    hiding = "".join(f"<li><strong>{name}</strong>{how}</li>" for name, how in HIDING)
    about = ("<p>छापिएको पृष्ठ नै प्रमाण हो। OCR सफ्टवेयरले पढ्छ, एजेन्टले पृष्ठसँग मिलाउँछन्, मानिसले स्वीकृत गर्छ। "
             "लेखकको भाषा र पुरानो हिज्जे कसैले सुधार्दैन।</p>")
    body = f"""{trail(("../", "गृह"), ("../about.html", "बारेमा"))}<article class="ocr-page">
{page_head("स्क्यानदेखि पाठसम्म", about=about)}
<h2>एउटा हरफ, दुई पढाइ</h2>
<div class="readings">
<figure style="--cols:{columns("line")}">
{print_row("line", LINE)}
{row("पहिलो OCR", ["भर्रो", *words[1:]], "ocr", 0)}
{row("दोस्रो OCR", [*words[:4], "कन्त्र’"], "ocr", 4)}
{row("अभिलेखमा", words, "kept")}
<figcaption>दुवै OCR एक-एक ठाउँ चुके, त्यसैले अन्तिम कुरा छापिएको पृष्ठले भन्छ। “वियाकरन” र “सबद” लेखककै शब्द हुन्, सच्याइएनन्।</figcaption>
<p class="src">भैरव अर्याल, काउकुती, पृष्ठ १४: {work("naya_bhakha_r_naya_kabitta", "नयाँ भाखा र नयाँ कवित्त")}। छापिएका अक्षर स्क्यानबाटै उतारिएका रेखा हुन्।</p>
</figure>
<figure class="blot" style="--cols:{columns("blot")}">
{print_row("blot", "रह, त्यसपछि मसीले छोपिएको एउटा अक्षर")}
{row("अभिलेखमा", ["रह[?]"], "kept")}
<figcaption>मसीले छोपेको अक्षर अनुमान गरिँदैन, त्यहाँ चिह्न राखिन्छ।</figcaption>
<p class="src">पृष्ठ ९: {work("hasoko_jat_thar", "हाँसोको जात-थर")}।</p>
</figure>
</div>
<h2>काउकुती पुस्तकको ग्राफ</h2>
<p>काम सिधा रेखामा होइन, ग्राफमा चल्छ। एउटै तहका काम सँगसँगै हुन्छन्, र माथिका सबै नसकिई तलको खुल्दैन।
यस पुस्तकमा ३७ काम थिए।</p>
<ol class="graph">{steps}</ol>
<h2>गल्ती लुक्ने पाँच ठाउँ</h2>
<div class="spread">{drawing("pana", "खुला पुस्तक, गल्ती लुक्ने पाँच ठाउँमा अङ्क राखिएको")}<ol>{hiding}</ol></div>
<h2>OCR सकिनु प्रुफरिड हुनु होइन</h2>
<p>सुरुदेखि अन्त्यसम्म मूलसँग फेरि एक पटक नमिलाएसम्म हामी कुनै पाठलाई “प्रुफरिड” भन्दैनौँ।
<a href="../about.html#galti">गल्ती देख्नुभयो भने हामीलाई लेख्नुहोस्।</a></p>
<p>यो विधि खुला छ, र कुनै खास कम्पनीको सेवा चाहिँदैन:
<a href="{METHOD}" target="_blank" rel="noopener">स्रोत कोड र चलाउने विधि</a> (संस्करण १)।</p>
</article>"""
    out = context.site / "ocr"
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_text(
        page("स्क्यानदेखि पाठसम्म — " + SITE_NAME, body, surface="overview",
             desc="स्क्यान गरिएको नेपाली पुस्तक कसरी पढ्न मिल्ने पाठ बन्छ, चित्रमा हेर्नुहोस्: दुई थरी OCR, पृष्ठसँग मिलान, शङ्काको फेरि जाँच र मानिसको दुई स्वीकृति।",
             css_depth=1, active="about", canon="ocr/"),
        encoding="utf-8")
