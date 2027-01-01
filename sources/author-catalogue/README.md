# Author catalogue: who is in the public domain

This catalogue records, for every author we have checked, whether their own writing is in the public domain under Nepal's Copyright Act 2059, which grants life plus 50 years counted from the death year:

- An author who died in year D is public domain from 1 January of D+51.
- Died 1975 or earlier: public domain now.
- Died 1976: public domain on 1 January 2027.

**Consult it before searching for an author's works or downloading anything.** Extend it whenever you check someone new, so the research is never repeated.

## Files

- [authors.json](authors.json): one record per author. Fields are listed below.
- [pustakalaya-old-texts.json](pustakalaya-old-texts.json): old or anonymous texts found on E-Pustakalaya under a modern editor's name, whose main text is public domain or still unresolved.

## Author record fields

| Field | Meaning |
|---|---|
| `name`, `name_roman`, `alt_names` | Spellings as found in sources, with pen names. |
| `archive_id` | The author's folder under `archives/authors/`, if one exists. |
| `birth_ad`, `birth_bs`, `death_ad`, `death_bs` | Years, or absent when unknown. |
| `status` | `public-domain`, `pd-2027` (died 1976), `in-copyright`, `living`, `unknown`, `not-a-person`, or `author-dedication` (rights waived by the author). |
| `public_domain_from` | death_ad + 51. |
| `confidence` | `high` (two agreeing sources), `medium`, or `low`. |
| `role_note` | Editor, translator, pen name, or other context. |
| `conflicts` | Disagreements between sources that are still unresolved. |
| `evidence` | Source URLs, each with what it says. |
| `pustakalaya_author_url`, `pustakalaya_items` | What E-Pustakalaya holds under this name. |
| `found_by` | Where the record came from (`archive`, `sahityaras-research`, `pustakalaya-survey-2026-12`). |
| `checked_on` | Date of the last check. |

## Read the status with care

- **A public-domain author does not make every edition usable.** Editors' introductions, notes and commentary, and translations by others, keep their own copyright. For example, कमल दीक्षित (died 2016) edited many old texts, and his matter stays protected until 2067.
- **A public-domain original does not free a modern translation.** Entries for Ibsen, Kawabata, Gijubhai and others are here because E-Pustakalaya lists them; the Nepali translations of their work are in copyright.
- **A `medium` or `low` record should be confirmed** with a second source before anything is published.
- **Most `in-copyright` records come from a quick check:** a book dated after वि.सं. २०३३ shows the author was alive then. These records cite that item as evidence.

## Coverage

- Every author already in the archive.
- The Sahitya Ras author research.
- The authors, editors and translators of the 689 items in E-Pustakalaya's Nepali Literature collection (surveyed 19 December 2026).

Not yet covered:
- E-Pustakalaya's other collections, which are mostly modern children's and periodical material.
- Madan Puraskar Pustakalaya.
- Kavitakosh.
