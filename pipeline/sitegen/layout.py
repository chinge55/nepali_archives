"""Shared HTML document shell and navigation."""

from dataclasses import dataclass

from .assets import AssetBundle
from .config import SITE_NAME, SITE_TAGLINE, SITE_TAGLINE_EN, SITE_URL
from .text import esc


@dataclass(frozen=True)
class PageRenderer:
    assets: AssetBundle

    def __call__(
        self,
        title,
        body,
        *,
        desc="",
        css_depth=0,
        extra_head="",
        active="",
        canon="",
        noindex=False,
        surface="",
    ):
        up = "../" * css_depth
        catalogue = surface in {"catalogue", "home"}
        surface_css = (
            f'<link rel="stylesheet" href="{up}catalogue.css?v={self.assets.catalogue_version}">\n'
            if catalogue else ""
        )
        page_kind = surface or active or "information"
        classes = ["archive-page", f"page-{page_kind}"]
        if catalogue:
            classes.append("catalogue-page")
        if surface == "home":
            classes.append("catalogue-home")
        body_attrs = f' class="{esc(" ".join(classes))}"'
        skip_link = '<a class="skip-link" href="#main-content">मुख्य सामग्रीमा जानुहोस्</a>\n'
        main_attrs = ' id="main-content" tabindex="-1"'
        canon_url = SITE_URL + canon
        desc = (
            f"{desc} · {SITE_TAGLINE_EN}"
            if desc
            else f"{SITE_TAGLINE} — {SITE_TAGLINE_EN}"
        )
        robots = (
            '<meta name="robots" content="noindex,follow">\n'
            if noindex
            else ""
        )
        og = (
            f'<link rel="canonical" href="{esc(canon_url)}">\n'
            '<meta property="og:type" content="'
            + (
                "article"
                if active == "works"
                and canon.startswith("authors/")
                and canon.rstrip("/").count("/") >= 2
                else "website"
            )
            + '">\n'
            f'<meta property="og:title" content="{esc(title)}">\n'
            f'<meta property="og:description" content="{esc(desc)}">\n'
            f'<meta property="og:url" content="{esc(canon_url)}">\n'
            f'<meta property="og:site_name" content="{SITE_NAME}">\n'
        )
        active_attrs = ' class="on" aria-current="page"'
        nav = "".join(
            f'<a href="{(up + href) or "./"}"'
            f'{active_attrs if active == key else ""}>{label}</a>'
            for key, href, label in [
                ("home", "", "गृह"),
                ("works", "authors/", "लेखकहरू"),
                ("type", "type/", "टाइप"),
                ("chhanda", "kavita-lekhan/", "कविता लेखन"),
                ("patro", "patro/", "पात्रो"),
                ("about", "about.html", "बारेमा"),
            ]
        )
        return f"""<!DOCTYPE html>
<html lang="ne">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>(function(){{try{{var t=localStorage.getItem('theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);if(localStorage.getItem('script')==='roman')document.documentElement.setAttribute('data-script-pending','');}}catch(e){{}}}})();</script>
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
{robots}<link rel="icon" type="image/png" href="{up}favicon.png">
<link rel="apple-touch-icon" href="{up}apple-touch-icon.png">
<link rel="preload" as="font" type="font/woff2" href="{up}fonts/nsd-devanagari-400.woff2" crossorigin>
<link rel="stylesheet" href="{up}style.css?v={self.assets.css_version}">
<link rel="stylesheet" href="{up}archive.css?v={self.assets.archive_version}">
{surface_css}{og}{extra_head}<script src="{up}roman.js?v={self.assets.roman_version}" defer></script>
<script src="{up}ui.js?v={self.assets.ui_version}" defer></script>
</head>
<body{body_attrs}>
{skip_link}<div id="prog" class="prog"></div>
<header class="site">
  <a class="brand" href="{up or './'}"><span class="brand-mark" aria-hidden="true"></span><span class="brand-name">{SITE_NAME}</span></a>
  <nav aria-label="मुख्य नेभिगेसन">{nav}</nav>
  <button id="script" class="themebtn scriptbtn" type="button" lang="en" aria-label="Roman Nepali ma hernuhos" title="Roman Nepali" data-keep-script>RN</button>
  <button id="themed" class="themebtn" type="button" aria-label="उज्यालो/अँध्यारो"></button>
</header>
<main{main_attrs}>
{body}
</main>
<footer class="site">
  <p>{SITE_NAME} — {SITE_TAGLINE}। सार्वजनिक डोमेन तथा अनुमतिप्राप्त कृतिहरू।</p>
  <p class="foot-en">{SITE_TAGLINE_EN}</p>
  <p class="foot-list"><a href="{up}reading-list/">मेरो पठन सूची</a></p>
</footer>
</body>
</html>
"""
