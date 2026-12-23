"""/kundali/ — चिना लेख्ने साधन (birth chart, gun milan).

The chart is computed in the browser by horoscope/engine/kundali.mjs. The
engine modules and the page's own assets are copied into one content-hashed
folder, because ES modules import each other by relative path and cannot
carry a per-file cache version.
"""

import json
import shutil

from ..assets import asset_version
from ..config import SITE_NAME
from ..listing import trail

ENGINE_FILES = ["kundali.mjs", "areas.mjs", "angas.mjs", "sky.mjs", "bs-core.mjs", "vendor/astronomy.mjs", "data/bs-months.json"]
PAGE_FILES = ["app.js", "explain.js", "places.json", "kundali.css"]


def kundali_endpoint(reader_endpoint: str) -> str:
    """The Worker's chart endpoint sits beside the literary reader's."""
    suffix = "/api/explain"
    return reader_endpoint[: -len(suffix)] + "/api/kundali" if reader_endpoint.endswith(suffix) else ""


def person_fields(index: int) -> str:
    # Date and time use inputmode="decimal": a phone's numeric pad has no
    # separator at all, the decimal pad has one (२०५५.४.१५, ७.३०).
    who = "तपाईं" if index == 0 else "जोडी"
    unpair = ('<button type="button" class="k-unpair">जोडी हटाउनुहोस्</button>' if index else "")
    i = index
    return f"""<fieldset class="kp" data-person="{i}"{" hidden" if i else ""}>
<legend>{who}</legend>
<div class="k-field"><label for="k{i}-name">नाम <span class="k-opt">ऐच्छिक</span></label>
<input type="text" id="k{i}-name" name="name" autocomplete="off" placeholder="{'जस्तै: आशा' if i == 0 else 'जस्तै: रोहन'}"> {unpair}</div>
<div class="k-field"><label for="k{i}-date">जन्म मिति</label>
<div class="k-datebox"><div class="k-with">
<input type="text" id="k{i}-date" name="date" inputmode="decimal" autocomplete="off" placeholder="जस्तै: २०५५/४/१५" aria-describedby="k{i}-dh">
<button type="button" class="k-pick" aria-label="पात्रोबाट छान्नुहोस्" aria-expanded="false" title="पात्रोबाट छान्नुहोस्"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="2.5" y="4" width="15" height="13.5" rx="2"/><path d="M2.5 8h15M6.5 2v4M13.5 2v4"/></svg></button>
<span class="k-seg k-cal" role="group" aria-label="संवत्"><button type="button" data-cal="bs" aria-pressed="true">वि.सं.</button><button type="button" data-cal="ad" aria-pressed="false">ई.सं.</button></span>
</div></div>
<p class="k-hint k-datehint" id="k{i}-dh" aria-live="polite"></p></div>
<div class="k-field"><label for="k{i}-tm">जन्म समय</label>
<div class="k-with k-time"><input type="text" id="k{i}-tm" name="tm" inputmode="decimal" autocomplete="off" placeholder="जस्तै: ७:३०" aria-describedby="k{i}-th">
<span class="k-seg k-ampm" role="group" aria-label="पूर्वाह्न वा अपराह्न"><button type="button" data-ampm="am" aria-pressed="true">पूर्वाह्न</button><button type="button" data-ampm="pm" aria-pressed="false">अपराह्न</button></span></div>
<p class="k-hint k-timehint k-time" id="k{i}-th" aria-live="polite"></p>
<label class="k-check"><input type="checkbox" name="notime"> समय थाहा छैन</label></div>
<div class="k-field"><label for="k{i}-place">जन्मस्थान</label>
<div class="k-placepick"><input type="text" id="k{i}-place" name="place" list="k-places" autocomplete="off" placeholder="जस्तै: काठमाडौं">
<p class="k-hint k-placehint" aria-live="polite"></p></div>
<div class="k-custom" hidden>
<input type="text" name="placename" aria-label="ठाउँको नाम" placeholder="ठाउँको नाम">
<div class="k-with k-coords">
<input name="lat" inputmode="decimal" aria-label="अक्षांश (उत्तर)" placeholder="अक्षांश, जस्तै २८.६">
<input name="lon" inputmode="decimal" aria-label="देशान्तर (पूर्व)" placeholder="देशान्तर, जस्तै ७७.२">
<input name="off" inputmode="decimal" aria-label="UTC भन्दा कति घण्टा अगाडि" placeholder="नेपाल भए खाली"></div>
<p class="k-hint">नेपालभित्रको ठाउँ भए समय-अन्तर खाली छोड्नुहोस्; जन्मेको बेलाको नेपाली घडी आफैँ लगाइन्छ। विदेशमा भए त्यसबेलाको घडी UTC भन्दा कति घण्टा अगाडि थियो लेख्नुहोस् (जस्तै भारत ५.५)।</p></div>
<label class="k-check"><input type="checkbox" name="custom"> सूचीमा नभएको ठाउँ</label></div>
<p class="k-err" role="alert"></p>
</fieldset>"""


