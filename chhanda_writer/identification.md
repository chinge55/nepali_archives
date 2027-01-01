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
24 fixed-pattern entries and matching helper are unchanged in this comparison. The baseline
orders exact matching पाउ by frequency, then by metre ID. The new detector
ranks up to three suggestions and may return none. An abstention counts as
a miss wherever a metre is expected.

The original corpus at `a3897fe` contains 679 assessments. The script checks text and source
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
  falls from 8 to 0. Both give zero suggestions on four- and two-line
  openings. Checking internal groups removes the two weak suggestions for
  तिमी र म and बियोग seen in the previous detector. The detector never
  infers मुक्तछन्द from insufficient evidence.

### Confidence check

The panel shows qualitative evidence bands. Only a leading candidate with
a score margin of at least 0.12 can rise above low. Strong evidence requires
three direct pattern matches and a score of at least 0.65. Medium requires
two matching units and at least 0.30. गीति and the sung metres stay low
until four matching units. Counts and folk gait never reach strong.

For each offered first choice on the two- and four-line openings, the script
estimates the band's agreement from other authors, adding one success and one
failure for smoothing. The table includes free verse as a negative control.
The two excerpts from a given poem overlap. Only this calibration calculation
excludes the author, and the ranking rules were developed on the full corpus.

| Evidence | Correct / offered | Mean estimated agreement | Brier score |
| --- | ---: | ---: | ---: |
| Strong | 95/95 | 98.50% | 0.0002 |
| Medium | 154/154 | 99.13% | 0.0001 |
| Low | 98/100 | 97.22% | 0.0200 |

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
  12/18 pairs and can compare two printed 30-matra halves.
- सवाई (8+6), झ्याउरे (5+5+6), पादाकुलक (16), सार (16+12), सरसी (16+11) and
  वीर (16+15) share one sung matcher, described below.
- आर्या needs the ordered 12+18 and 12+15 halves, printed in two or four
  lines. The आर्या family checks the internal groups, including the short
  sixth group of the second half. A 30-matra opening alone is ambiguous.
  At least two local आर्या decisions are needed to flag a change of metre.
- Ranking uses weighted support per examined unit with discounts for joined
  lines and less specific evidence. The twelve-syllable उपजाति family needs
  evidence of इन्द्रवंशा to outrank consistent वंशस्थ. Local decisions with
  competing strong forms can trigger a mixed reading. A local count alone
  cannot establish a change. Reader and search labels remain editorial.

## Measuring the folk and matra extension

