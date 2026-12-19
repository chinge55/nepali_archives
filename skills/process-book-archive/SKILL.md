---
name: process-book-archive
description: >-
  Digitize a scanned Nepali book with the resumable archive_ocr book DAG:
  ensemble OCR, sub-agent reconciliation, two approval gates, staging,
  and one local commit. Read AGENTS.md first.
---

# Process a scanned book into archive works

Cardinal rule: **preserve, don't rewrite**. Page images are the source of truth;
ensemble OCR is only a transcription hint.

Before any agent task, confirm that the local runner can launch bounded
sub-agents inside the current interactive session. This workflow makes no model
API calls itself, and it records neither the runner nor its account or concrete
model choices. Graph state lives in ignored
`.ocr-work/book-runs/<run-id>/`; heavy images/OCR stay in `OCR_WORK_DIR`.

## 1. Initialize and approve structure

Run from `ocr/`:

```bash
python -m archive_ocr book init "/absolute/path/book.pdf" --author <author-id>
python -m archive_ocr book status <run-id>
python -m archive_ocr book ready <run-id> --limit <worker-slots>

# Claim each coordinator node; --print-token prints only the token.
TOKEN=$(python -m archive_ocr book claim <run-id> preflight --worker coordinator --print-token)
python -m archive_ocr book preflight <run-id> --token="$TOKEN"   # "=" form: safe for any token
python -m archive_ocr book claim <run-id> ocr --worker coordinator --lease 86400
python -m archive_ocr book ocr <run-id> --token <claim-token>
```

`init` fingerprints the PDF, reuses matching 300-dpi ensemble OCR, and creates
preflight tasks. Unknown authors pause for `add-author`. Planning must classify
every page and establish duplicates, colophon/rights, TOC, work/section ranges,
and modern editorial exclusions; keep the author's own prefaces.

**Verify physical folio order before chunking.** Read every printed folio from
an optional locally generated footer montage, or each page image: scans can be shuffled and OCR mangles lone digits.
Record the printed-to-PDF offset; never infer a manuscript lacuna from PDF order.

The lead coordinator merges the three typed planning results into a `book-plan/v1`
`ApprovedStructurePlan`, writes it below `artifacts/`, claims `merge_structure`, and
completes that node with `--artifact <run-relative-plan-path>`. Then inspect that exact
producer artifact and pass the first hash-bound gate:

```bash
python -m archive_ocr book hash <structure-plan.json>
python -m archive_ocr book approve <run-id> structure <structure-plan.json> \
  --sha <sha256> --approver <name>
python -m archive_ocr book expand <run-id>
```

Approve only when rights/exclusions, folios, page mapping, semantic sections,
duplicate actions, and all-page coverage are correct.

## 2. Drive ready tasks with your tool's built-in sub-agents

Run inside an interactive agent session using only its built-in sub-agents; the
repository itself must not call an external model API. Reserve one slot for the
lead/coordinator and use the remaining available slots. A tool with **no**
sub-agent system runs the same
packets sequentially in fresh contexts — the task boundary is what matters, not
the parallelism.

Repeatedly fetch `book ready`, claim a task with `book claim`, emit its immutable
packet with `book prompt <run> <node> --token <claim-token>`, spawn the named
sub-agent profile with that prompt (the profile name is **logical**; its public
role contract lives in `ocr/agent_roles/`, while any runner-specific binding
stays local; with no profile system, run the self-contained packet prompt
as-is), then validate/record the isolated
result with `book complete --artifact <artifact_ref>` (or `book fail`). The
packet supplies both an absolute `result_path` for the worker and the exact run-relative
`artifact_ref` for completion. It also reports the task's `capability`
(`strong_reader` / `fast_reader`) and its reasoning effort. Optional concrete
bindings live only in ignored `ocr/agent_profiles.local.json` and can be
selected with `OCR_AGENT_PROFILE=<name>`; the graph itself stores no agent ID,
so a paused run can resume under a different tool. Agents write only to their
result paths, never `archives/`. Use `python -m archive_ocr book --help`
and each subcommand's `--help` for exact arguments.

Schedule the largest independent semantic sections first. The DAG fans in
structure before gate 1, then fans out reconciliation and footnote tasks.


## 3. Reconcile — CHUNK BY SECTION, not fixed pages

This is the #1 lesson. Fixed page-window chunks drop/merge/mis-number stanzas (and
lose verse) at window **seams**. Use **one agent per section** (poem / सर्ग / canto /
essay), each given that section's full page range. For prose, one agent per essay.
(Parallel subagents if your tool has them; otherwise one sequential pass per section
with a fresh context — the section boundary is what matters, not the parallelism.)

Per-agent rules (put in the prompt): source of truth = images; faithfully reproduce
verse lines / paragraphs as printed; **read every stanza/श्लोक number from the image,
preserving genuine printed gaps; never retain OCR garbage such as `रर` or Latin-mixed
`3१`, and never infer an unprinted number from sequence alone**; numbers on their own line adjacent to the stanza; section
headings on their own line; **drop page furniture** (running headers, `<n> : <title>`
footers, page numbers); keep danda । ॥, ! ? quotes, hyphens, avagraha ऽ; never
modernize/translate. Margin श्लोक numbers: crop/upscale to read them.
Return structured `{title/heading, first_n, last_n, text, notes}`; add a QA stage.

