---
name: add-author
description: >-
  Onboard a NEW author into the archive: author dir + registry entry in
  the site config, rights-basis string, first works, and the stats stopword pass
  for their register. Use the first time works are added for an author that has
  no directory under archives/authors/ yet. Read AGENTS.md first.
---

# Add a new author

A new author needs five things beyond their first works:

## 1. Directory + id

`archives/authors/<author_id>/` — id is `[a-z0-9_-]`, natural-Nepali romanization
(`devanagari_slug.py`), matches `author.id` in every work's metadata. The author
block (id / name / name_roman) must be IDENTICAL across all their works.

## 2. Registry entry (code — `pipeline/sitegen/config.py`)

The display registry (`AUTHORS = {…}`, ~line 38) maps
`author_id → (देवनागरी name, Roman name, "birth–death")`:

```python
"lekhnath_paudyal": ("लेखनाथ पौड्याल", "Lekhnath Paudyal", "1884–1966"),
```

Convert each date from its Bikram Sambat day and month, never by subtracting 57:
पुस, माघ, फागुन and चैत mostly fall in the next AD year, and पुस १५ still falls in the
old one. Check a recorded weekday or lunar day against the converted date.

Unlisted authors fall back to metadata names (no life dates shown) — so the site
won't break without it, but add it.

**Add it before `process-book-archive`.** `book init` recognizes an author either
from an existing work's `metadata.json` or from this registry — and a brand-new
author has no works yet, so the registry entry is the only thing that resolves
them. Without it the run halts at `blocked_reason: unknown_author`; add the entry
and `book refresh-author <run-id>` releases it.

## 3. Rights-basis string (canonical per author)

Compose once, reuse verbatim in every work. Pattern (Nepal: Copyright Act 2059 =
life + 50 years; see Rights.md — there is NO rights.verified field, don't add one):

> "Author died <year>; long in the public domain (Nepal's Copyright Act 2059:
> life + 50 years)."

Only public-domain (died 50+ years ago) or permission-granted authors may be added.
If the author died less than ~60 years ago, double-check the arithmetic explicitly.

## 4. Stats stopword pass (after first works land)

Build the site, open `/stats/`, and inspect the **word cloud** and the author's
**signature-words column**. A new register (era, dialect, genre) surfaces its own
function/archaic words — e.g. Bhanubhakta's थिया/दिया/गर्या swamped his column until
added to `STATS_STOP` in `pipeline/stats.py`. Add ONLY grammar/auxiliary forms;
never content words (राम्, फूल stay).

## 5. A paragraph and a drawing (authors page)

- **Description — always.** Write one plain Nepali paragraph (200 to 560 characters) in
  `AUTHOR_NOTES` in `pipeline/sitegen/introductions.py`: birth, what they wrote, what a
  work or two is about, death, with years in वि.सं. Every claim needs two independent
  sources that you opened, or the author's own book. Leave out what the sources dispute,
  or say plainly that they differ; no praise ("best known", "first", "leading"). Let
  somebody who did not write the paragraph try to prove it wrong.
- Choose up to three works in `AUTHOR_WORKS` and the short name in `AUTHOR_SHORT`
  (both in `pipeline/sitegen/config.py`).
- **Drawing — only from a proven likeness.** A photograph counts when independent
  publishers name the person in it. Draw our own line portrait from it and save it as
  `assets/authors/<author_id>.svg`: `viewBox="0 0 100 120"`, black lines on a cream
  shape so that it works on a dark page, at most 2.4 KB after gzip, no embedded image.
  Compare it with the photograph side by side. Never publish the photograph itself.
- A new portrait also joins the picture of everyone at the top of the authors page: measure where
  the head begins and ends in it and add a line to `HEADS` in `pipeline/sitegen/pages/authors.py`
  (and to `BEHIND` when its shoulders are cut straight). Then look at the picture.
- Draw from the cleanest print you can find and look for a second one: stains and
  retouching on a poor copy turn into moustaches and shadows in the ink.
- Without such a photograph, never invent a face. The site shows `default.svg`, a reader
  behind an open book, by itself; put a line or two of the author's own writing, copied
  exactly from the archive's text, in `AUTHOR_LINES` for their own page. A traditional
  picture may be used only if its origin is known, and then `DRAWING_ORIGINS` must
  say on the page that it is not from life.
- List the sources of both in `assets/authors/README.md` under `## <author_id>`.
  `pipeline/tests/test_author_drawings.py` checks all of this.

## Then

Works themselves follow the normal paths (`add-web-work` for scraped pages,
`process-book-archive` for scan folders). Finish with `python3 pipeline/validate.py`
(it enforces author-dir == author.id) and the `ship` skill.
