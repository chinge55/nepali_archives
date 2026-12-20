# Contributing to Nepali Archives

We preserve and digitize **public-domain Nepali literature** as plain files, served by a
static reader site (**[www.nepaliarchives.org](https://www.nepaliarchives.org)**). See
[`mission.MD`](./mission.MD) for the charter and [`README.md`](./README.md) for the layout.

**The one rule that matters most — preserve, don't rewrite.** Transcriptions are *faithful
to the source*: fix OCR/scan errors only, never modernize spelling, punctuation, or wording.
Period and variant spellings (e.g. `जूवा`, `गौरीशंकर`, old-Bhanubhakta `एक् मन्`) stay as printed.

## You only edit sources. CI builds the rest.

A work lives at `archives/authors/<author>/<work>/` and the **only files you touch** are:

| File | What it is |
|---|---|
| `text.txt` | the work's text — **the source of truth** |
| `metadata.json` | title, author, genre, rights… (conforms to [`metadata.schema.json`](./metadata.schema.json)) |
| the source | `*.pdf`, or `extracted/index.html` for a scraped page |

Everything else — `reader.html`, `reader.epub`, `archives/index.json`, the font subset, the
whole `site/` and search index — is **build output**. It is **git-ignored and rebuilt by CI**
on every merge. **Do not commit build output**; you don't need to run any build to contribute.

## Two ways to help

### 1. Improve a text (proofreading)
Open `archives/authors/<author>/<work>/text.txt`, fix OCR/scan errors **against the source**
(the PDF/scan or the linked source URL in `metadata.json`), and open a pull request. That's it.
This is the single most valuable contribution — most works are still `proofread: false`.

### 2. Add a work
Create `archives/authors/<author>/<slug>/` containing `text.txt`, `metadata.json`, and the
source file, then open a PR. Conventions the validator checks for you:

- **slug rules:** the directory name == `metadata.id` == `[a-z0-9_-]`; the author directory ==
  `metadata.author.id`. (Generate a slug with `python3 pipeline/devanagari_slug.py "<title>"`.)
- **`metadata.json`** must validate against `metadata.schema.json`.
- Include a concise Nepali **`summary`** grounded in the complete work. This reader
  introduction stays separate from the original text and from `description`, which
  records source and collection information. Without a summary, the site can show
  only a generic catalogue introduction.
- **`text.txt`** is non-empty Devanagari; blank lines separate stanzas/paragraphs; a short
  standalone line is a section heading (put a blank line before the next block); verse vs prose
  is decided by `genre[0]` (`nibandha`/`upanyas`/`katha`/`natak` → prose, else verse).

A **new author** gets a page automatically from the work metadata. To give them life dates, a
biography, a portrait or a book list, add an optional writer profile (below); no code change
is needed.

### 3. Add or improve a writer profile
Create `archives/authors/<author>/author.json`, with any images beside it. It must validate
against [`author.schema.json`](./author.schema.json). Every part is optional.

- **Cite everything.** Each date, biography paragraph and book lists the `sources` it rests on.
  Where sources disagree, say so in `note` or `research_notes`.
- **Write biographies yourself**, in Nepali and, if you can, English. Don't copy published text.
- **Images need confirmed rights**, a source, and an account of how the person was identified.
  AI-generated or unverified portraits are not accepted. If a cover's rights are unclear, leave
  `cover` out and the site draws a typographic one.
- **Books are books.** List a title under `books` only when a source shows it was published as
  one, with its `form`. Put single poems, stories and essays under `famous_works`. Mark the
  main books `featured`; each needs a `description` and either a `cover` or a `cover_missing`
  note saying where you looked.
- **Living writers:** use only a biography and photo they supplied or approved.
- Start with `"review": {"status": "draft"}`. Drafts are checked but not published. `sourced`
  (with a date) publishes a profile whose every claim is cited but which nobody has yet signed
  off. `reviewed` is for a person who has checked the facts against the sources. Preview a draft with
  `python3 pipeline/build_site.py --draft-profiles`.

## Rights — read before submitting

Only works that are **public-domain** or **permission-granted** may be added. Under Nepal's
**प्रतिलिपि अधिकार ऐन, २०५९ (दफा १४)**, copyright lasts the author's life **+ 50 years**; so a
work is public-domain once the author has been dead 50+ years (e.g. Bhanubhakta d. 1868,
Lekhnath d. 1966, Devkota d. 1959). Set `rights.status` to `public-domain` accordingly.

- **Don't** submit in-copyright works, or other people's editorial matter (modern prefaces,
  forewords, footnotes, introductions) — keep only the author's own writing.
- By contributing, you agree the material is released with **no rights reserved** — the archive
  asserts no new copyright over public-domain works. See [`Rights.md`](./Rights.md) and the
  site's *बारेमा* (About) page.

## What happens to your PR

- **On the PR:** `validate.yml` runs `pipeline/validate.py` (schema, slug/id, text, rights),
  site-generator tests, a dry-run build, internal-link and SEO audits, and browser search checks.
  The SEO audit checks titles, descriptions, canonical URLs, and chapter coverage in both sitemaps.
- **On merge:** `deploy.yml` regenerates everything (`build_index` → `build_formats` →
  `build_site` → `subset_fonts` → Pagefind) and deploys to GitHub Pages.

## Optional: preview locally

Pure Python stdlib for the core; `pandoc` (EPUB) and `fonttools`+`brotli` (font subset) are
only needed for a full local build.

```bash
python3 pipeline/validate.py                 # the same checks CI runs on your PR
python3 pipeline/build_index.py
python3 pipeline/build_formats.py <work_dir>  # reader.html + reader.epub (per dir, not --all)
python3 pipeline/build_site.py
python3 -m unittest discover -s pipeline/tests
python3 pipeline/check_site_links.py site
python3 pipeline/check_site_seo.py site
cd site && python3 -m http.server 8000        # http://localhost:8000
```

Questions, or want a work added on your behalf? **mail@nepaliarchives.org**.