The packet prompt also fixes the **layout of the result text**, and `book complete`
refuses a result that breaks it: the printed title lives in `title_printed` only (not
as the first line of `text`); quotes are the printed `‘ ’ “ ”`, never ASCII; a closing
credit (periodical, date, place, signature) is the last block, one printed line per
line with no blank line inside, **left column top to bottom, then right column**.

**After reconciliation, always check per-section numbering contiguity (1..N).** Real
manuscript lacunae (printed numbering that genuinely jumps) are faithful — preserve
them and note in the description. Everything else is a transcription defect: re-run
that one section as a single agent (cleanest), or surgically insert/renumber against
the scan if it's a clean single-marker drop.

Two more agent failure modes to QA for (both hit लुनी):
- **Hallucinated structure** — an agent ADDED stanza numbers (१)–(७) to a canto the
  print leaves unnumbered. If a section looks unnumbered, verify against the image
  and keep it unnumbered.
- **Dropped footnotes** — short glosses (`*` or `१.` at page bottoms) get silently
  discarded, markers and all. Run a dedicated footnote sweep (a few agents scanning
  every page bottom), collate into a `टिप्पणी` endnote section after the text, and
  clean stray inline asterisks. OCR alone cannot find footnotes reliably.

Deterministic QA checks coverage, numbering, malformed numerals, dangling
footnote markers, unresolved disagreements, suspicious text loss, and furniture.
Risk creates a targeted verifier for only the affected pages. After two failed
attempts, block for human adjudication rather than silently accepting text.
When the print itself is missing (ink loss, tear), the outcome is a gap, not a
guess: keep the `[…]` / `[?]` marker and write a `text.gaps` record at staging, per
[`docs/gaps.md`](../../docs/gaps.md). Judge fine marks (ँ/ं, ङ dots, a "missing"
letter) only on 4× word crops shown at true size — page images and wide strips are
shrunk for viewing, and a small mark is not a gap.

Claim the ready QA node, run `book qa <run-id> --round N --token <token>`, then run
`book advance-qa <run-id> artifacts/qa-N-report.json`. This deterministically checks
coverage, numbering, footnotes, suspicious loss, and furniture, then adds either a
targeted verifier or staging nodes.

A verifier must keep its evidence and uncertainties on its assigned pages (anything
it notices elsewhere goes in its summary) and, for every repair, give `section_id`
and the exact `original_text` it replaces, so `book materialize` can apply it. A
verifier's verdicts are recorded as returned — never edit them; when the coordinator
disagrees, say so in the decisions file and to the approver.

### Crop check (after every section is reconciled)

Reconcilers read shrunk page images, so marks a few pixels wide slip through: ँ vs ं,
ब vs व, झ vs भ, ङ्क vs ङ्ग. On जय भुँडी this check caught about 20 errors that QA had passed.

```bash
python -m archive_ocr book crops <run-id>       # writes <run>/crops/
```

It aligns every reconciled section word by word with Tesseract's word boxes (a
skeleton that ignores exactly those marks, so the words still pair up) and writes
`diffs.json`, numbered contact sheets `sheet-<kind>-<n>.png` (words enlarged 3×,
item id and page in the corner) and `index.md` listing each item as *reconciled ⇢
Tesseract*. Kinds: `nasal`, `ba`, `jha`, `nga`, `mixed`, and `unaligned` (short runs
that did not pair up but differ in those marks). Give the sheets with `index.md` to
a reader with image input — the coordinator or a `strong_reader` agent — and decide
each item **from the ink only**:

- cup with a dot above a top matra = ँ; a plain dot = ं. Tesseract's nasal reading
  is usually right; a reconciler's often is not.
- worn व prints like ब (Tesseract reads ब); the ङ्क ligature is read as ङ्ग.
- in some type, झ is drawn like भ; check the sheet before trusting either.
- a printed oddity with clear ink stays as printed (कांमकुरो, परें); a speck that
  does not match a letter's shape is not a letter.

Record each change as a `fixes` entry `{"crop": <id>, "to": "<word>"}`; items left
alone need no entry.

If the agent session or available capacity ends, stop cleanly:

```bash
python -m archive_ocr book resume <run-id>
python -m archive_ocr book status <run-id>
```

Expired claims are requeued; completed OCR and accepted results are not
repeated.

## 4. Materialize the staged works from one decisions file

Do not write a per-book staging script. Every change to a reconciled text goes in
one decisions file (keep it next to the run, e.g. `<run>/artifacts/decisions.json`),
and one command writes the whole staged tree:

```bash
python -m archive_ocr book materialize <run-id> <decisions.json>
```

The file (contract `book-materialize/v1`; full field list in
`ocr/archive_ocr/book_materialize.py`) holds:

- `fixes` — crop-check decisions, by crop id (or section + offset + from);
- verifier repairs are applied automatically; a repair recorded without
  `original_text` is written as a `replacements` entry and listed in `handled_repairs`;
