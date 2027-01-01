---
name: process-book-archive
description: >-
  Bring a scanned Nepali book into the archive: the plan and its rights, a faithful
  text checked against the ink, a person's two approvals, and one local commit
  through import_book.py. Read AGENTS.md first.
---

# Bring a scanned book into the archive

Cardinal rule: **preserve, don't rewrite**. The page images are the source of truth; what an OCR or an agent says is a hint.

The book is read **outside this repository**, with any tool that keeps to [`docs/ocr-workflow.md`](../../docs/ocr-workflow.md).
It hands over one folder (`na-book/1`), and `pipeline/import_book.py` takes that in. This skill holds what we have learnt about both halves.

Never approve for the person: not the plan, not the texts, not the import. Show them the whole file or list, and wait.

## 1. Before anything is read

- **Rights.** The author's death date decides (`Rights.md`; `sources/author-catalogue/` has dates). A new author first goes through `add-author`.
- **Is it here already?** `python3 pipeline/import_book.py --known` lists every title and first line. Give that list to the tool if it can use one.
- **Branch.** A book never goes straight to `main`.

## 2. The plan (first approval)

- Every page gets a kind, every text its range, its author, and a reason if it is left out. Other people's prefaces, notes and
  introductions stay out; **the author's own preface stays in**.
- **Read every printed page number from the page image.** Scans can be shuffled, and OCR mangles lone digits. A jump in the PDF is
  not a hole in the book until the printed numbers say so.
- Only public-domain pages are kept as scans. No covers (we draw our own), no publisher's pages, no credits of whoever scanned it.

## 3. The text

**One reader for one whole text** (poem, सर्ग, essay), with its full range of pages. This is the most important lesson: windows of a fixed
number of pages drop, join and misnumber stanzas at every seam.

Rules for the reader: verse lines and paragraphs as printed; numbers of stanzas on their own line, read from the image, never
inferred, never the OCR's `रर` or `3१`; no running titles or page numbers; । ॥ ! ? ऽ hyphens and the printed ‘ ’ “ ” kept; nothing modernized.
The title is not the first line of the text. A closing credit (magazine, date, place, signature) is the last block, line by line, the
**left column from top to bottom, then the right one**.

What goes wrong, and has to be looked for afterwards:

- **Numbering** that does not run 1..N: a real hole in the print stays and is named in the description; anything else is a mistake of the reader, and the text is read again.
- **Invented structure:** a reader gave a canto of लुनी the numbers (१)–(७), which the print does not have.
- **Lost footnotes:** small notes at the foot of a page vanish together with their marks. Somebody looks at every page foot and does nothing else. The notes go into a `टिप्पणी` section at the end.
- **Small marks:** ँ or ं, ब or व, झ or भ, ङ्क or ङ्ग. They are lost when a page image is made smaller for viewing. Decide them only on words
  enlarged about four times, shown at true size, **from the ink only**. This found some 20 errors in जय भुँडी after everything else had passed.
  A cup with a dot over the vowel sign is ँ, a plain dot is ं; a worn व looks like ब; some type draws झ like भ. An odd spelling in clear ink stays (कांमकुरो, परें).
- **Missing print** is a gap, not a guess: [`docs/gaps.md`](../../docs/gaps.md). A mark that is merely small is not a gap.

Whoever wrote a text does not check it. Their words about a doubtful place stay on record as they gave them.

The person then approves the finished texts, with the list of what is still in doubt (second approval).

## 4. Into the archive

```bash
python3 pipeline/import_book.py FOLDER --author AUTHOR_ID   # checks every file, writes the sheet, says what is open
python3 pipeline/import_book.py FOLDER                      # shows what would come in, with a sign
python3 pipeline/import_book.py FOLDER --yes SIGN           # only after the person's yes to exactly that
```

Fill in the sheet where `??` stands. Ask the person what you do not know; do not guess a publisher or a source.

- `genre`: for the whole book, or for one text. The first one decides how it is shown: `nibandha`, `katha`, `upanyas` are prose, everything else is verse.
- `collection`: exactly the name it has on the site, if the book is there already; it becomes the sentence `From the collection X.`
  `null` for a book that is one work; then `note` says in a sentence or two what it is.
- `source`: title, edition, publisher, year, who digitized it. `{pages}` is replaced by the printed pages of each text.
- `id` and `title_roman` are suggestions of `devanagari_slug.py`. Look at each.
- A text that is **here already** gets `"skip": "why"`; add the collection sentence to the existing description instead of a second copy.
- **Who may read it** comes first. `adults_only` has to be said for every book: raise unsuitable content with the person at once, do not write `false` unread.
  Such a text gets `"adults_only": true` (or `adults_chapters`) and a `notice` in the person's words; its PDF then stays out by itself.
  `"scan": false` alone keeps only the pages out: the text would still be open to everybody. What nobody may read gets `skip`.
- **Rights** are filled in only where they come from the author's death. For a contribution, ask what was given, and for which works.
- “May this page be public?”: somebody else's words stand on a page that is kept. The person decides; if not, `"scan": false`.
- “Would show what stays out”: a text that is left out stands on the same page. If that page may be public, for example because
  the text is here already, say why in `pages_allowed`; otherwise `"scan": false`.

The sign changes when a file, the message or the branch changes; then show it again. If the command was broken off, give it again. It
validates the whole archive, commits only the new files, and never pushes.

## 5. Afterwards

- Look at the pages (`verify-site-change`): verse or prose, headings, numbering.
- New author: read `/stats/` for words that belong in `stats.STATS_STOP` (`add-author`).
- `text.proofread` stays `false`; proofreading is the `proofread-work` skill. A collection may get a cover (`draw-cover`).
- Push only when the person asks (`ship`).
