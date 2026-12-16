# Independent audit of the पात्रो / राशिफल pipeline

Audited 2026-12-15 at commit `c449a2a` (2026-12-11). Scope: `horoscope/`, the
patro page renderer, its client script, the coverage check and the two
workflows. The literature archive, OCR, transliteration and chhanda tools were
not audited.

## Verdict

The panchanga is correct. Every one of the 549 committed days agrees with an
independent calculation, and the committed files are reproducible from the
code. The problems are elsewhere: the calendar data expires, the rashifal
treats the Moon's sign at sunrise as valid all day, and the rating model does
more than its citation says.

## What was checked, and how

| # | Check | Method | Result |
|---|---|---|---|
| 1 | Reproducibility | Re-ran `export_month.export_day` for all 549 days and compared with the committed JSON | 546 identical. 3 days (2026-10-19/20/21) differ by one minute in the same Moon-sign end time (07:12 vs 07:13) |
| 2 | Anga names at sunrise | Swiss Ephemeris, True Chitra ayanamsa, own sector code | 0 mismatches in 2,745 values (549 days × 5 angas) |
| 3 | Anga end times | Same | Worst difference 0.53 min, which is minute rounding |
| 4 | Sunrise and sunset | Swiss Ephemeris, upper limb with refraction | Worst difference 0.54 min |
| 5 | BS date | A second, separately maintained month table (`nepali-date-converter`) | 0 mismatches |
| 6 | Weekday, `ad` key, 12 signs per day, end after sunrise | Direct | 0 problems |
| 7 | Rashifal state | Re-derived house, चन्द्राष्टम, tithi class and valence from the committed angas with separately written rules | 0 mismatches in 6,588 sign-days |
| 8 | Template text | Covered by check 1 (deterministic SHA-256 selection) | Reproduced |
| 9 | Written prose (2026-07-21 to 09-30) | Re-ran the validator rules from `generation.yaml` | 864 of 864 pass; no exact duplicates; no dropped signs |
| 10 | Name tables | Read against the standard lists | तिथि, नक्षत्र, योग, करण, राशि order and the नामाक्षर table are correct |
| 11 | Licences | Package metadata | Skyfield MIT, JPL kernel unrestricted, nepali-datetime MIT. No (A)GPL in the pipeline |
| 12 | Secrets | `.gitignore` and a pattern search of `horoscope/` and `pipeline/` | `.env` and `generation.local.yaml` are ignored; nothing found |

Limits of this audit:

- Check 1 used JPL DE421 in place of DE440s, because the sandbox could not
  download DE440s. That substitution is the likely cause of the one-minute
  difference.
- Swiss Ephemeris was used as an offline oracle only, as `rules.md` allows.
- Nothing here was compared with a printed Nepali patro. The checks confirm
  the astronomy under the project's stated conventions, not that those
  conventions match the Panchanga Nirnayak Samiti's.
- The Nepali prose was checked mechanically and by two samples. It still
  needs a native reader.
- The classical references below are from memory, not checked against an
  edition.

## Findings

### 1. The calendar expires and takes the whole site's deploy with it (high)

Committed panchanga runs from 2026-07-01 to 2027-12-31.
`check_patro_coverage.py` returns an error when today has no data, and it runs
in both `validate.yml` and `deploy.yml` before the build. From 2028-01-01
every pull-request check and every deploy fails, including ones that only
touch the literature. `plan.md` records that this already happened once: data
ended on 30 September 2026 and was repaired on 30 October.

Extending the data needs a local environment with Skyfield and a 32 MB kernel
download, so CI cannot do it.

### 2. The rashifal uses the Moon's sign at sunrise for the whole day (medium)

`day_state` takes `moon_rashi` at sunrise and derives every sign's house,
rating and चन्द्राष्टम from it. The Moon changes sign roughly every 2.3 days:

| Moon changes sign within | Days (of 549) |
|---|---|
| 6 hours of sunrise | 61 (11%) |
| 12 hours of sunrise | 119 (22%) |
| 24 hours of sunrise | 241 (44%) |

