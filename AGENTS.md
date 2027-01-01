# AGENTS.md — working notes for agents

**Nepali Archives**: preserve & digitize public-domain Nepali literature as plain
files, served by a static reader site. Charter: [`mission.MD`](./mission.MD).
Repo layout, metadata fields, and pipeline stages: [`README.md`](./README.md).
This file is the operational guide: how to run things, the conventions you must
follow, and the gotchas that aren't obvious from the code.

## Cardinal rule: preserve, don't rewrite

Transcriptions are **faithful to the source** — fix OCR/scrape errors only, never
modernize spelling, punctuation, or wording. Period/variant spellings stay as
printed (e.g. `जूवा`, `गौरीशंकर`, `मर्दगद्य`). Proofreading is a **separate, flagged
stage** (`text.proofread`); until then every work is `proofread:false` (the pre-public
gate). Only `public-domain` / `permission-granted` works are published (`rights.status`);
the archive's rights position is stated in `Rights.md` + `LICENSE`.

Rights call for scanned books: **exclude modern/editorial front matter** — other
people's prefaces/forewords/intros, post-1959, copyrighted — but **keep the
author's own prefaces** (e.g. Devkota's भूमिका / author's notes are public domain).

## Environment & tools

- **OCR**: `~/miniconda3/envs/archive_env/bin/tesseract` (5.5.2, lang `nep`). Not on
  the default PATH — call the full path. `pdf2image`/`pytesseract`/`PIL` are also in
  `archive_env` if you prefer.
- **Render PDF pages**: `pdftoppm -r 300 -png …` (`/usr/bin/pdftoppm`, poppler). For
  PDFs ≥100 pages, output is zero-padded to 3 digits (`pg-007.png`), else 2 (`pg-07`).
- **Slice a PDF**: `gs -dFirstPage=A -dLastPage=B -sDEVICE=pdfwrite …`.
- **EPUB**: `pandoc` 3.10 is on PATH (`~/miniconda3/bin/pandoc`); `build_formats.py`
  uses it automatically.
- **Font subset**: `fonttools` 4.63 + `brotli` available locally (NOT in CI).
- **Schema validation**: `jsonschema` 4.26 (`python3 -c "import jsonschema; …"`).
- Plain `python3` runs every `pipeline/*.py` (stdlib only, except `from_html` /
  `kavitakosh_*` which need bs4+lxml, and `subset_fonts` which needs fonttools).

## Pipeline & build/verify/deploy

Per-work text extraction (Stage 1): `extract.py` (PDF text layer) · `ocr.py`
(Tesseract scans) · `from_html.py` (one scraped page) · `kavitakosh_crawl.py` +
`kavitakosh_build.py` (Kavita Kosh trees). **Scanned books** are read and proofread outside this
repository, with any tool that keeps to [`docs/ocr-workflow.md`](docs/ocr-workflow.md); they arrive as one folder, and
`import_book.py` takes it in: it checks every file, asks for what only the archive can say (author, rights, who may read it, address, genre),
shows exactly what would come in, and commits only after a person's yes to that. It never pushes. See the
`process-book-archive` skill.

**The repo holds ONLY sources** — `text.txt`, `metadata.json`, the source PDF/HTML.
Every build artifact (`reader.html`, `reader.epub`, `archives/index.json`, the
`assets/fonts/*.woff2` subset, `site/`) is **git-ignored and rebuilt by CI on every push**
(`.github/workflows/deploy.yml`), so **you never commit build output** — just the sources.
After editing/adding a work, the only tracked changes should be `text.txt` / `metadata.json`
/ the source file.

CI deploy runs the **full pipeline** from sources → GitHub Pages → **www.nepaliarchives.org**:
```
build_index.py → build_formats.py --all → build_site.py → subset_fonts.py → build_site.py → npx pagefind
```
`build_site.py` is the stable CLI; its implementation is split by responsibility under
`pipeline/sitegen/`, with tracked web sources under `assets/site/`. The builder also calls
`pipeline/stats.py` to regenerate the `/stats/` page
("अभिलेख एक नजरमा" — corpus graphs/word-frequency, build-time SVG/CSS only) every build.
Adding a new *author*? skim `stats.STATS_STOP` so its register's function words don't
pollute the word cloud. `--archive-base <url>` makes downloads point at an external store
(default = self-contained site).