def kundali_available(root) -> bool:
    """True when the engine, the page assets and the नामाक्षर table are all present."""
    needed = [root / "horoscope" / "engine" / f for f in ENGINE_FILES]
    needed += [root / "assets" / "kundali" / f for f in PAGE_FILES]
    needed.append(root / "horoscope" / "rashifal_templates.json")
    return all(p.exists() for p in needed)


def write_kundali_page(context, page):
    root = context.root
    engine = root / "horoscope" / "engine"
    source = root / "assets" / "kundali"
    if not kundali_available(root):
        print("kundali: engine or page assets missing — page skipped")
        return False
    templates = json.loads((root / "horoscope" / "rashifal_templates.json").read_text(encoding="utf-8"))
    namakshar = json.dumps(templates["namakshar"], ensure_ascii=False)

    sources = [engine / f for f in ENGINE_FILES] + [source / f for f in PAGE_FILES]
    version = asset_version("".join(p.read_text(encoding="utf-8") for p in sources) + namakshar)
    out = context.site / "kundali"
    if out.exists():
        shutil.rmtree(out)
    target = out / f"v-{version}"
    for name in ENGINE_FILES:
        (target / "engine" / name).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(engine / name, target / "engine" / name)
    for name in PAGE_FILES:
        shutil.copy(source / name, target / name)
    (target / "namakshar.json").write_text(namakshar, encoding="utf-8")

    endpoint = kundali_endpoint(context.reader_endpoint)
    endpoint_attr = f' data-endpoint="{endpoint}"' if endpoint else ""
    ai_note = ("""<p><b>व्याख्याको बटन:</b> ‘बुझाइदिनुहोस्’ थिचेमा मात्र जन्म मिति, समय र ठाउँ
(नाम होइन) नेपाली अभिलेखको सर्भरमा पठाइन्छ। सर्भरले चिना आफैँ फेरि निकालेर भाषा-मोडेललाई
ग्रहस्थितिको सार मात्र दिन्छ; जन्म विवरण सुरक्षित राखिँदैन, तर उस्तै ग्रहस्थितिका लागि लेखिएको
व्याख्या पुनः प्रयोगका लागि राखिन्छ।</p>""" if endpoint else "")

    # The form's fields stay disabled until app.js is ready. Disabled fields can
    # be neither focused nor submitted, so a form pressed before then, with
    # scripts off, or after a failed load can never be sent natively and put
    # birth details in a URL. A failed load says so instead of waiting forever.
    body = f"""{trail(("../", "गृह"), ("../patro/", "आजको पात्रो"))}<h1 class="k-h">चिना</h1>
<div id="kundali"{endpoint_attr}>
<noscript><p class="k-nojs">चिना लेख्न यो पृष्ठमा JavaScript चाहिन्छ।</p></noscript>
<p class="k-fail" id="k-fail" role="alert" hidden>चिना लेख्ने पृष्ठ पूरा खुल्न सकेन। इन्टरनेट जडान जाँचेर पृष्ठ फेरि खोल्नुहोस्।</p>
<form id="k-form" novalidate>
<fieldset class="k-all" disabled>
<div class="k-tabs" role="tablist" aria-label="कसको विवरण">
<button type="button" role="tab" class="k-ptab" aria-selected="true">तपाईं</button>
<button type="button" role="tab" class="k-ptab pair" aria-selected="false">जोडी <small>(गुण मिलन)</small></button>
</div>
{person_fields(0)}
{person_fields(1)}
<datalist id="k-places"></datalist>
<div class="k-go"><button type="submit" class="k-submit">चिना लेख्नुहोस्</button>
<small>गणना तपाईंकै उपकरणमा हुन्छ। विवरण यही ब्राउजरमा मात्र सुरक्षित रहन्छ। <button type="button" class="k-forget" hidden>विवरण मेटाउनुहोस्</button></small></div>
</fieldset>
</form>
<div id="k-result" hidden></div>
<div class="k-foot k-note">
<p>ग्रह स्थिति खगोलीय गणनाबाट निकालिएको हो (चित्रपक्ष अयनांश, सम्पूर्ण राशि भाव)। गुण मिलन
परम्परागत अष्टकूट पद्धतिअनुसार छ। यो खण्ड सांस्कृतिक जानकारी र मनोरञ्जनका लागि मात्र हो —
स्वास्थ्य, आर्थिक, वैवाहिक वा कानुनी निर्णयका लागि प्रयोग नगर्नुहोस्।</p>
{ai_note}</div>
</div>
<script type="module" src="v-{version}/app.js" onerror="document.getElementById('k-fail').hidden=false"></script>"""
    html = page(
        "चिना — जन्मकुण्डली र गुण मिलन · " + SITE_NAME,
        body,
        desc="जन्म मिति, समय र ठाउँबाट नेपाली चिना — लग्न कुण्डली, नवांश, विंशोत्तरी दशा, अष्टकवर्ग र गुण मिलन",
        css_depth=1,
        extra_head=f'<link rel="stylesheet" href="v-{version}/kundali.css">\n',
        active="patro",
        canon="kundali/",
    )
    (out / "index.html").write_text(html, encoding="utf-8")
    return True
