"""A small index for finding a line in whatever spelling it is remembered (assets/site/near.js reads it).

Old poems are spelled differently from book to book and from site to site. Words are therefore folded: spellings
that sound alike become one key. Only the keys are folded, never a text. The index says on which pages a word stands
and comes in pieces of some 12 KB, so that a line is found on a slow connection too: a search loads the pieces of
its few longest words and then the pages themselves, to compare the whole line with the print.
"""

import hashlib
import html
import json
import math
import re
import unicodedata

FOLDER = "khoj"
PIECE = 40_000          # bytes before compression
COMMON = .5             # a word on more than half of the pages tells nothing: it is only named, without its pages

# Keep in step with FOLD in assets/site/near.js; a test folds the same words with both.
FOLD = [(re.compile(pattern), form) for pattern, form in (
    ("क्ष", "छ"), ("ज्ञ", "ग्य"), ("ऋ", "रि"), ("ृ", "्रि"), ("[ङञणनम]्(?=[क-ह])", ""), ("[ँंः़ऽ]", ""),
    (r"([क-ह])्\1", r"\1"), ("च्छ", "छ"), ("्", ""), ("ी", "ि"), ("ू", "ु"), ("ई|यि", "इ"), ("ऊ", "उ"), ("ये", "ए"),
    ("व", "ब"), ("[शष]", "स"), ("ण", "न"),
)]
WORD = re.compile("[\u0900-\u0963\u0966-\u097f\u200c\u200d]+")
BODY = re.compile(r'<div class="work [^>]*data-pagefind-body>(.*?)\n  </div>', re.S)
UNREAD = re.compile(r'<section\b[^>]*data-pagefind-ignore[^>]*>.*?</section>|<(script|style)\b.*?</\1>', re.S)
BREAK = re.compile(r"</?(?:br|p|div|h\d|li|ul|ol|table|tr|td|th|section|hr|blockquote)\b[^>]*>")
TAG = re.compile(r"<[^>]+>")


def fold(word: str) -> str:
    word = unicodedata.normalize("NFC", word).replace("\u200c", "").replace("\u200d", "").replace("ी", "ि")
    for pattern, form in FOLD:
        word = pattern.sub(form, word)
    return word


def page_words(page: str) -> list[str]:
    """The words of the text on a page that the search may read; none where the text is packed away."""
    body = BODY.search(page)
    if not body:
        return []
    text = TAG.sub("", BREAK.sub(" ", UNREAD.sub(" ", body[1])))
    return WORD.findall(html.unescape(text))


def write_line_index(context) -> None:
    pages, sizes, places, keys = [], [], {}, {}
    root = context.site / "authors"
    for path in sorted(root.rglob("index.html")):
        words = page_words(path.read_text(encoding="utf-8"))
        if not words:
            continue
        number = len(pages)
        pages.append(path.parent.relative_to(root).as_posix() + "/")
        # A long page holds almost any word by chance; the search weighs that (eight steps to a doubling).
        sizes.append(round(8 * math.log2(max(len(words), 60))))
        for word in words:
            key = keys.get(word)
            if key is None:
                key = keys[word] = fold(word)
            if key:
                found = places.setdefault(key, {})
                found[number] = found.get(number, 0) + 1

    # One line a word: its key, then the pages as steps from the one before; "*" where it stands often.
    pieces, starts, common, size = [[]], [], [], PIECE
    for key in sorted(places):
        if len(places[key]) > max(20, len(pages) * COMMON):
            common.append(key)
            continue
        steps, last = [], 0
        for number in sorted(places[key]):
            often = places[key][number]
            steps.append(f"{number - last:x}" + ("**" if often > 7 else "*" if often > 2 else ""))
            last = number
        line = key + " " + ",".join(steps)
        if size >= PIECE:
            pieces.append([])
            starts.append(key)
            size = 0
        pieces[-1].append(line)
        size += len(line.encode("utf-8"))
    texts = ["\n".join(piece) for piece in pieces[1:]]
    version = hashlib.sha256("\n\n".join(texts + pages).encode("utf-8")).hexdigest()[:8]
    folder = context.site / FOLDER / version
    folder.mkdir(parents=True, exist_ok=True)
    for number, text in enumerate(texts):
        (folder / f"{number}.txt").write_text(text, encoding="utf-8")
    (context.site / FOLDER / "pages.json").write_text(
        json.dumps({"version": version, "starts": starts, "common": common, "pages": pages, "sizes": sizes},
                   ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