On the project's own fixture day, 2026-07-21, कन्या ends at 08:09. For the
remaining 21 hours the Moon is in तुला, every house number is off by one, and
the चन्द्राष्टम sign shown is the wrong one. The page does print the end time,
but the twelve readings do not take it into account.

### 3. The rating model is broader than its citation (medium)

Each card cites फलदीपिका अध्याय २६ for the Moon's house, which is right for the
favourable houses (1, 3, 6, 7, 10, 11) and the 8th. But the rating also
subtracts a point for a रिक्ता tithi and for any of nine inauspicious yogas,
and those apply to all twelve signs at once. Consequences:

- On 254 of 549 days (46%) no sign is rated शुभ.
- Overall split: मध्यम 45.5%, सावधान 27.6%, शुभ 26.9%.
- Tithi class and yoga quality come from the muhurta tradition, not from the
  chapter cited. The card does not say they were used.
- Vedha (the classical cancellation of a favourable transit) is not applied.

The scoring weights (+2, −1, −3, −1, −1) are an editorial model. That is a
reasonable thing to have, but the page should say so.

The footer sentence also places "स्रोत-नियम: फलदीपिका अध्याय २६; बृहत्संहिता
अध्याय १०४" directly after the statement that the angas are astronomically
computed. Those chapters are about transit results, not panchanga calculation.

### 4. Written prose stopped on 30 September (low to medium)

Reviewed prose exists for 72 days. The other 477 committed days, including
every day since 1 October 2026, show template text. Template notes:

- 5,766 distinct readings across 6,588 sign-days; the most repeated appears 4 times.
- In the मध्यम and सावधान pools the "शिक्षा" category holds travel and
  document sentences, not study ones.
- `rules.md` lists the rotation as काम/स्वास्थ्य/प्रेम/आम्दानी/परिवार; the code
  uses काम/धन/परिवार/स्वास्थ्य/शिक्षा.
- The rule line builds ordinals as number + "औँ" for every house ("१औँ",
  "२औँ"). Worth a native check for 1 to 4.

### 5. Some tithis never appear (low)

The page shows the tithi at sunrise and when it ends. A tithi that begins
after one sunrise and ends before the next is never displayed. That happens on
27 days in the 18 months. It matters most if festivals or व्रत days are added
later.

### 6. Ayanamsa choice changes two days (low)

True Chitra and Lahiri differ by about an arcminute. Over 549 days that
changes one yoga (2026-08-16) and one Moon sign at sunrise (2027-12-02). On
the second, every rating differs from a Lahiri-based patro for that day.

### 7. Small inconsistencies (trivial)

- `rules.md` and `plan.md` say pages are JS-free; the page ships a selector
  script and a redirect script. Both degrade gracefully.
- `validate_panchanga.py` (three reference dates) is not run in CI.
- `rules.md` and review 03 label nepali-datetime Apache-2.0; its package
  metadata says MIT.
- The stale-data banner text is present in every copy of the page and hidden
  by CSS. Tools that read raw HTML will report it as visible.

## What this means for a replacement

Replacing the panchanga calculation would not make it more accurate. A
TypeScript engine on astronomy-engine (MIT) reproduces all 549 days with the
True Chitra ayanamsa: end times within 0.66 minutes, sunrise and sunset within
0.52, at about 8 ms per day. One karana (2026-08-18) falls within a minute of
sunrise and lands on the other side.

What a replacement can change is finding 1. Node is already installed in both
workflows, so the build could compute today's panchanga, and any dated page,
with no committed months and no expiry. Pages stay static.

Suggested order:

1. Fix finding 1 first, either by generating at build time or by making the
   coverage check non-blocking for the rest of the site.
2. Fix finding 2 by computing two states on days when the Moon changes sign
   and saying which applies when.
3. State the rating model on the page (finding 3).
4. Add a kundali page as a separate tool. It replaces nothing.
