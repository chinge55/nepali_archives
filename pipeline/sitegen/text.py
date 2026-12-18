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
              latin: bool = False) -> str:
    """Render source blocks without modernizing or filling missing text."""
    blocks = text_blocks(text)
    output = []

    def anchor_attribute(line):
        anchor = (line_anchors or {}).get(line)
        return f' id="{esc(anchor)}"' if anchor else ""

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


def _split_work(
    text: str, balance: bool = False, latin: bool = False
) -> list[tuple[str, str]] | None:
    """Split a long work only at printed sections, or balance huge unsectioned text."""
    blocks = text_blocks(text)

    def is_chapter(block: str) -> bool:
        first = block.split("\n", 1)[0].strip()
        return (
            len(block.splitlines()) <= 2
            and is_heading(first)
            and not re.match(r"^इति(?:\s|$)", first)
            and bool(CHAPTER_RE.search(first))
        )

    indexes = [index for index, block in enumerate(blocks) if is_chapter(block)]
    if len(indexes) >= 2 and len(text) > 8000:
        front = blocks[: indexes[0]]
        bounds = indexes + [len(blocks)]
        pages: list[tuple[str, str]] = []
        if (
            front
            and len("\n\n".join(front)) > 400
            and is_heading(front[0].split("\n", 1)[0].strip(), latin)
        ):
            pages.append(
                (front[0].replace("\n", " — "), "\n\n".join(front[1:]))
            )
            front = []
        for page_index, start in enumerate(indexes):
            body_blocks = blocks[start + 1 : bounds[page_index + 1]]
            if page_index == 0 and front:
                body_blocks = front + body_blocks
            pages.append(
                (
                    blocks[start].replace("\n", " — "),
                    "\n\n".join(body_blocks),
                )
            )
        return pages
    if balance:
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