To **preview locally** (optional — CI is authoritative), run that same sequence; or just the
relevant subset (`build_index.py` then `build_formats.py <dir>` then `build_site.py`).

**Verify** (CI does this on PRs via `pipeline/validate.py`, sitegen unit/fixture tests,
a dry-run build, and `pipeline/check_site_links.py site`): all
`metadata.json` validate against `metadata.schema.json`; dir name == `id` == `[a-z0-9_-]`,
author dir == `author.id`; `text.txt` non-empty in its `script` (Devanagari, or Latin with a declared
`language`); `rights.status` ∈
{public-domain, permission-granted}; `build_site.py` runs clean.

## Conventions you must follow

- **Slugs / `id`**: a work dir name == its `id` == `[a-z0-9_-]`; author dir ==
  `author.id`. Generate slugs with `pipeline/devanagari_slug.py` (`slugify`,
  `romanize`) — **natural-Nepali romanization** (drop word-final inherent schwa
  unless after a conjunct; व→b, श/ष→sh). NOT Harvard-Kyoto. Slugs are best-effort; review them.
- **metadata.json**: conform to `metadata.schema.json` (no `rights.verified` field — the
  rights-verification gate was dropped; `Rights.md` + `LICENSE` state the position). Author
  block is fixed per author; Devkota rights basis is the canonical string ("Author died
  1959; Nepal's Copyright Act 2059 grants life + 50 years, expiring 2009.").
- **index.json**: generated by `build_index.py` only. It maps `author` =
  `author.name_roman`; `collection` = parsed from the description's
  `From the collection X; Y.` (terse phrasing **required** for the regex — put it as
  the first sentence, rich text can follow); `source` = `source.name` only when
  `source.url` is set, else null; `formats` = non-null format keys. Order is cosmetic
  (build_site re-sorts), so don't worry if it reshuffles.
- **An author's own work in another language** (e.g. Devkota's English *Shakuntala*): `script: "Latin"`,
  `language: "en"`, and `companion_of: "<host id>"` naming the same author's Nepali work. The site
  lists it beneath that work (not as a separate entry), links the two pages both ways, marks only the
  literary text `lang="en"` (site chrome stays Nepali), and treats all-capitals lines such as
  `CANTO ONE` as chapter headings. It is the author's own text — never a translation by others.
- **Reader introductions**: optional `summary` is reviewed Nepali context, separate from the
  original text. Without it, the page shows no introduction; a factual author/genre/collection
  line is derived only for the page description and the search index.
  Genre introductions live in `pipeline/sitegen/introductions.py`.
- **Listing pages** (home, authors, genres, collections, metres): all are built from the shared
  parts in `pipeline/sitegen/listing.py` (path, page head, rows, search field, index). Change a
  part there, never on one page alone; the design is described in `DESIGN.md`. A place to enter is
  a tile, a work to read is a row. The works and books the home page suggests are `HOME_WORKS` and
  `HOME_BOOKS` in `config.py`.
- **Search** (`assets/site/search.js`, `near.js`; `pipeline/sitegen/lines.py`): old poems are spelled differently from
  book to book and site to site, so a line in Nepali letters is found in whatever spelling it is typed. Words are folded
  (ह्रस्व/दीर्घ, ब/व, श/ष/स, हलन्त, इ/यि) for comparing only; texts and quotations always show the print. The build writes
  a small index, `khoj/`, in pieces of some 12 KB; such a search never loads the large Pagefind index, which serves
  single words, quoted searches and Roman typing. When a result is not the line that was typed, the page says so. The
  folding stands in `lines.py` and `near.js` alike and a test compares them. `search.cjs` tries 60 real lines
  (`search-lines.tsv`); figures are in `pipeline/tests/browser/search-benchmark.md`. Every first search loads the list of
  titles (`search-index.json`), so it holds only what finds and names a work; the descriptions lie in `search-notes/`, in
  pieces of 16, and come for the rows near the screen. A row keeps their place, so that nothing moves under a finger.
