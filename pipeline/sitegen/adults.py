"""Works for readers of 18 and over (`adults_only` in metadata.json).

The page of such a work carries the question about age and no line of the text. The text lies
beside it, packed in patha.bin, and assets/site/age.js opens it once the reader has said that
they are 18. It is in no search index, sitemap or download, and nothing can send it out for an
explanation. A static site cannot check an age: this keeps the text from being met by chance
and asks for a clear answer.

Where a long work has one such chapter (`adults_chapters`), only that chapter is closed. The
question stands in its place, between the chapters before and after it, and nowhere else is
anything said about it: a mark on the contents page or in a list would only draw the curious.
"""

import gzip
import re

from .assets import asset_version, without_comments
from .text import esc

SEALED = "patha.bin"
MARK = '<span class="adult" title="१८ वर्ष पुगेका पाठकका लागि मात्र">१८+</span> '
# Where a reader under 18 is sent: Devkota's own book for children, and poems for children.
CHILDREN = ("collections/sunako_bihan_balasahitya/", "genres/balkavita/")


_CHAPTER_NUMBER = re.compile(r"[०-९]+")


def closed_chapters(meta, text):
    """[(section, chapter, text of the chapter)] for `adults_chapters`.

    A chapter begins after a line that holds only its number, below the heading of its section,
    and ends before the line with the next number.
    """
    lines, found = text.split("\n"), []
    for place in meta.get("adults_chapters") or []:
        section, chapter = place["section"], place["chapter"]
        where = f"adults_chapters: {section}, {chapter}"
        starts = [index for index, line in enumerate(lines) if line.strip() == section]
        if len(starts) != 1:
            raise ValueError(f"{where}: the section heading must stand exactly once in the text")
        numbers = [(index, line.strip()) for index, line in enumerate(lines)
                   if index > starts[0] and _CHAPTER_NUMBER.fullmatch(line.strip())]
        position = next((n for n, (_, number) in enumerate(numbers) if number == chapter), None)
        if position is None or [int(number) for _, number in numbers[:position + 1]] != list(range(1, position + 2)):
            raise ValueError(f"{where}: no such chapter in this section")
        following = numbers[position + 1] if position + 1 < len(numbers) else None
        if following is None or int(following[1]) != int(chapter) + 1:
            raise ValueError(f"{where}: the last chapter of a section cannot be closed yet")
        body = "\n".join(lines[numbers[position][0] + 1:following[0]]).strip("\n")
        if not body.strip() or text.count(body) != 1:
            raise ValueError(f"{where}: the chapter must have a text of its own")
        found.append((section, chapter, body))
    return found


def offers_files(meta):
    """A file (PDF, EPUB, TXT) cannot ask an age, so none is offered where a question must come first."""
    return not (meta.get("adults_only") or meta.get("adults_chapters"))


