---
name: add-author
description: >-
  Onboard a NEW author into the archive: author dir + optional writer
  profile (author.json), rights-basis string, first works, and the stats stopword pass
  for their register. Use the first time works are added for an author that has
  no directory under archives/authors/ yet. Read AGENTS.md first.
---

# Add a new author

A new author needs four things beyond their first works:

## 1. Directory + id

`archives/authors/<author_id>/` — id is `[a-z0-9_-]`, natural-Nepali romanization
(`devanagari_slug.py`), matches `author.id` in every work's metadata. The author
block (id / name / name_roman) must be IDENTICAL across all their works.

## 2. Writer profile (data — `archives/authors/<author_id>/author.json`)

Optional: without it the page is built from work metadata (names, no life dates).
With it the writer gets dates, biographies, portrait, books and sources, and no
code change is needed. Use `archives/authors/devkota/author.json` as the model and
`author.schema.json` as the reference.

- Every date, paragraph and book cites `sources`; prefer scholarly books over
  encyclopaedias, and two independent sources for dates. Record disagreements.
- `names.ne` must equal `author.name` in the metadata (scoped search relies on it).
- Portraits: real, identified, with confirmed rights. Never generated or guessed.
  No clear rights for a cover → omit `cover`; a typographic one is drawn.
- Living writers: only a biography and photo they supplied or approved.
- `books` holds verified books only (`form` is required); single poems, stories and essays go
  in `famous_works`. A `featured` book needs a description and a `cover` or `cover_missing`.
  Cover rights `archive-scan` is only for page one of a scan the archive already publishes.
- `review.status`: `draft` never reaches the public site; `sourced` is published with every
  claim cited but no sign-off; only a person who has checked the facts sets `reviewed`. Preview:
  `python3 pipeline/build_site.py --draft-profiles`.

The older registry in `pipeline/sitegen/config.py` (`AUTHORS`, `AUTHOR_GROUPS`) still
covers writers who have no published profile. Don't add new writers there.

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

## Then

Works themselves follow the normal paths (`add-web-work` for scraped pages,
`process-book-archive` for scan folders). Finish with `python3 pipeline/validate.py`
(it enforces author-dir == author.id) and the `ship` skill.