- **Collections** (published anthologies, e.g. सुनको बिहान, लक्ष्मी निबन्ध सङ्ग्रह)
  are NOT made into a work — each member is a standalone work whose description names
  the collection. Don't duplicate a work already in the archive; add the collection
  tag to its existing description instead.
- **Covers** (`pipeline/sitegen/covers.py`): a collection may have a cover drawn by us in `assets/covers/`
  (`<collection slug>.svg` and its record `.json`). Everything shown rests on a quoted line of the book, a
  test compares each quote with `text.txt`, and the pages say it is not the original cover. A corrected
  text may therefore need its quote corrected in the record. Use the `draw-cover` skill.
- **text.txt rendering** (`pipeline/sitegen/text.py`):
  - verse vs prose is decided by `genre[0]`: prose = `{upanyas, katha, nibandha}`, everything
    else renders as verse. So an essay must have `genre[0]=="nibandha"`.
  - blank-line-separated blocks = stanzas/paragraphs; a short standalone word-like
    line = a section heading (`<h2 class=sec>`). **A heading and its subtitle need a
    blank line between them** or they fuse into one block and render as verse.
  - a trailing line matching `वि./बि. सं. <digit>…` renders as a muted source colophon.
  - stanza/श्लोक numbers go on their own line adjacent to the stanza, exactly as
    printed; section/canto headers on their own line.
  - **Long works auto-paginate** (`paginate_work`): a work whose rendered HTML > 100 KB
    is split into a contents (सूची) page + one page per section, when it has ≥2 "chapter"
    headings matching `काण्ड|सर्ग|अध्याय|विश्राम|…` (the heading becomes the section page's
    h1). Each section page gets prev/next + ← सूची. Huge works with no such headings
    (>150 KB) size-balance into भाग pages; everything else stays a single page. So section
    titles in text.txt should use those keywords to paginate cleanly (a bare ordinal like
    "प्रथम" won't trigger it). Downloads (PDF · EPUB · TXT) live at the bottom of the
    single/सूची page.
- **Top of a work page**: title, one line of facts, the reviewed description, then one row of plain
  links (`.tools`: read the PDF, download it, and the explanation when enabled), then the text. Nothing else goes
  above the text except a `notice` (optional metadata, Nepali): one general line that reading may feel
  uncomfortable, the same words for all works, once at the top of the work and in the EPUB, never on its sections.
  We do not emphasise what not to read: no list, contents page or search result marks a work, and the line never
  says where or what. Which works carry it is the maintainer's decision. The text itself is never changed for it.
  The full download list (every edition, EPUB, TXT) and the metre passages stand below the text.
  The last line below a text or a chapter (`report_line`) is where readers tell us of a mistake: our address, with a
  letter that already names the page. A work for adults has none. A report is a hint, not proof: change a text only
  after the print or the source has been looked at.
- **Works for adults** (`adults_only: true` with a `notice`; `pipeline/sitegen/adults.py`, `assets/site/age.*`):
  every page of such a work asks first whether the reader is 18. The text is not in the page: it lies packed
  beside it (`patha.bin`) and is fetched only after consent. It stays out of the search, the sitemap and the
  explanation button, and has no downloads; a PDF kept with the work stays in the repository but is not put on the site. The answer lasts for one tab. `check_reader_content.py` fails if a
  line of the text stands open; `pipeline/tests/browser/age-gate.cjs` tries the question itself.
  **One chapter only** (`adults_chapters`): the rest of the work stays open and indexed; the question stands in the
  place of the chapter, inside its section's page, and nothing announces it anywhere else (no mark in rows, contents
  or search: that would only draw the curious). No PDF, EPUB or TXT is offered. Test: `age-chapter.cjs`.
  **Never a file of a text we ask about.** On the site the reader is asked every time; a file, once downloaded,
  never asks again and can be passed on to a child. So the site offers no file of such a work, and the scan of a
  work with `adults_chapters` is kept outside the repository (`validate.py` refuses it).