The four new IDs (सवाई, आर्या, वीर and सार) come from the companion
[reading guides and archive review](https://github.com/chinge55/nepali_archives/pull/12).
The detector follows the installed catalogue. With just the original
catalogue, झ्याउरे, पादाकुलक and गीति still get the updated rules.

On the same 352 original uncertain records, the earlier detector offered
50 whole-work suggestions. The combined update offers 76. It adds 33
(19 सवाई, 7 झ्याउरे, 4 सार, 2 आर्या, 1 वीर), withdraws seven weak
पादाकुलक readings and changes गाउँ दिने कथा from विद्युन्माला to सवाई.
Counting only the 335 records pending after the first editorial pass
gives 36 versus 62 suggestions. Of the 16 further editorial decisions,
15 have a new suggestion and one has the revised reading. Two records
are editions of कविकवितालाप. Of 319 still uncertain, 46 have suggestions.

The following comparison scores both versions against the **same expanded
review**. The original benchmark above stays separate. The expanded review
uses all 679 text files with 360 reviewed records. Its manifest digest is
`16519232adc3b0c485aabd6baad932a490320c6528772f3c021c80a8f8880889`.

| Measure | Earlier detector (3d4dbc9) | With both changes |
| --- | ---: | ---: |
| Single-metre first choice | 228/242 | 242/242 |
| Located passages | 113/119 | 118/119 |
| Mixed works flagged | 35/39 | 37/39 |
| False mixed flags | 0/321 | 0/321 |
| First four lines | 207/242 | 210/242 |
| First two lines | 157/242 | 158/242 |
| Free-verse suggestions, full / four / two lines | 0 / 0 / 2 of 79 | 0 / 0 / 0 of 79 |

This is a regression test. Candidate selection influenced the review, and
an edition is a record even when another version of the poem exists.
Short pastes remain difficult. Just three of the 14 additional single-metre
readings are recognised from the first four lines.

### Reproduction

Run in a checkout containing both changes. Use a separate corpus directory
to keep annotation changes independent of the scanner and catalogue.
`--corpus` takes a repository root containing `archives/`. The commands
below use a temporary directory and leave the working tree untouched.

```sh
d=$(mktemp -d)
mkdir "$d/fixed" "$d/before"
git archive a3897fe1b6a01c2c98d607ee5e27e8b5649185c3 archives | tar -x -C "$d/fixed"
git archive 3d4dbc9fbd6da3c09fe1ad1cf5d3e897cc2e0162 assets/chhanda chhanda_writer/pipeline | tar -x -C "$d/before"
cp chhanda_writer/pipeline/benchmark.mjs chhanda_writer/pipeline/suggest.mjs "$d/before/chhanda_writer/pipeline/"
for version in before after; do
  code="$d/before"
  if [ "$version" = after ]; then code="$PWD"; fi
  runner="$code/chhanda_writer/pipeline"
  node "$runner/benchmark.mjs" --corpus "$d/fixed" --details > "$d/$version-original.json"
  node "$runner/benchmark.mjs" --corpus "$PWD" --details > "$d/$version-expanded.json"
  node "$runner/suggest.mjs" --corpus "$d/fixed" --unreviewed --output "$d/$version-pending.json"
done
```

Compare the second element of each `top1` array across files. The first
element always uses the original fixed-pattern baseline. Check identical
`sha256` values within each pair. For pending records, join on `work`,
verify equal `text_sha256` and compare `candidates[0]?.metre`.

## Archive review

```sh
node chhanda_writer/pipeline/suggest.mjs --output /tmp/chhanda-review.json
node chhanda_writer/pipeline/suggest.mjs --unreviewed --output /tmp/chhanda-pending.json
```

Report version 2 retains the work identifiers, digests and review flags.
Candidates now expose `matching_units`, `near_units`, `reading_units`,
`examined_units` and `lines_per_unit` in place of the old exact-pada counts.
A unit may be a printed line, a reconstruction or a line holding two पाउ.
For ordered pairs the evidence is scored together. `wrapped_pairs` counts
pairs read as one folk phrase within a mixed layout. Both source rows
contribute to unit counts. `division` gives the sample's grouping when known. Structural candidates
are marked separately. Each stanza gives a zero-based index, a half-open
UTF-16 range into the unmodified source, and up to three suggestions.
The script writes only its report. Source evidence and editorial review
are still required to publish a tag.

## Complete review of 24 December 2026

All 826 poetic works were measured again with a tolerant reading: old
spelling, a light last syllable, conjuncts counted either way and vowels the
poet shortens or lengthens for the metre. A poem is no longer left without a
name for one departing syllable. The text itself is never changed.

- Fifteen metres were added to the catalogue because poems of the archive use
  them: रथोद्धता, स्रग्विणी, मल्लिका, संयुता, कनकमञ्जरी, दोधक, प्रहर्षिणी,
  भुजङ्गसङ्गता, तामरस, मालती, माणवक, चन्द्रवर्त्म, सरसी and two forms of मुजारे.
- A mixed work now lists every stretch of every metre, not selected samples.
  Stretches of up to four unnamed lines are joined to the metre around them.
- A counted metre (सवाई, झ्याउरे, पादाकुलक, सार, सरसी, वीर) is named only when
  a separate reading of the poem and the count agree. The readers did not see
  the scores. Known poems hidden among the sheets checked the readers: 36 of
  44 matched, and no free verse was given a metre.
- Reviewed works rose from 360 to 533. 292 stay open, each with a reason.

Run with the enlarged review, the detector's first choice is right for 267
of 272 single works in a fixed pattern (98%) and 75 of 135 in a counted metre
(56%). It finds 580 of 590 located passages. It offers nothing for the 84
free-verse works. All 192 whole-work suggestions of high confidence are right.
Counted metres were therefore the part to improve, which the next section does.

## The sung matcher

A song is not written to an exact count. The earlier rules asked whether a line
has exactly fourteen syllables with breaks at 4, 8 and 14. The sung matcher asks
how much of the poem can be sung that way.

- Every word gets a range of spoken lengths instead of one number. A final अ
  and an अ inside a word (कामको, काम्को) may fall silent, and इ or उ may glide
  into the vowel before it (गाउँ). In matras, a syllable that is heavy only
  because of the next word's conjunct may stay light. Nothing in the draft changes.
- One पाउ may stand on one, two or three printed lines. The matcher chooses the
  reading of a stanza that explains most lines and leaves stray lines out. A
  refrain that does not fit counts once, however often it returns. A danda,
  slash or blank line is never read across.
- A line that fits scores 1 (0.9 with silent letters), without its inner beat
  0.8, and one syllable or matra away 0.5. सार must end in two गुरु, सरसी and
  वीर in गुरु–लघु.
- A name is offered only above the level that fewer than 3 in 1000 excerpts of
  prose and free verse reach by accident. Short texts need nearly every line.
  झ्याउरे also needs some lines (15%) that fit as written, because speech can
  bend many songs towards 5+5+6.
- When at least a quarter of the lines follow a fixed pattern in its exact
  order, that pattern is preferred, since it also explains the count.

The limits were set on one half of the counted poems, of the free verse and of
400 prose excerpts cut into lines. The other half was opened once, at the end.

| First suggestion | Earlier rules | Sung matcher |
| --- | ---: | ---: |
| Counted metres, development half | 44/72 | 65/72 |
| **Counted metres, unseen half** | 31/63 | 54/63 |
| Fixed patterns | 267/272 | 267/272 |
| Located passages | 580/590 | 579/590 |
| Free verse given a name | 0/84 | 0/84 |
| Unseen prose given a name | 2/204 | 1/204 |

The labels of the counted poems were themselves decided with a tolerant count
next to independent readers, so these figures measure agreement with the
archive's review and not with an outside authority.

It is also faster. Each line is read once and all layouts are compared by
subtracting running totals. Lines are joined without reading them again. A
four-line draft takes about 0.4 ms instead of 1.1 and a hundred lines 6 ms
instead of 20 on the same computer. `engine.js` returns the same scan as before
on 54,422 lines of the archive.