- `replacements` — exact `from` → `to` edits, each found exactly once;
- `gaps` — `text.gaps` records per work (protocol: [`docs/gaps.md`](../../docs/gaps.md)),
  each context found exactly once; `checked_in` says how the gaps were examined;
- `titles` (a title differing from the plan, e.g. a nasal mark seen on a crop),
  `notes` (description sentences after `From the collection X.`), `collection`,
  `publisher`, `source_name` with `{pages}`, `folio_offset`, `pages_label`,
  `genre` (e.g. `{"nibandha": ["nibandha", "essay"]}`), `date`.

It applies fixes, then repairs, then replacements; turns any ASCII quotes curly; drops
a first block equal to the title; writes `text.txt`, `metadata.json` (author block and
rights basis from the author's existing works) and a `gs` page slice per work, plus the
retained book scan. **The retained scan holds only public-domain pages**: by default the
pages of the included sections. List any further public-domain pages, such as the
author's own preface pages that are not a work, in the plan's `retained_pages`. Covers,
modern editorial matter (other people's introductions, notes, publisher's pages) and
digitizer credits never enter the archive; the whole file is copied only when every
page qualifies. Covers will be drawn separately. Promotion accepts a reduced scan only
when it matches the `retained-scan.json` record that materialize wrote for this source.
It refuses an existing work id — for a work already in the archive,
add the collection sentence to its description instead (do NOT duplicate it). Its
output lists each work's last block so you can check credits and write `notes`.

`genre[0]` drives rendering (`nibandha`/`upanyas`/`katha` = prose; else verse).
Review `title_roman` (from `pipeline/devanagari_slug.py`); override in `title_roman`.

- **Collection members**: description = `From the collection <name>.` (terse first
  sentence; rich text may follow). Match an existing collection's exact name to join
  its page. **Dedup**: if a member already exists, prepend the collection sentence to
  its description — do NOT create a duplicate. Check slug collisions before writing.
- **Author's own preface** (भूमिका/author note): include it as prose (unwrap wrapped
  lines into flowing paragraphs); a heading + its subtitle need a blank line between.

## 5. Approval gate 2, promote, and commit

`book materialize` has written the proposed source tree under `<run>/stage/`. **Check out
the branch the book belongs on first** (e.g. a release branch): claim `stage`, then run
`book stage <run> --token <token> --retained <target-original-pdf> --message <commit-message>`;
it builds, validates, and completes the manifest while canonical paths remain untouched.
The manifest records the checked-out branch; staging on `main`/`master` is refused unless
you pass `--allow-default-branch`, and `promote` refuses to commit on any branch other
than the recorded one.
Inspect exact
files, diffs, exclusions, QA, PDF slices, hashes, and commit allowlist:

```bash
python -m archive_ocr book verify-stage <run-id> <staging-manifest.json>
python -m archive_ocr book hash <staging-manifest.json>
python -m archive_ocr book approve <run-id> promotion <staging-manifest.json> \
  --sha <sha256> --approver <name>
python -m archive_ocr book claim <run-id> promote --worker coordinator
python -m archive_ocr book promote <run-id> <staging-manifest.json> --token <claim-token>
# Only after an interrupted promotion:
python -m archive_ocr book recover-promotion <run-id> <staging-manifest.json>
```

Changed artifacts invalidate approval. Promotion blocks on pre-existing changes
under a target, preserves unrelated dirty work, validates, and restores affected
paths on failure. It retains the original book plus per-work PDF slices and
creates one explicit-path local commit per source book.


**Source-only repo:** you commit `metadata.json` + `text.txt` + the source file. The
build artifacts (`reader.html`, `reader.epub`, `archives/index.json`, the font subset,
`site/`) are **git-ignored and rebuilt by CI** — do NOT commit them.

Verify before committing (same checks as `pipeline/validate.py`): metadata schema-valid;
dir name == `id`, author dir == `author.id`; `text.txt` non-empty Devanagari;
`rights.status` ∈ {public-domain, permission-granted}; sections render right (verse/prose,
headings, contiguous numbering). To eyeball rendering locally, optionally run
`build_index.py` → `build_formats.py <dir>` → `build_site.py` and serve `site/` — but
those outputs stay un-committed. `promote` makes the commit (style: see git log; no
agent or model trailer — public history names roles, not tools). Record the commit SHA
and **never push**. Use the `ship` skill only
when the user separately requests deployment.

**Stats page** (`pipeline/stats.py` → `site/stats/`, "अभिलेख एक नजरमा"): `build_site.py`
**regenerates it on every run** (so it's recomputed before each commit/deploy and can
never go stale — CI rebuilds it too). After adding a NEW work, just rebuild and eyeball
`/stats/`; after adding a NEW AUTHOR, also skim `stats.STATS_STOP` and the signature-words
column — a new author's register may surface a few function/archaic words that belong in
the stopword list so the word cloud stays evocative.

## Reference

Worked examples: the 2026-06 Devkota `001_book_archive` batch (+40 works) and लुनी
(shuffled-folio scan). The site rendering contract is in AGENTS.md; shipping is the
`ship` skill.
