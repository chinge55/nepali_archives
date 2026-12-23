"""Faithful literary-text rendering and long-work pagination."""

from dataclasses import dataclass
import html
import re


def esc(value: str | None) -> str:
    return html.escape(value or "")


def is_heading(block: str, latin: bool = False) -> bool:
    """Recognize a printed section heading without inventing structure.

    Latin text counts only in a Latin-script work (``latin``), apart from an
    all-capitals line such as "CANTO ONE", which is a heading anywhere.
    """
    if "\n" in block or len(block) > 40:
        return False
    text = block.strip()
    if text.startswith("'") or text.endswith("'"):
        return False
    marker = re.fullmatch(r"\(([ऀ-ॿ])\)", text)
    if marker and not marker.group(1).isdigit():
        return True
    if not text or text[0] in "0123456789०१२३४५६७८९([‘’“”\"":
        return False
    if text[-1] in "।॥!?,.;:—–…‘’“”":
        return False
    if re.fullmatch(r"[A-Z]{2,}(?: [A-Z]{2,})+", text):
        return True
    letters = len(re.findall(r"[ऀ-ॿA-Za-z]" if latin else r"[ऀ-ॿ]", text))
    return letters >= 3 and (" " in text or letters >= 4)


_COLOPHON_RE = re.compile(r"^\s*(वि|बि)\.?\s*सं\.?\s*[०-९]")
_NBSP_PUNCT = re.compile(r" ([।॥!?])")
CHAPTER_RE = re.compile(
    r"काण्ड|सर्ग|सगैँ|अध्याय|विश्राम|विश्वाम|परिच्छेद|अङ्क|उल्लास|खण्ड|"
    r"सोपान|परिशिष्ट|विचार|अघिल्लो आधा|पछिल्लो आधा|CANTO|Canto"
)
# A closing line names the part it ends, as in "पहिलो अङ्क तमाम" or "इति पैह्लो अध्याय समाप्त भो."
# Joined act names (प्रथमोंक, पञ्चमोङ्क, सप्तमोऽङ्कः) and their interludes (षष्ठोङ्कको प्रवेशक).
_ACT_RE = re.compile(r"ोऽ?(?:ङ्क|ंक)(?:ः|को [बव]िष्कम्भक|को प्रवेशक)?$")
_NUMBER_WORDS = (
    "एक", "दुई", "तीन", "चार", "पाँच", "छ", "सात", "आठ", "नौ", "दश", "एघार", "बाह्र", "तेह्र", "चौध",
    "पन्ध्र", "सोह्र", "सत्र", "अठार", "उन्नाइस", "बीस",
)
_CLOSING_RE = re.compile(r"^इति(?:\s|$)|(?:तमाम|समाप्त|सकियो)(?:\s+(?:भयो|भो))?\s*[।.]?$")
DEVNUM = str.maketrans("0123456789", "०१२३४५६७८९")


def devnum(value: object) -> str:
    return str(value).translate(DEVNUM)


def _no_break_punctuation(value: str) -> str:
    return _NBSP_PUNCT.sub(" \\1", value)


def text_blocks(text: str) -> list[str]:
    """Whitespace-only lines separate stanzas; spacing inside lines is source text."""
    normalized = text.replace("\r\n", "\n")
    return [block.strip("\n") for block in re.split(r"\n(?:[^\S\n]*\n)+", normalized)
            if block.strip()]


def verse_line(line: str) -> str:
    """Keep source indentation as text while letting its visual width fit the screen."""
    match = re.match(r"^[^\S\n]+(?=\S)", line)
    if match:
        prefix = match.group()
        return (f'<span class="indent">{esc(prefix)}</span>'
                + _no_break_punctuation(esc(line[len(prefix):])))
    return _no_break_punctuation(esc(line))