- **PDF reader** (`write_pdf_reader`): any work with `formats.pdf` gets a "PDF हेर्नुहोस्" link
  above the text to a dedicated `<work>/pdf/` page — a **pdf.js** viewer that
  renders pages on demand (IntersectionObserver) and fetches only the byte ranges for the
  pages in view (verified: an 11 MB / 378-pp scan paints page 1 after ~1% downloaded). The
  ~1.5 MB library is **vendored** at `assets/pdfjs/` (pinned v3.11.174 legacy UMD; tracked
  in git, copied to `SITE/pdfjs/`) and loads **only** on the reader page.
  Text pages do not load pdf.js. Range loading needs `Accept-Ranges` (GitHub Pages provides it); under
  `--archive-base` the external host must send CORS + Range or the reader falls back to a
  direct-PDF link.
- **Typing tool** (`write_type_page`): `/type/` — Roman→Devanagari typing
  ("mero naam" → मेरो नाम, top-5 candidates, English pass-through toggle, editable
  output). In the site nav (टाइप). Sources tracked at `assets/type/` (engine.js +
  app.js + rules/autocorrect JSON, hand-authored) **plus the built lexicons**
  (`lexicon-*.json`, `english.json` — vendored like pdfjs: CI can't re-download the
  70 MB Aksharantar per deploy; regenerate with `roman_nepali_transliteration/
  pipeline/build_lexicon.py --install`). JS loads only on `/type/`. Project docs,
  research, evals: `roman_nepali_transliteration/` (plan.md is the roadmap; the
  Aksharantar test split is HELD OUT for evaluation — never feed it to a build).
- **Chhanda writer** (`write_chhanda_page`): `/kavita-lekhan/` — browser-local verse
  editor. It opens in free writing, where nothing is counted or marked (`muktachhanda`). The metre is looked up in
  the first line of the sheet (`choose.js`): the list scrolls inside itself and shows each metre with a line and its
  beat in ऽ । signs, or its count where the order is not fixed. The beat of the line being written stands below the
  sheet (`beat.js`). Sources: `assets/chhanda/`; rules and tests: `chhanda_writer/`; history: `plans/chhanda-writer.md`.
  It loads in one round and stays under its weight limit in `payload.cjs`: guides (`writer-data.json`), detector and
  word lists wait until asked for. Roman typing comes in two phases for everybody (`assets/type/loader.js`, shared with
  `/type/`): the common words first, then the big lists one after another behind the writing. Do not guess at the connection.
  Keep pronunciation choices visible, never alter a draft to force a match, never let a press or the list move the
  page away from the line being written, and keep all analysis assets off reader pages.
  `/chhanda/` only redirects, preserving query parameters and fragments. Keep the
  existing local draft storage key when renaming the tool or its route.
  Run `node --test chhanda_writer/tests/*.mjs` and the browser harnesses in
  `chhanda_writer/tests/browser.cjs` and `coverage.cjs` when changing this tool.
- **How a metre moves** (`pipeline/sitegen/beat.py`): the waves on the home page, `/chhandas/` and each metre's page are
  drawn from `assets/chhanda/beats.json`, which `node chhanda_writer/pipeline/beats.mjs` writes with the writer's engine
  from the example verses. Run it after a change of `guides.json`, `catalogue.json` or the engine (a test compares them).
  Never draw or adjust a wave by hand. What the name of a metre means is `meaning` in `guides.json`, always with the
  dictionary it comes from; a name whose meaning is not certain has none.
- **Reviewed metre tags**: optional `metadata.prosody` is independent of `genre`
  and `text.proofread`. Source evidence and text hashes are validated; only current,
  reviewed annotations appear on readers and `/chhandas/`. Mixed works use uniquely
  located complete lines for passage links. Keep source text untouched; a failed
  pattern match does not establish मुक्तछन्द. The build-time catalogue lives at
  `assets/chhanda/catalogue.json`; it can include metres outside writer support.
  `chhanda_writer/data/prosody-pilot.json` is a curated seed list, not an accuracy
  benchmark. The offline `chhanda_writer/pipeline/suggest.mjs --unreviewed` creates
  a candidate report without modifying metadata. Verify tags, filters and writer
  presets with `pipeline/tests/browser/prosody.cjs` after building the search index.
