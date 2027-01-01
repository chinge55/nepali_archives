"""Shared HTML document shell and navigation."""

from dataclasses import dataclass

from .assets import AssetBundle
from .config import SITE_NAME, SITE_TAGLINE, SITE_TAGLINE_EN, SITE_URL
from .text import esc

# On a fresh visit a long list first lays out only what is on screen, and the rest once the page
# is idle, so the place kept for Back or reload is measured on true heights. Back, reload and
# section links need those heights from the start, so they (and no-script) skip the quick step.
# Safari does not hold the reader's place while heights change, so the script does it there.
# The authors page uses the same step to let its letters arrive before its drawings, and the
# home page to load its drawings only when the reader comes near them.
QUICK_LIST = """(function(){var r=document.documentElement;
if((performance.getEntriesByType('navigation')[0]||{}).type!=='navigate'||location.hash)return;
r.classList.add('quick');
function lift(){
var a=scrollY&&!CSS.supports('overflow-anchor','auto')&&document.elementFromPoint(innerWidth/2,innerHeight/2),
t=a&&a.getBoundingClientRect().top;
r.classList.remove('quick');
if(a)scrollBy(0,a.getBoundingClientRect().top-t);
}
addEventListener('load',function(){(window.requestIdleCallback||setTimeout)(function(){
var t=document.querySelector('.authors');
if(!t)return lift();
new IntersectionObserver(function(e,o){if(e[0].isIntersecting){o.disconnect();lift();}},{rootMargin:'99999px 0px 100px'}).observe(t);
});});})()"""

# The drawn covers of a list are fetched half a screen ahead of the reader, and not before the letters
# have come. The browser's own rule for lazy pictures reaches much further, furthest on a slow line:
# it asked for 36 covers where six were on the screen. Without this script that rule holds.
NEAR_COVERS = """(function(){if(!window.IntersectionObserver)return;
document.documentElement.classList.add('nearby');
var due=[],o=new IntersectionObserver(function(l){l.forEach(function(e){if(!e.isIntersecting)return;
o.unobserve(e.target);
if(due)due.push(e.target);else show(e.target);
});},{rootMargin:'50% 0px'});
function show(c){c.classList.add('near');c.querySelector('img').loading='eager';}
addEventListener('DOMContentLoaded',function(){document.querySelectorAll('.tile .art').forEach(function(c){o.observe(c);});});
addEventListener('load',function(){var d=due;due=0;d.forEach(show);});})()"""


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
        if catalogue or surface == "authors":
            surface_css = f"<script>{QUICK_LIST}</script>\n{surface_css}"
        if 'class="cover art"' in body:
            surface_css = f"<script>{NEAR_COVERS}</script>\n{surface_css}"
        # Single-page styles stay out of the shared stylesheet and need no extra request.
        if canon in self.assets.page_styles:
            surface_css += f"<style>{self.assets.page_styles[canon]}</style>\n"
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
                ("kundali", "kundali/", "चिना"),
                ("about", "about.html", "बारेमा"),
            ]
        )
        return f"""<!DOCTYPE html>
<html lang="ne">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>(function(){{try{{var t=localStorage.getItem('theme');if(t==='dark'||t==='light')document.documentElement.setAttribute('data-theme',t);}}catch(e){{}}}})();</script>
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
{robots}<link rel="icon" type="image/png" href="{up}favicon.png">
<link rel="apple-touch-icon" href="{up}apple-touch-icon.png">
<link rel="preload" as="font" type="font/woff2" href="{up}fonts/nsd-devanagari-400.woff2" crossorigin>
<link rel="stylesheet" href="{up}style.css?v={self.assets.css_version}">
<link rel="stylesheet" href="{up}archive.css?v={self.assets.archive_version}">
{surface_css}{og}{extra_head}<script src="{up}ui.js?v={self.assets.ui_version}" defer></script>
</head>
<body{body_attrs}>
{skip_link}<div id="prog" class="prog"></div>
<header class="site">
  <a class="brand" href="{up or './'}"><span class="brand-mark" aria-hidden="true"></span><span class="brand-name">{SITE_NAME}</span></a>
  <nav aria-label="मुख्य नेभिगेसन">{nav}</nav>
  <button id="themed" class="themebtn" type="button" aria-label="उज्यालो/अँध्यारो"></button>
</header>
<main{main_attrs}>
{body}
</main>
<footer class="site">
  <p>{SITE_NAME} — {SITE_TAGLINE}। सार्वजनिक डोमेन तथा अनुमतिप्राप्त कृतिहरू।</p>
  <p class="foot-en">{SITE_TAGLINE_EN}</p>
</footer>
</body>
</html>
"""
