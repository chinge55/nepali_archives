# Identifying a poem's छन्द

In कविता लेखन, paste a verse and open **छन्द पत्ता लगाउनुहोस्**. Four or more
lines give the detector more evidence than a single line. Keep blank lines
between stanzas. The panel follows edits while open. A background worker
processes the text on the device. Closing the panel stops the worker.

Select a section to locate its text and see its strongest candidate. The
overall result shows the candidate's evidence, an example, alternatives
when available and any proposed reading. **यो छन्दमा जाँच्नुहोस्** selects
the writing template. This action can be undone. The editor continues to
check the author's original line breaks and pronunciation. A recognisable
metre can still have departures in individual lines.

## Same-text comparison

Run from the repository root with Node 20 or newer.

```sh
node chhanda_writer/pipeline/benchmark.mjs
node chhanda_writer/pipeline/benchmark.mjs --details > /tmp/chhanda-comparison.json
node --test chhanda_writer/tests/*.mjs
```

The benchmark compares the ranking from [a3897fe](https://github.com/chinge55/nepali_archives/blob/a3897fe1b6a01c2c98d607ee5e27e8b5649185c3/chhanda_writer/pipeline/suggest.mjs)
with the shared detector. Both receive the same text. The original scanner,
catalogue and matching helper are unchanged in this comparison. The baseline
orders exact matching पाउ by frequency, then by metre ID. The new detector
ranks up to three suggestions and may return none. An abstention counts as
a miss wherever a metre is expected.

The corpus contains 679 assessments. The script checks text and source
fingerprints, sets aside 352 uncertain annotations and uses the 327 reviewed
works. Its manifest hash covers the paths, text digests, statuses, types,
metres and passage locators in sorted order.

```text
78d75742061b7abbb68a93670276d1e966d8beaa01cab48184246bae503d989a
```

| First suggestion agrees with review | Original | Proposed | Gained / lost |
| --- | ---: | ---: | ---: |
| Single-metre works | 174/214 (81.31%) | 214/214 (100%) | 40 / 0 |
| Same works limited to the original 24 forms | 174/186 | 186/186 | 12 / 0 |
| Located passages in mixed works | 101/110 (91.82%) | 109/110 (99.09%) | 8 / 0 |
| Same passages limited to the original forms | 101/102 | 102/102 | 1 / 0 |
| First four lines of single-metre works | 164/214 (76.64%) | 197/214 (92.06%) | 34 / 1 |
| First two lines of single-metre works | 124/214 (57.94%) | 150/214 (70.09%) | 26 / 0 |

**These are development results.** The archive review, guides and detector
share rules and examples. We inspected these works and adjusted heuristics
during development. The perfect whole-work result measures agreement on
this collection. Estimating accuracy on new writing requires an independent
collection with expert readings. Inference receives no work IDs, titles,
labels or reference passages.

### Where it still struggles

- Passage scoring supplies each reviewed start and end line, trimming outer
  whitespace as in the original review. The detector abstains on the
  वियोगिनी passage of तरुण तपसी. Locating the passage automatically is a
  separate task.
- Without locators, the detector flags 35 of 37 mixed works and none of the
  other 290 reviewed works. It misses the mixed designation in प्रश्न–उत्तर
  and प्रतिज्ञा पाल !. The original and proposed whole-work top three recover
  79 and 80 of 109 reviewed work–metre pairs. Taking the union of local first
  choices recovers 108. This last measure allows more than three guesses and
  does not require a match at the correct location. Mixed annotations are
  partial, so additional suggested metres cannot all be scored as errors.
- Short excerpts take the first two or four lines containing Devanagari
  letters, retaining punctuation and possible headings. Both inherit the
  whole-work label. On four lines the proposed detector abstains 15 times
  and misranks two works. बुद्धिविनोदको पहिला विनोद switches from the broader
  द्वादशाक्षरी उपजाति to वंशस्थ, its opening component. दशैं gets a weak
  विद्युन्माला suggestion. On two lines it abstains 64 times.
- On the 76 reviewed free-verse works the number with a whole-work suggestion
  falls from 8 to 0. Both give zero suggestions on four-line openings.
  On two lines the original gives zero and the proposed detector gives two
  weak count-based suggestions, for तिमी र म and बियोग. Returning no match
  says only that the evidence was insufficient. It never assigns मुक्तछन्द.

### Confidence check

The panel shows qualitative evidence bands. Only a leading candidate with
a score margin of at least 0.12 can rise above low. Strong evidence requires
three direct pattern matches and a score of at least 0.65. Medium requires
two matching units and at least 0.30. Mere totals for गीति and पादाकुलक
stay low until four matching units. Counts and folk gait never reach strong.

For each offered first choice on the two- and four-line openings, the script
estimates the band's agreement from other authors, adding one success and one
failure for smoothing. The table includes free verse as a negative control.
The two excerpts from a given poem overlap. Only this calibration calculation
excludes the author, and the ranking rules were developed on the full corpus.

| Evidence | Correct / offered | Mean estimated agreement | Brier score |
| --- | ---: | ---: | ---: |
| Strong | 95/95 | 98.50% | 0.0002 |
| Medium | 157/157 | 99.13% | 0.0001 |
| Low | 95/99 | 94.10% | 0.0400 |

The two stronger levels have indistinguishable observed accuracy here.
The interface avoids presenting these sample rates as a probability for a draft.

## How the detector works

- [identify.js](../assets/chhanda/identify.js) uses the writer's scanner,
  templates and explicit reading overrides. It compares printed lines with
  non-overlapping pairs and triples inside each block. A hard danda, slash,
  vertical bar or blank line blocks reconstruction. Full-length continuous
  blocks divisible into four-line stanzas also get local decisions.
- The matcher tests the licensed final weight and form-specific बहर endings.
  Direct matches score 1. One proposed final-अ suppression scores 0.7,
  one weight substitution 0.4 and a missing or extra syllable 0.25.
  A proposed reading is labelled and never applied to the draft. The panel
  can locate a sample deviation. The manual checker gives full alignment.
- वियोगिनी and पुष्पिताग्रा use ordered odd/even templates, including
  two पाउ printed together. अनुष्टुप् tests the पथ्या cadence at positions
  five through seven. औपच्छन्दसिक also tests the र–य ending. गीति checks
  alternating 12/18 totals, पादाकुलक checks repeated 16-matra lines and
  झ्याउरे looks for recurring 5+5+6 phrasing at word boundaries. These are
  clues for review. Other variants, internal मात्रा groups, historical
  pronunciation and folk rhythms still need a human reading.
- Ranking uses weighted support per examined unit with discounts for joined
  lines and less specific evidence. The twelve-syllable उपजाति family needs
  evidence of इन्द्रवंशा to outrank consistent वंशस्थ. Local decisions with
  competing strong forms can trigger a mixed reading. A local count alone
  cannot establish a change. Reader and search labels remain editorial.

## Archive review

```sh
node chhanda_writer/pipeline/suggest.mjs --output /tmp/chhanda-review.json
node chhanda_writer/pipeline/suggest.mjs --unreviewed --output /tmp/chhanda-pending.json
```

Report version 2 retains the work identifiers, digests and review flags.
Candidates now expose `matching_units`, `near_units`, `reading_units`,
`examined_units` and `lines_per_unit` in place of the old exact-pada counts.
A unit may be a printed line, a reconstruction or a line holding two पाउ.
For ordered pairs the evidence is scored together. Structural candidates
are marked separately. Each stanza gives a zero-based index, a half-open
UTF-16 range into the unmodified source, and up to three suggestions.
The script writes only its report. Source evidence and editorial review
are still required to publish a tag.
