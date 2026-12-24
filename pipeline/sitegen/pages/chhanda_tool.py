"""Browser-local Nepali chhanda writing assistant."""

import json
import shutil

from ..assets import asset_version
from ..config import SITE_NAME
from ..listing import page_head, trail
from ..prosody_guides import guide_example, load_guides


# One sheet. Its first line says how to write: free, or in a metre that is searched there. Under the sheet stands
# only what belongs to the line being written; everything else opens when it is asked for.
WRITER = """
<section id="chhanda-tool" class="writer free" aria-label="कविता लेख्ने ठाउँ">
<div class="ch-sheet">
<div class="ch-top"><button type="button" id="free" aria-pressed="true">स्वतन्त्र</button>
<label for="metre">छन्द</label><input id="metre" type="text" role="combobox" aria-expanded="false" aria-controls="metres" aria-autocomplete="list" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="खोज्नुहोस्…">
<div id="metres" class="ch-found" role="listbox" aria-label="छन्द" hidden></div></div>
<div class="ch-page"><div id="poem-measure" aria-hidden="true"></div>
<textarea id="poem" spellcheck="false" autocorrect="off" autocapitalize="none" aria-label="कविताको पाठ" aria-describedby="say" placeholder="पहिलो हरफ…"></textarea>
<div id="poem-underlines" aria-hidden="true"></div></div>
</div>
<div class="ch-foot">
<div id="roman-choices" role="group" aria-label="नेपाली शब्दका विकल्प" hidden></div>
<div id="pulse" hidden><div id="beat" aria-hidden="true"></div>
<div class="ch-say"><p id="say"></p><button type="button" id="look-open" aria-expanded="false" aria-controls="look">अक्षर हेर्नुहोस्</button></div></div>
</div>
<div id="look" hidden><div id="scansion" role="group" aria-label="यस हरफका अक्षर"></div><p id="syllable-detail"></p>
<div class="ch-words"><label for="word-prefix">मिल्ने शब्द</label><input id="word-prefix" placeholder="सुरुको अक्षर" autocomplete="off" autocapitalize="none"><div id="word-choices" role="group" aria-label="यस ठाउँमा मिल्ने शब्द"></div></div>
<div id="reading-choices" role="group" aria-label="उच्चारण"></div>
<label class="ch-check" id="final"><input type="checkbox" id="final-flexible" checked> पाउको अन्तिम लघुलाई गुरु मान्ने</label>
<p id="stanza-summary" class="ch-quiet"></p></div>
<p id="notice" role="status" aria-live="polite"></p>
<div id="identify" class="ch-panel" hidden><p id="identify-status" role="status"></p><div id="identify-results"></div></div>
<div id="guide" class="ch-panel" hidden></div>
<div class="tools ch-tools"><button type="button" id="undo" disabled aria-label="फर्काउनुहोस्" title="फर्काउनुहोस् (Ctrl/⌘+Z)">↶</button><button type="button" id="redo" disabled aria-label="फेरि गर्नुहोस्" title="फेरि गर्नुहोस् (Ctrl/⌘+Shift+Z)">↷</button>
<button type="button" id="copy">कपी</button>
<details class="ch-file-menu"><summary>राख्नुहोस्</summary><div>
<button id="download-text" type="button">पाठ डाउनलोड (TXT)</button>
<button id="export-project" type="button">मस्यौदा फाइल डाउनलोड</button>
<label class="ch-file-button">मस्यौदा फाइल खोल्नुहोस्<input id="import-project" type="file" accept="application/json,.json"></label>
<button type="button" id="clear">नयाँ सुरु गर्नुहोस्</button></div></details>
<span class="ch-break"></span><button type="button" id="identify-open" aria-expanded="false" aria-controls="identify">यो कुन छन्द हो?</button>
<button type="button" id="guide-open" aria-expanded="false" aria-controls="guide" hidden>यो छन्दबारे</button></div>
<p class="ch-quiet"><span id="draft-status">पाठ तपाईंकै यन्त्रमा रहन्छ, हामीकहाँ आउँदैन।</span> <span id="boot-status" role="status"></span> <button id="boot-retry" type="button" hidden>फेरि प्रयास गर्नुहोस्</button></p>
<label class="ch-check"><input id="roman-mode" type="checkbox" checked> <span>रोमनबाट नेपाली: <span class="ch-quiet">mero mann → मेरो मन</span></span></label>
<p class="ch-quiet"><span id="roman-status" role="status"></span> <button id="roman-retry" type="button" hidden>फेरि प्रयास</button></p>
<details class="ch-help"><summary>लघु, गुरु र चिह्नबारे</summary>
<p><b>ऽ</b> गुरु (लामो) अक्षर हो, <b>।</b> लघु (छोटो)। दीर्घ स्वर, अनुस्वार, विसर्ग वा पछाडिको संयुक्त व्यञ्जनले अक्षर गुरु हुन्छ। चन्द्रबिन्दुले मात्र हुँदैन। शब्दको अन्तिम ‘अ’ बोलिने मानेर गनिन्छ; नबोल्ने भए “अक्षर हेर्नुहोस्” मा बदल्न सकिन्छ।</p>
<p>एउटा हरफमा एउटा पाउ लेख्नुहोस्, वा पाउ / ले छुट्याउनुहोस्। खाली हरफपछि नयाँ श्लोक सुरु हुन्छ। <b>✓</b> को अर्थ पाउको लय मिल्यो, <b>≈</b> को अर्थ केही अक्षर फरक छन्।</p>
<p>यो अभ्यासको साथी हो, अन्तिम निर्णय कविको हो। कविले लिएको छुट, सन्धि र गाउने लयमा यसले फरक देखाउन सक्छ।</p>
<p>ब्राउजरको तथ्याङ्क मेट्दा यहाँको पाठ पनि मेटिन्छ; लामो समय राख्न फाइल डाउनलोड गर्नुहोस्।</p>
<p>सूत्र: <a href="https://chhanda.vag.org.np/Examples/">छन्दःशिक्षा</a>, <a href="https://www.sanskrit-lexicon.uni-koeln.de/scans/csldev/csldoc/build/dictionaries/prefaces/ap90app1.html">आप्टेको छन्द परिचय</a>।</p></details>
</section><noscript><p>JavaScript नभए पनि माथि लेख्न र कपी गर्न सकिन्छ; छन्दको लय देखिँदैन।</p></noscript>
"""


