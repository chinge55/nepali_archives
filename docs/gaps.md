# Gaps in the source: markers and records

Adopted 2026-12-18. Enforced by `pipeline/validate.py`; listed by `pipeline/gaps.py`.

Some printed copies are damaged: ink has dropped out, a corner is torn, a margin was
trimmed, type is broken. When the best available scan does not show what was printed,
the transcription must say so, in a form that is honest to readers and easy to find
later, when another copy or a better scan turns up.

This protocol has two halves that must always agree:

1. a **marker** in `text.txt` at the exact place of the gap, and
2. a **gap record** in the work's `metadata.json` describing it.

## 1. Markers in `text.txt`

Exactly two markers exist. Nothing else may be used for damaged print.

| Marker | Meaning |
|---|---|
| `[…]` | Missing text of unknown length (one character to several words). |
| `[?]` | Exactly one character is present but cannot be identified. |

`…` is the single character U+2026 inside ASCII square brackets. Do not use `[...]`,
`(…)`, `[ ]` or any other form.

Rules:

- **Keep every surviving letter outside the marker.** If `आ` is legible, then a
  word-sized hole, then `एर`, the text is `आ[…]एर`. Partial strokes that do not
  establish a letter belong inside the gap.
- **Never put a conjecture in the text**, however likely. Probable readings go only
  in the gap record's `conjecture` field.
- **Use a marker only after a full-resolution check.** Look at a 4× crop of the
  300-dpi render at true size (not a page or strip shrunk for display). If the
  letter can be read there, transcribe it; a mark that is merely small is not a gap.
- **Do not use a marker for things that are printed**: an ellipsis, a dash, brackets or
  blank space the typesetter left. Those stay exactly as printed.
- One marker per gap. Two damaged places in one sentence are two markers and two
  records.

## 2. Gap records in `metadata.json`

Each marker has one entry in `text.gaps`, in reading order:

```json
"text": {
  "gaps": [
    {
      "id": "gap-1",
      "status": "open",
      "marker": "[…]",
      "context": "पसी आ[…]एर आत्मलीन",
      "page": 22,
      "folio": "२०४",
      "cause": "ink-loss",
      "extent": "about one word; a partial letter, possibly ग, before एर",
      "conjecture": null,
      "checked_in": "etishree.pdf (sha256 e5ab3f69…), 300 dpi render, 4× crop",
      "checked_on": "2026-12-18"
    }
  ]
}
```

| Field | Rule |
|---|---|
| `id` | `gap-1`, `gap-2`, … unique within the work; never reused. |
| `status` | `open` (marker in the text) or `filled` (resolved from another copy). |
| `marker` | `[…]` or `[?]`, the marker used in the text. |
| `context` | A short run of `text.txt`, including the marker, that occurs **exactly once** in the text. This is how the gap is found. |
| `page` | Page number in the PDF kept with the work (`source.pdf`), as an integer; not the page of the whole-book download. Where no PDF is kept (a work with `adults_chapters`), the page of the copy it was read from; go by `folio`. |
| `folio` | The printed page number as printed, or `null`. |
| `cause` | `ink-loss`, `torn`, `trimmed`, `stain`, `broken-type`, `binding` or `other`. |
| `extent` | Plain words: what is visible and roughly how much is missing. |
| `conjecture` | A probable reading with its basis, or `null`. Never copied into the text. |
| `checked_in` | Which copy or scan was examined, and how. |
| `checked_on` | ISO date of that examination. |

## 3. Filling a gap later

When another copy, edition or scan shows the missing text:

1. Confirm that it is the same edition, or note the edition difference.
2. Replace the marker in `text.txt` with exactly what that copy prints.
3. Keep the record and change it to `"status": "filled"`, adding
   `"filled_text"`, `"filled_from"` (copy, library or URL, edition, page) and
   `"filled_on"`. The `context` is kept as history and is no longer checked.
4. If the other copy is damaged in the same place, add it to `checked_in` instead.

## 4. Checks and finding gaps

- `pipeline/validate.py` checks, for every work: the number of `[…]` and `[?]`
  markers in `text.txt` equals the number of `open` records; each open record's
  `context` contains its marker and occurs exactly once in `text.txt`; ids are unique.
- `python3 pipeline/gaps.py` lists every open gap in the archive with work,
  source file, page, folio and context (`--json` for JSON, `--all` to include filled gaps). That list is the
  "wanted" list to take to a library or another copy.

## 5. In the book OCR workflow

Whoever transcribes leaves `[…]` or `[?]` and says what can be seen. Somebody else looks at
the place again; only if they, too, find the print missing does the marker stay. The gaps come
with the book (`docs/ocr-workflow.md`), `pipeline/import_book.py` writes the records, and nothing
comes in while markers and records disagree.