- **OCR page** (`pipeline/sitegen/pages/ocr.py`, `assets/ocr/`): `/ocr/` tells how one real book went from scan to
  archive, in our own drawings. The printed words are traced from its scan, the readings are what the two OCRs really
  gave, and the numbers come from the records of its run: never invent or round them. If the workflow changes, change
  `GRAPH` there and `docs/ocr-workflow.md` together (the page and the first part of that document tell of one finished book;
  the rest of the document is what holds for every book). It is shown as a graph because it is one: a line drawn there is a
  real dependency (the 12 double nodes are one work with its two agents). Tests hold the example against the text in the archive.
- **Patro pages** (`pipeline/sitegen/pages/patro.py`): `/patro/` is today, its month, the राशिफल and all twelve
  months of the running Bikram Sambat year; `/patro/2083/` is a year alone (written for every year the data covers
  fully) and `/patro/YYYY-MM-DD/` one day in its month. Month lengths come from `horoscope/engine/data/bs-months.json`.
  A tithi that begins and ends between two sunrises is written as the second one of its day.
  The buttons on the month beside the day turn it in place (`assets/site/patro.js`): it takes the other month from the
  twelve below it or from the page of its year, says where a month of another year has its tithis from, and never moves
  the page. Without the script the buttons are links to that month in its year.
- **National patro** (`pipeline/sitegen/national.py`): a year in `horoscope/content/national/<year>.json` (2083 so far)
  is shown as the Nepal Panchanga committee printed it, festivals included, and the pages name it as the source. Never
  correct or add a festival there: it holds the print, letter for letter. Which days the month lists name beyond its
  heavy type is `ALSO_MAIN`, which fasts go into the quiet line is `MONTHLY`. Other years keep our own astronomical
  tithis, which differ from the national patro on some days: those pages say so, and that note stays. How to read a new
  year is in `horoscope/engine/README.md`; the rules of the readings are in `pipeline/rashifal_rules.py`.
  Tests: `pipeline/tests/browser/patro.cjs`.
- **Patro coverage**: `horoscope/content/panchanga-*.json` is committed, reviewed source
  and wins for the dates it holds. Later dates, to the end of the next Bikram Sambat year, are computed at build time by
  `horoscope/engine/compute.mjs` into the git-ignored `horoscope/content/computed/`,
  so the calendar no longer expires; never commit that folder. The engine mirrors
  `horoscope/pipeline/` and is regression-tested against the committed months
  (`node --test horoscope/engine/tests/*.mjs`). Template text and नामाक्षर are shared
  through `horoscope/rashifal_templates.json`; change a rule in both implementations.
  To extend the committed months, use `horoscope/pipeline/export_month.py` with the
  calendar environment (`--skip-existing` resumes a batch). Deploys run the coverage
  check with `--warn-only`; pull requests run it strictly. Keep stale-date notices
  and multi-day transition labels accurate.
- **चिना** (`write_kundali_page`): `/kundali/`, in the site nav. The chart is
  computed in the browser by `horoscope/engine/kundali.mjs` (rules:
  `horoscope/kundali.md`), which must stay free of file access: `angas.mjs` and
  `bs-core.mjs` are the browser-safe halves of `panchanga.mjs` and `bs.mjs`. Page
  sources live in `assets/kundali/`; the build copies them with the engine into one
  content-hashed folder. Easy input comes first: one person by default, BS/AD chosen
  from the year when unambiguous, places typed. Birth details stay in the
  browser unless the reader presses an explanation button, which says what it sends;
  those buttons appear only when the build has `--reader-endpoint`. The finished chart takes the place of the
  form, which folds into one line. The form opens without the engine, half of the page's weight: `engine()` in `app.js`
  fetches it when somebody touches the form, and the button waits for it. Nothing the form needs may import the astronomy
  (a test holds this). Help for reading it (`padhna.js`) says only what a word means or what stands in this
  very chart, never a prediction, and only when a house, a dotted word or "कसरी पढ्ने?" is pressed. Test:
  `pipeline/tests/browser/kundali.cjs`.
