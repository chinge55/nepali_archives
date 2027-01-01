# From a scanned book to the archive

How a printed book becomes text in this archive: what whoever reads it must keep to, what they hand over, and how the
archive takes it in. It names no AI vendor, product, model, account or price, and needs none in particular.

The page image is always right. What an OCR or an agent writes is evidence for a faithful transcription, never a reason
to modernize spelling, punctuation, wording or structure.

**The software that reads the pages is not part of this repository.** Any program, or a patient person, can do that work.
The archive only asks that it was done as described here, and that it arrives in the form below. The software we used until
January 2027 is in the history of this repository, in the folder `ocr/`.

## At a glance

One real phrase, from Bhairav Aryal's काउकुती (printed page १४):

| | | | | | |
|---|---|---|---|---|---|
| Print | झर्रो | वियाकरन | र | ‘सबदका | कन्तूर’ |
| First OCR | **भर्रो** ✗ | वियाकरन | र | ‘सबदका | कन्तूर’ |
| Second OCR | झर्रो | वियाकरन | र | ‘सबदका | **कन्त्र’** ✗ |
| Archive | झर्रो | वियाकरन | र | ‘सबदका | कन्तूर’ |

Each OCR missed a word that the other read, and the page image decided. The author's own spellings
(वियाकरन, सबद) stay. Where ink hides a letter, as in `रह[?]`, nothing is guessed ([`gaps.md`](gaps.md)).

```mermaid
flowchart TD
    S[Scan: 69 pages] --> O1[First OCR]
    S --> O2[Second OCR]
    O1 & O2 --> P1[What is inside?]
    O1 & O2 --> P2[Are the pages in order?]
    O1 & O2 --> P3[Is a work already here?]
    P1 & P2 & P3 --> M[One plan: 12 works kept, 12 pages left out]
    M --> H1{{Human approves the plan}}
    H1 --> T[12 agents: the text, against the page]
    H1 --> F[12 agents: the footnotes]
    T & F --> Q[Check: 11 doubts]
    Q -->|doubt, at most twice| V[Another agent looks again]
    V --> Q
    Q --> H2{{Human approves the exact files}}
    H2 --> A[Archive: 5 unreadable places marked]
```