def work_html(text: str, verse: bool, *, drama: bool = False, line_anchors: dict[str, str] | None = None,
              line_notes: dict[str, str] | None = None, latin: bool = False) -> str:
    """Render source blocks without modernizing or filling missing text.

    A note on a line is an attribute that CSS shows; it is never part of the text.
    """
    blocks = text_blocks(text)
    notes = dict(line_notes or {})
    output = []

    def anchor_attribute(line):
        anchor = (line_anchors or {}).get(line)
        note = notes.pop(line, None)    # a refrain is named once
        return (f' id="{esc(anchor)}"' if anchor else "") + (f' data-note="{esc(note)}"' if note else "")

    for block in blocks:
        if not block.strip():
            continue
        if _COLOPHON_RE.match(block):
            line = re.sub(r"\s+", " ", block.replace("\n", " ")).strip()
            output.append(f'<p class="colophon">{esc(line)}</p>')
        elif (is_heading(block, latin) and not (
            drama and re.match(r"^[^\n–—-]+\s*[–—-]", block)
        )) or (drama and re.fullmatch(r"[।॥\s]*दृश्य\s+[०-९0-9]+[।॥\s]*", block)):
            output.append(f'<h2 class="sec"{anchor_attribute(block)}>{esc(block)}</h2>')
        elif verse:
            lines = block.split("\n")
            if len(lines) > 1 and re.fullmatch(
                r"[०-९0-9]{1,4}", lines[0].strip()
            ):
                output.append(
                    '<div class="stanza snum"><span class="ln">'
                    f"{esc(lines[0].strip())}</span></div>"
                )
                lines = lines[1:]
            # Text extractors do not know that .ln is displayed as a block.
            # Keep source line boundaries in the DOM so search words cannot fuse.
            def render_line(line):
                return f'<span class="ln"{anchor_attribute(line)}>{verse_line(line)}</span>'

            rendered_lines = "\n".join(render_line(line) for line in lines)
            css_class = (
                "stanza snum"
                if re.fullmatch(r"[०-९0-9]{1,4}", block.strip())
                else "stanza"
            )
            output.append(f'<div class="{css_class}">{rendered_lines}</div>')
        else:
            # A play's cast and stage directions use explicit line boundaries.
            paragraph = _no_break_punctuation(esc(block).replace(
                "\n", "<br>\n" if drama else " "
            ))
            output.append(f'<p class="stanza">{paragraph}</p>')
    return "\n".join(output)


def _numbered_chapters(blocks: list[str]) -> list[tuple[str, str]] | None:
    """Split at chapters headed only by a number, when the printed run is complete from one."""
    for names, label in [
        ([devnum(n) for n in range(1, 200)], "भाग {}"), (list(_NUMBER_WORDS), "{}"),
    ]:
        starts = [index for index, block in enumerate(blocks) if block.strip() in names]
        if len(starts) < 3 or [blocks[i].strip() for i in starts] != names[: len(starts)]:
            continue
        pages = [
            (label.format(blocks[start].strip()), "\n\n".join(blocks[start + 1 : end]))
            for start, end in zip(starts, starts[1:] + [len(blocks)])
        ]
        front = blocks[: starts[0]]
        if front and is_heading(front[0]):
            pages.insert(0, (front[0], "\n\n".join(front[1:])))
        elif front:
            pages[0] = (pages[0][0], "\n\n".join(front) + "\n\n" + pages[0][1])
        return pages
    return None


def _split_by_numbers(label: str, blocks: list[str]) -> list[tuple[str, str]]:
    """Divide a chapter too large for one page at its printed section numbers."""
    starts = [i for i, block in enumerate(blocks) if re.fullmatch(r"[०-९]{1,3}", block.strip())]
    if sum(map(len, blocks)) <= 150000 or len(starts) < 3:
        return [(label, "\n\n".join(blocks))]
    groups: list[list[int]] = [[starts[0]]]
    for start, end in zip(starts, starts[1:] + [len(blocks)]):
        if start != groups[-1][0] and sum(map(len, blocks[groups[-1][0] : end])) > 60000:
            groups.append([start])
        elif start != groups[-1][-1]:
            groups[-1].append(start)
    if len(groups) > 1 and sum(map(len, blocks[groups[-1][0] :])) < 15000:
        last_group = groups.pop()
        groups[-1] += last_group
    pages = []
    for index, group in enumerate(groups):
        begin = 0 if index == 0 else group[0]
        end = groups[index + 1][0] if index + 1 < len(groups) else len(blocks)
        first, last = blocks[group[0]].strip(), blocks[group[-1]].strip()
        numbers = first if len(group) == 1 else f"{first}–{last}"
        pages.append((f"{label} {numbers}", "\n\n".join(blocks[begin:end])))
    return pages


