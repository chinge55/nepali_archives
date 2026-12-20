"""Optional reading tools: reading list, citation, offline copies and text settings.

Everything runs in the reader's browser. Literary markup is never touched.
"""

from ..citation import citation
from ..config import SITE_NAME
from ..text import esc
from .pdf_choices import DOWNLOAD_ICON, _ICON_START

SAVE_ICON = _ICON_START + '<path d="M6 3h12v18l-6-4-6 4Z"/></svg>'
CITE_ICON = _ICON_START + '<path d="M10 7H4v6h4c0 2-1 3-3 4m15-10h-6v6h4c0 2-1 3-3 4"/></svg>'
SETTINGS_ICON = _ICON_START + '<path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>'
FOCUS_ICON = _ICON_START + '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg>'
NO_SCRIPT = "<noscript><style>.reading-tools{display:none}</style></noscript>\n"


def reading_head(assets, up, *, text):
    """Stylesheet and module; saved text settings apply before the first paint."""
    base = f"{up}reading/{assets.reading_version}/"
    early = f"<script>{assets.reading['early.js'].strip()}</script>\n" if text else ""
    return (f'<link rel="stylesheet" href="{base}reading.css">\n{early}{NO_SCRIPT}'
            f'<script type="module" src="{base}reader.js"></script>\n')


def _button(name, icon, label, extra=""):
    return f'<button type="button" data-tool="{name}"{extra}>{icon}<span>{label}</span></button>'


def _setting(name, label, less, more):
    return (
        f'<div class="rt-setting" role="group" aria-label="{label}"><span>{label}</span>'
        f'<button type="button" data-adjust="{name}" data-by="-1" aria-label="{less}">−</button>'
        f'<output data-value="{name}">१००%</output>'
        f'<button type="button" data-adjust="{name}" data-by="1" aria-label="{more}">+</button></div>'
    )


def reading_tools(meta, work_route, up, *, section=None, text=True):
    """Toolbar for a work, contents or section page; `text` adds display settings."""
    route = work_route + (f"{section.number}/" if section else "")
    cited = citation(meta, route, section.label if section else "")
    buttons = [
        _button("save", SAVE_ICON, "सूचीमा राख्नुहोस्"),
        _button("offline", DOWNLOAD_ICON, "अफलाइन राख्नुहोस्"),
        _button("cite", CITE_ICON, "उद्धरण", ' aria-expanded="false" aria-controls="rt-citation"'),
    ]
    settings = ""
    if text:
        buttons += [
            _button("settings", SETTINGS_ICON, "पढ्ने सेटिङ", ' aria-expanded="false" aria-controls="rt-settings"'),
            _button("focus-exit", FOCUS_ICON, "फोकस मोड बन्द गर्नुहोस्", " hidden"),
        ]
        settings = (
            '<div class="rt-panel" id="rt-settings" role="group" aria-label="पढ्ने सेटिङ" hidden>'
            + _setting("size", "अक्षरको आकार", "अक्षर सानो बनाउनुहोस्", "अक्षर ठूलो बनाउनुहोस्")
            + _setting("spacing", "हरफको दूरी", "हरफको दूरी घटाउनुहोस्", "हरफको दूरी बढाउनुहोस्")
            + '<div class="rt-bar">'
            + _button("focus", FOCUS_ICON, "फोकस मोड")
            + _button("reset", "", "पूर्ववत् गर्नुहोस्")
            + '<button type="button" class="rt-close">बन्द गर्नुहोस्</button></div>'
            '<p class="rt-hint">फोकस मोडमा <kbd>←</kbd> <kbd>→</kbd> ले अघिल्लो/अर्को पाठ खोल्छ, <kbd>Esc</kbd> ले बाहिर निकाल्छ।</p></div>'
        )
    return (
        f'\n  <section class="reading-tools" aria-label="पढ्ने साधन" data-path="{esc(work_route)}" '
        f'data-title="{esc(meta["title"])}" data-author="{esc(meta["author"]["name"])}" data-citation="{esc(cited)}">'
        f'<div class="rt-bar">{"".join(buttons)}<a class="rt-list" href="{up}reading-list/">मेरो पठन सूची</a></div>'
        '<p class="rt-status" role="status"></p>'
        '<div class="rt-panel" id="rt-citation" hidden><label for="rt-citation-text">उद्धरण (MLA शैली)</label>'
        '<textarea id="rt-citation-text" rows="4" readonly></textarea>'
        f'<button type="button" class="rt-close">बन्द गर्नुहोस्</button></div>{settings}</section>'
    )


def write_reading_list_page(context, page, assets):
    output = context.site / "reading-list"
    output.mkdir(exist_ok=True)
    base = f"../reading/{assets.reading_version}/"
    body = """<header class="page-heading">
<h1 tabindex="-1">मेरो पठन सूची</h1>
<p class="lead">पछि पढ्न राखिएका कृति। यो सूची यसै ब्राउजरमा मात्र रहन्छ; दर्ता चाहिँदैन।</p>
</header>
<p id="saved-status" class="meta" role="status"></p>
<p id="saved-empty" hidden>सूची अहिले खाली छ। कुनै कृति खोलेर “सूचीमा राख्नुहोस्” थिच्नुहोस्। <a href="../authors/">लेखकहरू हेर्नुहोस्</a></p>
<ul id="saved-works" class="works"></ul>
<p class="meta">अफलाइन राखिएको कृति इन्टरनेट नहुँदा पनि खुल्छ। PDF यसमा समावेश हुँदैन। ब्राउजरको डेटा मेटाउँदा सूची र अफलाइन प्रति दुवै मेटिन्छन्।</p>
<noscript><p>पठन सूची प्रयोग गर्न JavaScript चाहिन्छ।</p></noscript>"""
    (output / "index.html").write_text(
        page(
            f"मेरो पठन सूची — {SITE_NAME}", body,
            desc="यस ब्राउजरमा राखिएका र अफलाइन पढ्न मिल्ने कृतिहरूको सूची",
            css_depth=1, canon="reading-list/", noindex=True,
            extra_head=(f'<link rel="stylesheet" href="{base}reading.css">\n'
                        f'<script type="module" src="{base}list.js"></script>\n'),
        ),
        encoding="utf-8",
    )