- **Birthplace map** (`assets/kundali/thau.js`, `naksa.js`, `naksa.css`; `pipeline/sitegen/world_map.py`): any place on
  earth can be a birthplace: typed (Nepal's towns, well-known cities, a country, coordinates or a map link) or chosen on
  a line map of the country, which moves below a fixed pin. None of it is loaded before it is asked for, every file is
  our own, and the page never says where the pin stands. The clock of the place on that day comes from the browser's
  time zone data (`horoscope/engine/clock.mjs`) and is always told in words, so that it can be corrected.
  `pipeline/world_map.py` made the data in `assets/kundali/map/` from open sources (see the README there); names in
  Nepali are in `pipeline/world_names.json`. **Nepal is drawn as its official map of 2077 draws it**, Limpiyadhura,
  Lipulekh and Kalapani included; a test holds this. Tests: `test_world_map.py`, `pipeline/tests/browser/birthplace.cjs`.

## Git / deploy

- **This repository is public. Treat every commit as permanent publication.**
  Before staging or pushing, inspect `git status --short`, the complete staged
  path list, and `git diff --cached`; run `pipeline/check_public_tree.py`.
  Never use `git add -A` in a dirty worktree. Stage only explicit intended
  paths, and leave unrelated or unreviewed files untracked.
- Never publish credentials, `.env` files, private research, local machine
  paths, authenticated remotes, SSH details, account/subscription arrangements,
  vendor names, or concrete agent/model identifiers. Public workflow material
  should describe logical roles and capability tiers only; actual bindings
  belong in the ignored local files documented by `SECURITY.md`.
- Removing something in a later commit does not erase public Git history.
  If sensitive data is ever committed, stop: revoke/rotate the credential first
  and assess history cleanup before making another push.
- **Source-only repo.** Tracked per work: `metadata.json`, `text.txt`, the source
  PDF/HTML (`extracted/`). **Git-ignored (CI rebuilds — never commit):** `reader.html`,
  `reader.epub`, `archives/index.json`, `assets/fonts/*.woff2` (subset), `site/`.
  Still tracked globally: `assets/fonts/fontface.css` + `assets/fonts-full/` (subset
  inputs). See `CONTRIBUTING.md`; `build_formats.py` no longer stamps `updated`.
- **Commit or push only when the user asks.** Shipping (verify → commit style →
  SSH push, `origin` is broken → confirm the live deploy) is the **`ship` skill** —
  use it; don't re-derive the ritual.

## Gotchas (the two that bite everywhere)

- Genuine **manuscript lacunae** exist (e.g. प्रमिथस: षष्ठ सर्ग jumps श्लोक १०→३३) —
  printed numbering gaps are faithful, not bugs. Preserve them.
- **Damaged print** (ink loss, tears) is not a lacuna: mark it `[…]` (missing text) or
  `[?]` (one unreadable character) in text.txt, never a guess, with a matching
  `text.gaps` record — protocol in [`docs/gaps.md`](docs/gaps.md), enforced by
  `validate.py`; `python3 pipeline/gaps.py` lists every open gap (the wanted list).
- Agents mangle numbered verse in both directions: they **over-preserve garbled OCR
  numerals** (`रर`, `3१`) *and* **hallucinate numbers onto unnumbered sections**.
  Always verify numbering against the page image. (Full OCR-workflow lessons —
  chunk-by-section, folio checks, footnote sweeps — live in the skills.)

## Skills (use them — they encode the proven workflows)

Each skill is a `skills/<name>/SKILL.md` (YAML frontmatter + markdown — the open
Agent Skills format). If your tool has no skill auto-discovery, read the relevant
`skills/<name>/SKILL.md` before starting that kind of task — they are plain
markdown and encode hard-won lessons you should not re-derive.

- **`process-book-archive`** — bring a scanned book into the archive, from the scan to the commit.
- **`add-web-work`** — scrape poem(s) from a website into works (dedupe first!).
- **`clean-work-text`** — strip editorial/front/back matter from a text.txt.
- **`proofread-work`** — proofread against the source, flip `text.proofread`.
- **`add-author`** — onboard a new author (registry, rights basis, STATS_STOP).
- **`draw-cover`** — draw and check a cover for a collection.
- **`verify-site-change`** — local build + headless-browser verification.
- **`ship`** — verify → commit → push → confirm the live deploy.
