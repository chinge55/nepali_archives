# Nepali Archives

Free, public-domain Nepali literature — preserved, digitized, searchable.
**Live at [www.nepaliarchives.org](https://www.nepaliarchives.org).**
See [`mission.MD`](./mission.MD) for the charter and [`CONTRIBUTING.md`](./CONTRIBUTING.md) to help.
Report credentials or personal-data exposure privately; see
[`SECURITY.md`](./SECURITY.md).

The [कविता लेखन assistant](https://www.nepaliarchives.org/kavita-lekhan/) opens
as an empty sheet for free writing. A metre can be looked up in the first line of
the sheet by its name, its syllables, its beat (ऽ ।) or a line of verse; the page
then shows the beat of the line being written, and offers fitting words. **यो कुन
छन्द हो?** listens to a draft and names its metre. Drafts stay in the browser. See the [writing
rules](chhanda_writer/rules.md) and [identification benchmark](chhanda_writer/identification.md).

This repository is **source-only**: it holds the texts, their metadata, and the
digitization pipeline. The reader website — reading pages, downloads, full-text search,
the stats page — is **built from these sources by CI on every push** and deployed to
GitHub Pages. You never commit build output.

## Directory layout

```
archives/
  authors/<author-id>/<work-id>/
    metadata.json          # the work's metadata (validates against the schema)   [tracked]
    text.txt               # the canonical plain text — the source of truth        [tracked]
    <source>.pdf           # original scan/PDF, or…                                 [tracked]
    extracted/index.html   # …the scraped source page for a web work                [tracked]
    reader.html            # self-contained reading page          [GENERATED — git-ignored]
    reader.epub            # EPUB (pandoc)                          [GENERATED — git-ignored]
  index.json               # catalogue of every work               [GENERATED — git-ignored]
metadata.schema.json       # JSON Schema for every metadata.json
assets/
  site/                    # tracked CSS/JS sources used by the static-site generator
  fonts-full/              # full Noto Serif Devanagari woff2 (subset inputs)       [tracked]
  fonts/fontface.css       # @font-face CSS                                          [tracked]
  fonts/*.woff2            # subset to the glyphs the site uses    [GENERATED — git-ignored]
pipeline/
  extract.py               # Stage 1a: PDF text layer        -> text.txt
  ocr.py                   # Stage 1b: Tesseract OCR (scans) -> text.txt
  from_html.py             # Stage 1c: a scraped HTML page    -> text.txt   (--selector for any theme)
  kavitakosh_crawl.py      # Stage 1d: crawl a Kavita Kosh author/work tree
  kavitakosh_build.py      # Stage 1d: assemble a crawled tree into work dirs
  import_book.py           # Stage 1e: take in a scanned book that was read and proofread elsewhere
  build_index.py           # archives/index.json from every metadata.json
  build_formats.py         # text.txt -> reader.html / reader.epub
  build_site.py            # stable CLI entry point for the static-site build
  sitegen/                 # rendering, assets, page generators, and build orchestration
  tests/                   # dependency-free unit + fixture-build tests for sitegen
  check_site_links.py      # generated-site internal href/src audit
  subset_fonts.py          # subset the woff2 to glyphs the built site uses
  stats.py                 # the /stats/ "अभिलेख एक नजरमा" page (build-time, called by build_site)
  devanagari_slug.py       # Devanagari -> slug / romanization helper
  validate.py              # contribution checks (run on every PR)
  check_public_tree.py     # public-source privacy boundary
  sanitize_extracted_html.py # remove scripts/comments from captured HTML
.github/workflows/         # validate.yml (on PRs) · deploy.yml (build full pipeline + deploy)
CONTRIBUTING.md · AGENTS.md · Rights.md · LICENSE
```

Slugs are lowercase `[a-z0-9_-]`; a work's directory name == its `id`, the author
directory == `author.id`. Slugs come from `devanagari_slug.py` — best-effort
**natural-Nepali romanization** (drop word-final inherent schwa unless after a conjunct;
व→b, श/ष→sh) — review them, they're a starting point. Agents working here: [`AGENTS.md`](./AGENTS.md).

## Contributing

A contribution is just **`text.txt` + `metadata.json` + the source file** — CI rebuilds and
deploys everything else, so you never touch build output. Two ways to help:

1. **Improve a text** — fix OCR/scan errors in a `text.txt` (faithfully — no modernizing) and
   open a PR. This is crowdsourced proofreading, the most valuable contribution.
2. **Add a work** — add a `metadata.json` + `text.txt` + source under `archives/authors/…/`.

Every PR runs [`pipeline/validate.py`](./pipeline/validate.py) (schema, slug/id rules, text
sanity, rights gate), the site-generator test suite, a dry-run build, and an internal-link
audit. See **[`CONTRIBUTING.md`](./CONTRIBUTING.md)** for the full guide and rights policy.

## Optional literary explanations

Readers can select text for its contextual meaning, open a stanza or paragraph note, or request an explanation of the whole work. The original text remains available offline in the generated HTML. Explanations are requested only when the reader opens a note.

The Pages workflow reads the public HTTPS `/api/explain` URL from the repository Actions variable `READER_ENDPOINT`. Clearing the variable disables assistance on the next build. The service verifies source revisions and resolves passages against its own archive. Its credentials belong on the server.

After building the archive index, use `python3 pipeline/build_site.py --reader-assistance` for a local preview with handwritten samples, or pass `--reader-endpoint http://127.0.0.1:8787/api/explain` for a local service. Serve `site/` over HTTP. In the sample preview, append `?readerMock=error`, `?readerMock=unavailable`, or `?readerMock=limit` to a work URL to exercise failure states.

With the existing Puppeteer test dependency installed, run `node pipeline/tests/browser/reader-assistance.cjs` against the preview on port 8262, or set `ARCHIVE_TEST_URL` to its local base URL.

## Metadata

Every work has a `metadata.json` conforming to [`metadata.schema.json`](./metadata.schema.json).
Key fields:

- `rights.status` — only `public-domain` or `permission-granted` works may be published.
- `rights.public_domain_basis` — optional `author-dedication` or `copyright-expired`,
  only with `status: public-domain`. Keep the explanation in `rights.basis`.
- Author browse groups are explicit in `pipeline/sitegen/config.py` (`AUTHOR_GROUPS`):
  `heritage` or `contributions`, independent of rights status or lifespan. Authors
  without a reviewed group remain visible under a neutral heading.
- `text.extraction_method` — `extract` (PDF text layer), `ocr`, `html` (scraped), or `manual`.
- `text.ocr_status` — `ocr-done` or `born-digital` (web/embedded text).
- `text.proofread` — whether the text has been human-corrected (OCR fixes only; never modernized).
- `genre` — free-form tags; `genre[0]` drives rendering (`nibandha`/`upanyas`/`katha` = prose, else verse).
- `prosody` — optional reviewed छन्द classification, independent of genre and
  proofreading. Tags link to `/chhandas/`; mixed works can identify selected
  passages. Evidence and text fingerprints prevent stale labels. The initial
  fifty-work seed and review workflow are documented in
  [`chhanda_writer/rules.md`](./chhanda_writer/rules.md#archive-metre-annotations).
  Uncertain assessments retain their reasoning in `review_note` and evidence;
  they publish no tag. The offline queue's `--unassessed` finds works still
  needing examination; `--unreviewed` also includes examined, unresolved works.
- `formats` — filename per available format.
- `summary` — optional, reviewed one-line Nepali introduction for readers, separate from the literary text.
  Describe only what the work supports; preserve collection/source notes in `description`.
  Without a summary, the site states the author, genre, and known collection.
- `notice` — optional quiet line in Nepali at the top of a work whose reading may feel uncomfortable; general, the same words for all, never naming what or where.
- `adults_only` — `true` for a work only for readers of 18 and over; needs a `notice`. The site asks the age first and keeps the text out of pages, search, sitemap and downloads.
- `adults_chapters` — for a long work that is open apart from single chapters, e.g. `[{"section": "सुन्दरकाण्ड", "chapter": "३"}]`. The question stands where the chapter begins; no list, contents page or search result mentions it. The site offers no files of such a work, and its scan is not kept in the repository: a downloaded file would no longer ask.

## Pipeline

**Stage 1 (source → `text.txt`)** depends on the source: `extract.py` (PDF text layer,
Poppler) · `ocr.py` (image-only scans; conda env `archive_env` with Tesseract `nep`) ·
`from_html.py` (a scraped page; `beautifulsoup4`) · `kavitakosh_*` (Kavita Kosh trees). Whole scanned
books are read outside this repository, with any tool, and come in through `import_book.py`: see
[`docs/ocr-workflow.md`](docs/ocr-workflow.md).

```bash
python3 pipeline/extract.py archives/authors/devkota/munamadan      # PDF text layer
conda activate archive_env && python pipeline/ocr.py <dir>          # scanned pages, 300 dpi nep
python3 pipeline/from_html.py <dir> [--selector .blog-content]      # a scraped web page
```

**Build (sources → site)** is what CI runs on every push, and what you can run locally to
preview:

```bash
python3 pipeline/build_index.py            # archives/index.json
python3 pipeline/build_formats.py --all     # reader.html + reader.epub (pandoc)
python3 pipeline/build_site.py              # site/ (reading pages, downloads, /stats/)
python3 -m unittest discover -s pipeline/tests
python3 pipeline/check_site_links.py site
python3 pipeline/check_site_seo.py site
python3 pipeline/subset_fonts.py            # font subset (fonttools+brotli)
python3 pipeline/build_site.py              # second pass embeds the subset
npx pagefind --site site                    # full-text search index
cd site && python3 -m http.server 8000      # preview at http://localhost:8000
```

To check search against the generated Pagefind index, keep the preview server running
and run `SEARCH_TEST_URL=http://localhost:8000/ node pipeline/tests/browser/search.cjs`
with `puppeteer` installed (or available through `NODE_PATH`). PR validation runs this
browser check too, covering Roman/Nepali passages, highlighting, scopes, and loading failures.

The build generates both `sitemap.xml` and `sitemap.txt` from canonical HTML pages,
including individual chapters. PDF viewers and dated calendar pages marked `noindex`
are excluded. The SEO audit checks HTML titles, descriptions, canonical URLs and complete
sitemap coverage; source PDF/TXT/EPUB downloads do not have HTML title tags.

## The website

Static, content-first, and fast: every work is pre-rendered to HTML, one small cached CSS,
self-hosted (subset) Noto Serif Devanagari, dark/light toggle, and it browses with JS off.
**Full-text search** (Pagefind) searches inside every poem in **Devanagari or roman**
(`sundari` ≡ `सुन्दरी`, via a build-time roman→Devanagari bridge), including mixed-script
queries. Search preserves Nepali vowel signs, considers alternate Romanized spellings,
and ranks matching phrases before scattered words. Double quotes limit full-text results
to adjacent words. A line in Nepali letters is found in other spellings too, through a small
index of its own, so that it opens quickly on a slow connection. Highlighted excerpts deep-link to the matching passage. A build-time
**stats page** (`/stats/`, "अभिलेख एक नजरमा") shows corpus graphs, a word cloud, and per-author signature words. The site is git-ignored and
rebuilt by CI — `--archive-base <url>` makes downloads point at an external store instead of
bundling them.

## Current status

The [live catalogue](https://www.nepaliarchives.org/authors/) and
[statistics page](https://www.nepaliarchives.org/stats/) are rebuilt from work metadata
on every deploy. Use them for current author, work, genre, and download coverage;
this document does not maintain a separate count that can go stale.

Browse by [genre](https://www.nepaliarchives.org/genres/) or
[published collection](https://www.nepaliarchives.org/collections/). Anthologies are
represented by their individual works, and collection counts refer to members
currently available in the archive, not necessarily a complete printed volume.

Sources include Kavita Kosh, SahityaRas, inepal.org, nepalikitab.org, Internet Archive,
sahityasangraha.com, Wikisource, and print scans. Each work retains its source details.
PDFs may be original scans or digital typeset editions; where several are available,
the reader offers an edition selector. See [the SahityaRas import record](sources/sahityaras/README.md).

Proofreading status belongs to each work's `text.proofread` field. Extraction and
layout corrections alone do not mark a work proofread. The archive's rights position
is stated in [Rights.md](Rights.md) and [LICENSE](LICENSE).

## Environment

Core pipeline + `build_site.py`/`sitegen` are pure Python stdlib. `ocr.py` runs in conda env
**`archive_env`** (Tesseract 5.5 with the `nep` model, `pytesseract`, `pdf2image`, `pillow`,
`poppler`). `from_html.py` / `kavitakosh_*` need `beautifulsoup4`+`lxml`; `build_formats.py`
needs `pandoc` (EPUB); `subset_fonts.py` needs `fonttools`+`brotli`. CI installs pandoc +
fonttools as build steps.

## Roadmap

1. Foundation — metadata schema, extraction, HTML/TXT/EPUB build. **done**
2. OCR + web scraping (`ocr.py`, `from_html.py`, `kavitakosh_*`). **done**
3. Reader website on GitHub Pages → **live**.
4. Full-text search (Devanagari + roman) and the corpus stats page. **done**
5. Source-only repo + CI build + PR validation + contribution guide. **done**
6. **Proofreading** — correct each `text.txt` against its source and flip `text.proofread`.
   *The open gate before works are publication-ready.*

### Reader content audit

After a site build, run `python3 pipeline/check_reader_content.py site --sources archives` (optionally
`--report /tmp/reader-content-audit.json`). CI checks every literary reader and
chapter for missing bodies, heading-only chapters, contents/title mismatches,
orphaned pages, unexpected noindex readers and broken chapter navigation. The
source comparison checks that every work is published, headings remain present,
and body blocks survive in source order (including repeated stanzas). Repeated
headings, short texts and exact body duplicates are flagged for source review, not automatically deleted.

Merged chapter boundaries retain existing content URLs. Redundant routes become
noindex redirects excluded from the sitemaps and search; numeric URL gaps are
intentional. See [the archive-wide audit](plans/reader-content-audit.md).