class AdultGate:
    def __init__(self, root):
        folder = root / "assets" / "site"
        self.css, self.js = (without_comments(name, (folder / name).read_text(encoding="utf-8"))
                             for name in ("age.css", "age.js"))

    def install(self, site):
        (site / "age.css").write_text(self.css, encoding="utf-8")
        (site / "age.js").write_text(self.js, encoding="utf-8")

    def head(self, up):
        return ('<meta name="rating" content="adult">\n<meta name="archive-reader" content="adults-only">\n'
                + self.files(up))

    def files(self, up):
        return (f'<link rel="stylesheet" href="{up}age.css?v={asset_version(self.css)}">\n'
                f'<script src="{up}age.js?v={asset_version(self.js)}" defer></script>\n')

    def question(self, meta, genre_name, up):
        """The question, the answer to a reader under 18, and the bar that closes the text again."""
        kind = esc(genre_name or "कृति")
        book, poems = (up + place for place in CHILDREN)
        return f"""<section class="age" aria-labelledby="age-question">
<div class="age-ask">
<div class="age-top"><p class="age-mark" aria-hidden="true">१८+</p>
<h2 id="age-question">यो {kind} १८ वर्ष पुगेका पाठकका लागि मात्र हो</h2></div>
<p class="age-back">१८ वर्ष पुग्नुभएको छैन भने कृपया यहीँबाट फर्किनुहोस्। यो किताब अहिले तपाईंका लागि होइन।</p>
<p>{esc(meta["notice"])}</p>
<div class="age-answers"><button type="button" data-age="no" disabled>म १८ वर्ष पुगेको छैन</button><button type="button" data-age="yes" disabled>म १८ वर्ष पुगिसकेँ र यो पढ्न सहमत छु</button></div>
<p class="age-trouble" role="status"></p>
<noscript><p>पाठ खोल्न ब्राउजरमा JavaScript चल्नुपर्छ।</p></noscript>
</div>
<div class="age-no" hidden>
<h2 tabindex="-1">साँचो भन्नुभएकोमा धन्यवाद!</h2>
<p>यो किताब १८ वर्ष पुगेपछि पढ्नुहोला। हतार छैन, किताब यहीँ रहन्छ। अहिले तपाईंकै लागि लेखिएका यी पढ्नुहोस्:</p>
<ul><li><a href="{book}"><b>सुनको बिहान</b><span>लक्ष्मीप्रसाद देवकोटाका बालकविता</span></a></li><li><a href="{poems}"><b>बालकविता</b><span>सबै लेखकका बालकविता एकै ठाउँमा</span></a></li></ul>
</div>
<p class="age-bar" hidden><span><b>१८+</b> यो पाठ १८ वर्ष पुगेका पाठकका लागि मात्र हो।</span> <button type="button" data-age="close">पाठ बन्द गर्नुहोस्</button></p>
</section>
"""

    def close_chapter(self, folder, html, chapter_html, kind):
        """The page of a section with one chapter packed away and the question standing in its place."""
        if html.count(chapter_html) != 1 or (folder / SEALED).exists():
            raise ValueError(f"{folder}: cannot close one chapter of this page")
        return html.replace(chapter_html, f"""<section class="age age-part" aria-labelledby="age-question" data-pagefind-ignore="all">
<div class="age-ask">
<h2 id="age-question">यो अध्याय १८ वर्ष पुगेका पाठकका लागि हो</h2>
<p>यसका केही अंश कलिला पाठकका लागि उपयुक्त छैनन्। १८ वर्ष पुग्नुभएको छैन भने कृपया यो अध्याय छोडेर अघि बढ्नुहोस्।</p>
<div class="age-answers"><button type="button" data-age="no" disabled>म १८ वर्ष पुगेको छैन</button><button type="button" data-age="yes" disabled>म १८ वर्ष पुगिसकेँ र यो पढ्न सहमत छु</button></div>
<p class="age-trouble" role="status"></p>
<noscript><p>यो अध्याय खोल्न ब्राउजरमा JavaScript चल्नुपर्छ।</p></noscript>
</div>
<div class="age-no" hidden>
<h2 tabindex="-1">साँचो भन्नुभएकोमा धन्यवाद!</h2>
<p>यो अध्याय १८ वर्ष पुगेपछि पढ्नुहोला।</p>
<a href="#age-next">अर्को अध्यायबाट अघि बढ्नुहोस्</a>
</div>
<p class="age-bar" hidden><span>यो अध्याय १८ वर्ष पुगेका पाठकका लागि हो।</span> <button type="button" data-age="close">अध्याय बन्द गर्नुहोस्</button></p>
</section>
<div class="after-age" data-pagefind-ignore="all" hidden><div class="{kind}" {self.seal(folder, chapter_html)}></div></div>
<span id="age-next"></span>""")

    @staticmethod
    def seal(folder, html):
        (folder / SEALED).write_bytes(gzip.compress(html.encode("utf-8"), 9, mtime=0))
        return f'data-sealed="{SEALED}"'


def without_files(meta):
    """The record of a work without its PDFs, which have pages of their own on the site."""
    return {**meta, "formats": {**(meta.get("formats") or {}), "pdf": None},
            "source": {**(meta.get("source") or {}), "pdf": None, "pdf_editions": []}}


def unseal(path):
    return gzip.decompress(path.read_bytes()).decode("utf-8")