def write_chhanda_page(context, page, catalogue):
    source = context.root / "assets" / "chhanda"
    target = context.site / "kavita-lekhan"
    target.mkdir(exist_ok=True)
    # The catalogue and the reading guides reach the page as metres.json and writer-data.json, below.
    files = sorted(p for p in source.iterdir() if p.is_file() and p.suffix != ".json")
    type_version = page.assets.typing_version
    version = asset_version("".join(p.read_text(encoding="utf-8") for p in files) + type_version)
    for path in files:
        shutil.copy(path, target / path.name)
    guides = load_guides(context.root, catalogue.metres)
    definitions = []
    for identifier, metre in catalogue.metres.items():
        guide = guides[identifier]
        example = guide_example(identifier, guide, catalogue)
        definitions.append({**metre, "description": guide["description"], "structure": guide["structure"],
                            "tips": guide["reading"], "groups": guide.get("groups", []),
                            "example": example[1] if example else "", "author": example[0]["author"]["name"] if example else "",
                            "citation": example[0]["title"] if example else "",
                            "source": "../" + example[2] if example else "",
                            "exampleNote": guide["example"]["note"]})
        if identifier == "anushtup" and example:
            # Keep the source quotation intact; the opt-in practice draft separates its two padas.
            definitions[-1]["draftExample"] = "\n".join(guide["example"]["reading"][0])
            definitions[-1]["exampleNote"] += " लेखन अभ्यासमा यी दुई पाउ अलग हरफमा राखिन्छन्।"
        elif identifier == "arya" and example:
            # Two printed halves, four practice padas. Keep the cited text unchanged.
            parts = [part.strip() for row in guide["example"]["reading"] for part in row]
            definitions[-1]["draftExample"] = "\n".join(parts)
            definitions[-1]["exampleNote"] += " अभ्यासमा चारै पाउ छुट्टाछुट्टै हरफमा राखिन्छन्।"
    data = json.dumps({"metres": definitions}, ensure_ascii=False, separators=(",", ":"))
    (target / "writer-data.json").write_text(data, encoding="utf-8")
    # What the page needs at once: a tenth of the guides. The metres our poets used most come first, free verse last.
    definitions.sort(key=lambda m: (m["kind"] == "free-verse", -len(catalogue.by_metre.get(m["id"], ())), m["name"]))
    first = json.dumps({"metres": [
        {**{key: m[key] for key in ("id", "name", "kind", "pattern", "patterns", "groups", "author") if m.get(key)},
         "example": m.get("draftExample") or m["example"]} for m in definitions
    ]}, ensure_ascii=False, separators=(",", ":"))
    (target / "metres.json").write_text(first, encoding="utf-8")
    version = asset_version(version + data)
    body = (
        trail(("../", "गृह"))
        + page_head("कविता लेखन", about="<p>मनमा आएको हरफ यहीँ लेख्नुहोस्।</p>")
        + WRITER
        + f'<script type="module" src="app.js?v={version}" data-type-v="{type_version}"></script>'
    )
    # Everything the first line needs arrives in one round after the page itself.
    early = "".join(f'<link rel="modulepreload" href="{name}.js?v={version}">'
                    for name in ("engine", "metres", "beat", "choose", "inline", "underlines"))
    (target / "index.html").write_text(
        page(
            "कविता लेखन — " + SITE_NAME,
            body,
            desc="नेपालीमा कविता लेख्ने ठाउँ: स्वतन्त्र रूपमा, वा शास्त्रीय छन्द, झ्याउरे, सवाई र गजलका बहरमा। लेख्दै जाँदा लघु–गुरुको लय, मिल्ने शब्द र रोमनबाट नेपाली टाइप।",
            css_depth=1,
            extra_head=f'<link rel="stylesheet" href="chhanda.css?v={version}">{early}'
                       f'<link rel="preload" as="fetch" crossorigin href="metres.json?v={version}">',
            active="chhanda",
            canon="kavita-lekhan/",
        ),
        encoding="utf-8",
    )

    # Keep old bookmarks and metre links working without duplicating the editor.
    # The draft key stays unchanged: localStorage is shared across both paths.
    legacy = context.site / "chhanda"
    legacy.mkdir(exist_ok=True)
    (legacy / "index.html").write_text(
        page(
            "कविता लेखन — " + SITE_NAME,
            '<h1>कविता लेखन</h1><p><a href="../kavita-lekhan/">कविता लेखन खोल्नुहोस् →</a></p>',
            desc="कविता लेखनको नयाँ ठेगाना।",
            css_depth=1,
            active="chhanda",
            canon="kavita-lekhan/",
            noindex=True,
            extra_head=(
                '<meta name="archive-redirect" content="writer-move">\n'
                '<script>location.replace("../kavita-lekhan/"+location.search+location.hash);</script>\n'
                '<noscript><meta http-equiv="refresh" content="0;url=../kavita-lekhan/"></noscript>\n'
            ),
        ),
        encoding="utf-8",
    )
