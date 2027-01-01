"""Tracked web assets, content hashes, and common-site asset installation."""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re
import shutil

from .config import GENRE
from .context import BuildContext


def asset_version(content: str) -> str:
    return hashlib.sha1(content.encode("utf-8")).hexdigest()[:8]


def without_comments(name: str, source: str) -> str:
    """Drop CSS comments, or whole-line JS comments: readers need not download them.

    JS block comments stay: "/*" also occurs inside strings such as '/*/pdf/*'.
    """
    if name.endswith(".css"):
        return re.sub(r"/\*.*?\*/\n?", "", source, flags=re.S)
    return re.sub(r"^[ \t]*//.*\n", "", source, flags=re.M)


@dataclass(frozen=True)
class AssetBundle:
    css: str
    page_styles: dict[str, str]
    archive_css: str
    catalogue_css: str
    search_js: str
    near_js: str
    typing_version: str
    ui_js: str
    type_css: str
    patro_css: str
    patro_js: str
    pdf_reader_css: str
    pdf_reader_js: str

    @classmethod
    def load(cls, root: Path) -> "AssetBundle":
        source = Path(root) / "assets" / "site"

        def read(name: str) -> str:
            return (source / name).read_text(encoding="utf-8")

        # Both editors and archive search share the same module and data URLs.
        typing_version = asset_version("".join(
            f.read_text(encoding="utf-8") for f in sorted((root / "assets" / "type").glob("*"))
            if f.suffix in {".js", ".json"} and f.name != "package.json"
        ))
        near_js = read("near.js")
        search_js = read("search.js").replace("__TYPE_VERSION__", typing_version).replace(
            "__NEAR_VERSION__", asset_version(near_js)).replace(
            "__GENRE_MAP__",
            json.dumps(
                {genre: labels[0] for genre, labels in GENRE.items()},
                ensure_ascii=False,
            ),
        )
        return cls(
            css=read("style.css"),
            page_styles={key + "/": read(key + ".css") for key in ("author", "authors", "chhandas", "ocr", "stats")},
            archive_css=read("archive.css"),
            catalogue_css=read("catalogue.css"),
            search_js=search_js,
            near_js=near_js,
            typing_version=typing_version,
            ui_js=read("ui.js"),
            type_css=read("type.css"),
            patro_css=read("patro.css"),
            patro_js=read("patro.js"),
            pdf_reader_css=read("pdf-reader.css"),
            pdf_reader_js=read("pdf-reader.js"),
        )

    @property
    def css_version(self) -> str:
        return asset_version(self.css)

    @property
    def archive_version(self) -> str:
        return asset_version(self.archive_css)

    @property
    def catalogue_version(self) -> str:
        return asset_version(self.catalogue_css)

    @property
    def search_version(self) -> str:
        return asset_version(self.search_js)

    def search_script(self, up: str) -> str:
        return f'<script src="{up}search.js?v={self.search_version}" defer></script>\n'

    @property
    def ui_version(self) -> str:
        return asset_version(self.ui_js)


def install_common_assets(context: BuildContext, assets: AssetBundle) -> None:
    """Create the output root and install assets shared by generated pages."""
    root, site = context.root, context.site
    if site.exists():
        shutil.rmtree(site)
    site.mkdir(parents=True)

    font_face = root / "assets" / "fonts" / "fontface.css"
    css = (
        font_face.read_text(encoding="utf-8") + "\n" + assets.css
        if font_face.exists()
        else assets.css
    )
    for name, content in [
        ("style.css", css), ("archive.css", assets.archive_css),
        ("catalogue.css", assets.catalogue_css),
        ("search.js", assets.search_js), ("near.js", assets.near_js), ("ui.js", assets.ui_js),
    ]:
        (site / name).write_text(without_comments(name, content), encoding="utf-8")
    if context.reader_assistance:
        shutil.copytree(root / "assets" / "site" / "reader-assistance", site / "reader-assistance")

    verification = root / "assets" / "BingSiteAuth.xml"
    if verification.exists():
        shutil.copyfile(verification, site / verification.name)

    font_dir = site / "fonts"
    font_dir.mkdir(exist_ok=True)
    for source in sorted((root / "assets" / "fonts").glob("*.woff2")):
        if source.name == "nsd-devanagari-400.woff2" or f"fonts/{source.name}" in css:
            shutil.copy(source, font_dir / source.name)

    copyright_act = root / "pratilipi_adhikar_ain(2059).pdf"
    if copyright_act.exists():
        (site / "docs").mkdir(exist_ok=True)
        shutil.copy(
            copyright_act,
            site / "docs" / "pratilipi-adhikar-ain-2059.pdf",
        )

    logo = root / "assets" / "logo"
    for source_name, output_name in [
        ("favicon-48.png", "favicon.png"),
        ("favicon-180.png", "apple-touch-icon.png"),
        ("final-logo.png", "logo.png"),
        ("logo-pressed.png", "logo-pressed.png"),
        ("final-logo-dark.png", "logo-dark.png"),
        ("logo-pressed-dark.png", "logo-pressed-dark.png"),
        ("still.svg", "logo-still.svg"),
        ("hover-mark.svg", "logo-hover-mark.svg"),
        ("hover-book.svg", "logo-hover-book.svg"),
    ]:
        source = logo / source_name
        if source.exists():
            shutil.copy(source, site / output_name)

    pdfjs = root / "assets" / "pdfjs"
    if pdfjs.exists():
        output = site / "pdfjs"
        output.mkdir(exist_ok=True)
        for source in pdfjs.iterdir():
            if source.is_file():
                shutil.copy(source, output / source.name)