def _split_work(
    text: str, balance: bool = False, latin: bool = False
) -> list[tuple[str, str]] | None:
    """Split a long work only at printed sections, or balance huge unsectioned text."""
    blocks = text_blocks(text)

    def is_chapter(block: str) -> bool:
        first = block.split("\n", 1)[0].strip()
        return (
            len(block.splitlines()) <= 2
            and is_heading(re.sub(r"^\[(.+)\]$", r"\1", first))
            and not _CLOSING_RE.search(first)
            and bool(CHAPTER_RE.search(first) or _ACT_RE.search(first))
        )

    def untitled_label(opening: list[str]) -> str:
        """Name an opening with no heading of its own from its closing line or first inner heading."""
        ending = re.sub(r"^इति\s+", "", opening[-1].strip())
        name = _CLOSING_RE.sub("", ending).strip()
        named = name != ending and "\n" not in name and CHAPTER_RE.search(name)
        if named:
            return name
        inner = (b for b in opening if is_heading(b, latin) and not re.match(r"\s*[-–—(\[]", b))
        return next(inner, "आरम्भ")

    indexes = [index for index, block in enumerate(blocks) if is_chapter(block)]
    if len(indexes) >= 2 and len(text) > 8000:
        front = blocks[: indexes[0]]
        bounds = indexes + [len(blocks)]
        pages: list[tuple[str, str]] = []
        if front and len("\n\n".join(front)) > 400:
            if is_heading(front[0].split("\n", 1)[0].strip(), latin):
                pages.append(
                    (front[0].replace("\n", " — "), "\n\n".join(front[1:]))
                )
            else:
                pages.append((untitled_label(front), "\n\n".join(front)))
            front = []
        for page_index, start in enumerate(indexes):
            body_blocks = blocks[start + 1 : bounds[page_index + 1]]
            if page_index == 0 and front:
                body_blocks = front + body_blocks
            pages += _split_by_numbers(blocks[start].replace("\n", " — "), body_blocks)
        return pages
    if balance:
        numbered = _numbered_chapters(blocks)
        if numbered:
            return numbered
        target = 20000
        pages = []
        current: list[str] = []
        size = 0
        number = 1
        for block in blocks:
            current.append(block)
            size += len(block)
            if size >= target:
                pages.append((f"भाग {devnum(number)}", "\n\n".join(current)))
                current, size, number = [], 0, number + 1
        if current:
            pages.append((f"भाग {devnum(number)}", "\n\n".join(current)))
        return pages if len(pages) >= 2 else None
    return None


@dataclass
class ReaderSection:
    label: str
    content: str
    number: int
    aliases: tuple[int, ...] = ()


def _heading_key(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def paginate_sections(text: str, balance: bool = False, latin: bool = False) -> list[ReaderSection] | None:
    """Keep existing content routes while joining heading-only split boundaries.

    A short poem is not an empty chapter. Nonempty heading-only material is
    joined only when followed by the same chapter heading. Exact redundant
    heading labels are represented once; all intervening source text is kept.
    """
    raw = _split_work(text, balance, latin)
    if not raw:
        return None
    pages = [ReaderSection(label, content, i) for i, (label, content)
             in enumerate(raw, 1)]
    result = []
    carried = []
    for index, section in enumerate(pages):
        blocks = text_blocks(section.content)
        following = pages[index + 1] if index + 1 < len(pages) else None
        same_heading = following and _heading_key(section.label) == _heading_key(following.label)
        heading_only = bool(blocks) and all(is_heading(block, latin) for block in blocks)
        originally_empty = not text_blocks(raw[index][1])
        if following and (originally_empty or (heading_only and same_heading)):
            # Imports can prepend a composite navigation label, then repeat its
            # parent heading and subtitle in the literary text. Keep the latter.
            represented = same_heading
            if not blocks and not represented:
                following_blocks = text_blocks(following.content)
                represented = bool(following_blocks) and _heading_key(section.label) == _heading_key(
                    following.label + " — " + following_blocks[0]
                )
            carried.extend(([] if represented else [section.label]) + blocks)
            following.aliases = section.aliases + (section.number,) + following.aliases
        elif originally_empty and result:
            # A trailing printed heading has no independent body. Retain it at
            # the end of the preceding section rather than inventing content.
            previous = result[-1]
            previous.content += "\n\n" + "\n\n".join(carried + [section.label] + blocks)
            previous.aliases += section.aliases + (section.number,)
            carried = []
        else:
            section.content = "\n\n".join(carried + blocks)
            carried = []
            result.append(section)
    return result


def reader_sections(text: str, rendered: str, latin: bool = False) -> list[ReaderSection] | None:
    """Use the same chapter boundaries in the reader and its optional source bundle."""
    indent_size = rendered.count('<span class="indent">') * len('<span class="indent"></span>')
    return paginate_sections(text, balance=len(rendered) - indent_size > 150000, latin=latin)


def paginate_work(text: str, balance: bool = False) -> list[tuple[str, str]] | None:
    """Compatibility view for callers that only need labels and literary text."""
    pages = paginate_sections(text, balance)
    return [(section.label, section.content) for section in pages] if pages else None