It is a graph, not a line: what stands on one level can run at the same time, and nothing opens before
everything above it is done. The two OCRs differ in 1,292 of 14,618 words. The numbers are those of that one
book (37 tasks). The same graph in pictures, for readers, is the site's
[`/ocr/`](https://www.nepaliarchives.org/ocr/) page. What follows holds for every book.

## What holds for every book

| Step | What must come out of it |
|---|---|
| Read | Two different OCRs, or two people, read every page on their own. Where they differ is where to look first; where they agree they can still both be wrong |
| Plan | Every page has a kind. Every text has its first and last page, its author, and a decision: kept or left out, and why. The printed page numbers were read from the pages, so that a shuffled scan shows. Works the archive already has are named |
| **First yes** | A person approves exactly this plan: rights, order of the pages, what is left out |
| Write | One reader for each whole text, never for a fixed number of pages cut without regard to the text, against the page images |
| Doubt | Every doubtful place is decided from the ink, enlarged, by somebody who did not write the text. Footnotes are looked for on their own. What nobody can read stays marked |
| **Second yes** | A person approves exactly the texts that are handed over, with everything that is still in doubt in front of them |

If a plan or a text changes after a yes, the yes no longer holds for it. Work that can run side by side may; without
several readers the steps are done one after another, each with a fresh eye. What counts is that nobody checks their own work.

### Faithful, and when to stop

- Stanza and verse numbers are written down only where they are printed. That a number should follow is no evidence.
- Jumps in the printed numbering and holes in a manuscript stay as they are.
- Running titles and page numbers are left out; the author's own notes and prefaces stay.
- What is missing in the print is `[…]` or `[?]`, never a guess: [`gaps.md`](gaps.md).
- What is still unclear after a second look goes to a person. It is never accepted in silence.
- A finished book is not a proofread one: `text.proofread` stays `false` until the whole text was held against the source again.

## What is handed over: `na-book/1`

One folder. Names of texts have only Latin letters, digits, `-` and `_`.

| File | What it holds |
|---|---|
| `book.package.json` | the list, see below |
| `NAME.txt` | the text, UTF-8: a blank line between paragraphs or stanzas, one line for each line of verse. The title is not in it |
| `NAME.json` | what is known about this text, see below |
| `NAME.pdf` | the pages this text stands on, and no others, in the order of the book |
| `book.pages.pdf` | the pages of all the texts together |

Covers, other people's prefaces and notes, and the pages of whoever made the scan are in none of the PDFs.

```json
{
  "form": "na-book/1",
  "source": {"file": "kitab.pdf", "sha256": "…", "pages": 69},
  "book": {"title": "नमुना", "byline": "फलानो लेखक"},
  "works": [{"name": "euta-katha", "title": "एउटा कथा", "kind": "prose", "pages": [7, 8, 9]}],
  "files": {"euta-katha.txt": "sha256 of the file", "book.pages.pdf": "…"}
}
```

`works` stands in the order of the book. `kind` is prose, verse, drama, mixed or null. Pages are those of the scan, from 1.
`files` names every file but this one. `book` may be null, for single pieces out of a magazine. Other keys are allowed and are
not looked at.

`NAME.json`, with the same page numbers; only `gaps` is required:

| Key | |
|---|---|
| `gaps` | one entry for every marker in the text, in its order: `marker`, `context` (stands once in the text), `page`, `cause`, `extent`, `conjecture`, as in [`gaps.md`](gaps.md) |
| `printed` | the printed number of each page: `{"7": "३"}` |
| `decisions` | every place that was decided: `page`, `before`, `chosen`, `after`, and `open: true` if it is still in doubt |
| `unsure` | what a reader doubted and nobody looked at again: `page`, `word` |
| `shared` | what else stands on a page that is kept: `page`, `title`, `by` |

## Taking it in

On a branch of its own, never on `main`:

```bash
python3 pipeline/import_book.py FOLDER --author AUTHOR_ID   # holds every file against its fingerprint, writes the sheet
python3 pipeline/import_book.py FOLDER                      # shows what would come in, and a sign for exactly that
python3 pipeline/import_book.py FOLDER --yes SIGN           # after a person's yes
```

The folder says what is printed. The sheet, `book.json` in the ignored `.ingest-work/books/`, says what only the archive can: author, rights, address,
genre, collection, publisher, the name of the source, one more sentence for the description. `??` stands where somebody still has to
say something; the program never fills it in itself. A word in the sheet that it does not know is refused, not passed over.

| In the sheet | |
|---|---|
| `rights` | `status` and `basis`. Filled in only if the author's other works all rest on a death more than 50 years ago. Anything else, such as a contribution, was said of those works only and has to be said anew ([`Rights.md`](../Rights.md)) |
| `adults_only` | of the book: true or false, has to be said. Of a text: the same, or null for "as the book" |
| `adults_chapters`, `notice` | of a text, as in `metadata.schema.json` |
| `"skip": "why"` | the text stays out |
| `"scan": false` | the text comes in, the pages it stands on do not |
| `pages_allowed` | `{"8": "why"}`: page 8 may be public although a text on it stays out |

No PDF comes in that shows a page of a text that stays out, neither the file of the whole book nor that of a neighbour on the same
page. A text that asks the reader's age never has a PDF, and no reason opens its pages.

What is shown before the yes: the rights, every new file, who may read each text, every place that is still in doubt or damaged, every
page on which somebody else's words stand too, and works that are perhaps here already. The texts come in unchanged, to the last byte.

The sign stands for the files, the commit message and the branch. If any of them changes, the yes no longer holds. Nothing that is
there is overwritten or taken away, not even a file that looks the same but was never committed. Everything comes in, as one commit of
exactly these files, or nothing does. It is never pushed.

`python3 pipeline/import_book.py --known` lists the titles and first lines of all works, for a tool that wants to ask first
whether a text is here already.
