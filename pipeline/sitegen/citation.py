"""Literary citations generated from work metadata.

The form follows MLA: full author names suit Nepali usage, and a missing
publication year is simply omitted instead of being guessed.
"""

from .config import SITE_NAME, SITE_URL
from .text import devnum

# Works published as whole books stand as titles; shorter pieces are quoted.
BOOK_GENRES = {"mahakavya", "khandakavya", "upanyas", "natak"}


def _sentence(value):
    return value if value.endswith((".", "?", "!", "…", "।")) else value + "."


def _quoted(title):
    title = title.replace("“", "‘").replace("”", "’")
    return f"“{_sentence(title)}”"


def inverted_author(name):
    """Family name first; a single name is kept as it is."""
    *given, family = name.split()
    return f"{family}, {' '.join(given)}" if given else family


def citation(meta, route, section=""):
    """Cite a work, or one section of it, without the reader's access date."""
    title = " ".join(meta["title"].split())
    parts = [_sentence(inverted_author(meta["author"]["name"]))]
    if section:
        parts += [_quoted(" ".join(section.split())), _sentence(title)]
    elif meta["genre"] and meta["genre"][0] in BOOK_GENRES:
        parts.append(_sentence(title))
    else:
        parts.append(_quoted(title))
    published = meta.get("first_published") or {}
    if published.get("bs"):
        parts.append(f"वि.सं. {devnum(published['bs'])}.")
    elif published.get("ad"):
        parts.append(f"ई.सं. {devnum(published['ad'])}.")
    parts.append(f"{SITE_NAME}, {SITE_URL}{route}.")
    source = (meta.get("source") or {}).get("name")
    if source:
        parts.append(_sentence(f"स्रोत: {' '.join(source.split())}"))
    return " ".join(parts)
