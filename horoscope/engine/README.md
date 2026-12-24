# horoscope/engine — the calendar at build time

Plain JavaScript modules that compute the Kathmandu panchanga and the daily
राशिफल state for any date. They run under the Node already present in CI,
download nothing, and take about 4 ms per day.

## Why this exists

`horoscope/content/panchanga-*.json` is committed, reviewed source exported by
the Python reference in `horoscope/pipeline/`. It covers a fixed span, and the
site could not show a date outside it. `compute.mjs` now computes every date
after the committed span, through the end of the Bikram Sambat year that is
running 60 days ahead (`/patro/` shows the whole year), into
`horoscope/content/computed/`. That folder is git-ignored build output; the
site renderer reads it alongside the committed months, and committed days win
wherever the two overlap.

```
node horoscope/engine/compute.mjs                  # what CI runs
node horoscope/engine/compute.mjs --print 2026-12-14
node --test horoscope/engine/tests/*.mjs
```

## Files

| File | Role |
|---|---|
| `sky.mjs` | Sun, Moon and Spica longitudes; True Chitra ayanamsa; Kathmandu sunrise and sunset |
| `panchanga.mjs` | The five limbs and the Moon's sign at sunrise, with end times |
| `bs.mjs`, `data/bs-months.json` | Bikram Sambat date from a month-length table (BS 1975–2100) |
| `rashifal.mjs` | Per-राशि house, rating and template text; reads `../rashifal_templates.json` |
| `compute.mjs` | Command line: fills `content/computed/` |
| `vendor/` | The one dependency, vendored (MIT) |

## Relationship to the Python reference

The rules are the same and are meant to stay the same. Conventions follow
`panchanga.py`: apparent longitudes on the true ecliptic of date, Spica at
sidereal 180°, angas reported at Kathmandu sunrise (upper limb, standard
refraction), Nepal Time truncated to the minute.

`tests/regression.mjs` uses the committed calendar as its fixture. On the 549
days committed when this was written, every name, BS date and rashifal field
is identical; 494 days are byte-identical and the rest differ by one minute in
a clock time, because the two astronomy libraries differ by about a second.
Three further years of output (2028–2030) were compared offline with an
independent ephemeris: no name differed and no time differed by more than
rounding.

Template text and the नामाक्षर table live in `horoscope/rashifal_templates.json`,
which both implementations read. Change a rule in both places and regenerate
or extend the committed months with `export_month.py` as before.

## Checked against published calendars (December 2026)

BS 2083 was compared with three published calendars, day by day:

- **Month lengths.** All twelve months begin and end as in the national patro
  (राष्ट्रिय पञ्चाङ्ग) and in two calendar sites.
- **Tithi at sunrise.** Identical on all 365 days with a calendar that computes
  astronomically. Different on 34 days from the national patro, whose committee
  states that it follows the traditional सौरोक्त method. For BS 2083 the pages
  therefore show the national patro itself (next section).

## The national patro

`horoscope/content/national/2083.json` holds राष्ट्रिय-पञ्चाङ्गम् २०८३ of the Nepal
Panchanga committee, day by day: tithi, nakshatra, yoga, karana and the Moon's sign with
their ends, sunrise, sunset, and every entry of the festival column exactly as printed
(1 marks heavy type). `pipeline/sitegen/national.py` lays it over the computed days, the
readings follow its facts, and the pages name it as their source. A year without such a
file keeps our calculation and says so. The engine and its tests do not read it.

How 2083 was read, to be repeated for a new year: the PDF has no text, but its digits are
outlines of one font, so each was told by its shape, not by OCR. Every end time was tested
against the घटी–पल column beside it (sunrise + घटी × 24 min), and every tithi, nakshatra,
yoga, karana and sign against the one before it. Where the print contradicts itself, the
file says so under `corrections`. The festival column was read twice, by readers working
apart, compared, and the easily confused letters counted against their outlines.
`pipeline/tests/test_national_patro.py` repeats the tests that need no PDF.

## Known limits

- **BS table.** Dates outside BS 1975–2100 are refused. The source table's
  BS 2096 totals 364 days; `tests/bs.mjs` records that so a correction is
  noticed. A second published table disagrees with this one for BS 2062 and
  BS 2087, so treat BS dates far from the present as provisional.
- **Earth's rotation.** Future dates assume the current length-of-day trend
  holds. A drift of one second moves an anga's end time by one second.
- **Node only.** `bs.mjs`, `rashifal.mjs` and `compute.mjs` read files and
  use `node:crypto`. `sky.mjs` and the anga code have no Node dependencies.
