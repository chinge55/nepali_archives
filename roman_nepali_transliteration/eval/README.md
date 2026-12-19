# Typing accuracy

This benchmark compares the first word the editor would commit and the five candidates available for correction. The evaluation runs locally against the same engine and JSON assets used by the typing page.

## Context and local spelling prediction

All three versions use the same word pairs, sentence slice, dictionaries and default English preservation. The word scorer supplies no context. The sentence scorer passes the last predicted word to the next lookup and resets at each new sentence.

| Metric | Main `bfa418d` | Rules and morphology `01ccf08` | With context and prediction |
| --- | ---: | ---: | ---: |
| Aksharantar top 1 | 36.77% | 42.84% | 50.18% |
| Aksharantar top 3 | 49.79% | 54.01% | 61.08% |
| Aksharantar top 5 | 51.55% | 57.40% | 63.74% |
| Aksharantar mean reciprocal rank | 0.4324 | 0.4876 | 0.5570 |
| Aksharantar character error rate | 29.76% | 26.23% | 22.03% |
| LipiMix word error rate | 60.89% | 57.41% | 56.84% |
| LipiMix character error rate | 25.28% | 24.05% | 23.61% |

Compared with main, 604 first choices improved and 54 regressed on 4,101 pairs. Of those 54, 49 still appear in the top five. Compared with the rules revision, 362 improved and 61 regressed. All 61 remain in the top five. On inputs of nine or more letters, correct first choices went from 638 to 866 to 1,039 out of 1,681.

First-choice accuracy varies sharply by [source](https://github.com/AI4Bharat/IndicXlit/blob/master/Dataset_Format/README.md). The final engine matched 1,631/2,108 frequent words (`AK-Freq`), 367/1,176 Indian named entities (`AK-NEI`) and 60/817 foreign named entities (`AK-NEF`). Single references penalize spelling variants. English preservation can also conflict with a Devanagari reference. Treat both external datasets as regression checks since they have been inspected during development.

### Synthetic typing check

[typing.txt](typing.txt) contains 160 newly written sentences across everyday speech, informal chat, literary language and mixed English. The sentences and acceptable variants were fixed separately before scoring. No user typing logs were used. The examples can share vocabulary with development cases and have no independent human review. They are useful for comparing releases but cannot estimate accuracy for all users.

| Metric | Main | Rules and morphology | With context and prediction |
| --- | ---: | ---: | ---: |
| First reference only | 664/847 | 694/847 | 716/847 |
| Any listed spelling | 697/847 | 732/847 | 747/847 |
| Whole sentences matching all tokens with variants | 51/160 | 75/160 | 79/160 |

With the predictor disabled, the new engine still matched 746/847 tokens with variants. Context and spoken spellings account for most of this gain. Each line pairs space-separated input and output tokens. Slashes separate acceptable spellings, with the preferred form listed first. The scorer preserves token boundaries and NFC-normalizes candidates. Do not train or derive aliases from these examples.

### How candidates are ranked

- Common pronunciations compete with exact spellings using corpus frequency. For example, `gharma` can produce घरमा while घर्म remains selectable. The engine builds inflections from dictionary verbs, tries longer suffixes first and scores both halves of possible compounds. The phonetic search scores partial spellings before pruning to 12 states per position.
- The previous word distinguishes readings such as `dui jana` → दुई जना and `ghar jana` → घर जान. Spoken variants use the literal lowercase input so `vanyo` and `banyo` stay distinct.
- For lowercase words of 3–24 letters, an optional [spelling predictor](../pipeline/README.md#optional-spelling-predictor) uses up to five letters on either side of each keystroke. A six-way beam joins the predicted fragments. The engine combines those costs with character frequencies and evidence for suffixes or compounds. The previous first choice stays in the first two slots when prediction changes the winner.
- Direct dictionary hits, recognized verbs, exact aliases, context and English mode keep priority over predictions. Predictions can supply extra alternatives. The browser fetches only static assets, and typing works if the optional module or weights fail to load. The poetry writer keeps its existing core dictionary.
- Development used Aksharantar validation words and examples outside the pinned LipiMix slice. The predictor trains only on Aksharantar training rows. No test pair was added to the dictionaries.

The design draws on [Akshar's morphology engine](https://github.com/Rajsitaula/akshar/blob/a0c4b50df06ceb9752c91b97073dbcebeb8ff8de/core/nepali-linguistics/src/commonMain/kotlin/org/akshar/linguistics/NepaliMorphologyEngine.kt) and research on [weighted transliteration](https://aclanthology.org/W17-4002/) and [Roman spelling variants](https://aclanthology.org/W19-3114/). The implementation uses the existing NepaliArchives rules and dictionaries.

## Baseline and first implementation

| Metric | Base commit `ab868c1` | Accuracy branch |
| --- | ---: | ---: |
| Aksharantar top 1 | 28.92% | 36.77% |
| Aksharantar top 5 | 37.60% | 51.55% |
| Aksharantar mean reciprocal rank | 0.3221 | 0.4324 |
| Aksharantar character error rate | 33.48% | 29.76% |
| LipiMix word error rate | 66.93% | 60.89% |
| LipiMix character error rate | 26.75% | 25.28% |

Of 4,101 word pairs, 333 moved into first place and 11 previously correct first choices regressed. The five suggestions recovered 593 targets and lost 21. The 4,054 sentence pairs contain 48,325 reference tokens after punctuation normalization. The sentence references favor Devanagari spellings of English words. The separate mixed-language checks exercise literal English preservation.

The Aksharantar test file and this LipiMix slice were previously used for error analysis. Treat these results as regression comparisons. A future release-quality estimate requires an independent, unseen set of naturally typed sentences and archive queries with accepted variants. The separate smoke tests specify expected product behavior.

## Reproduce

Run from the repository root with Python 3 and Node 20 or later. Supply the [AI4Bharat Aksharantar Nepali archive](https://huggingface.co/datasets/ai4bharat/Aksharantar/resolve/ffda2564149218a91126f2e327139ae7e58c4423/nep.zip) and the [original LipiMix CSV](https://github.com/oceangiri23/Transliteration/blob/2cb5a442cbefeec5ae375a715d2b93741e1ef4f9/Final%20Datasets/Parallel/Parallel_orginal.csv). The preparation script verifies both SHA-256 digests. It reads the official word-test file, removes duplicate sentence pairs and assigns all equivalent Roman sentences to the same deterministic 20% slice. Raw external data belongs in the ignored data directory.

```sh
project=roman_nepali_transliteration
python3 "$project/eval/prepare.py" "$project/data/nep.zip" "$project/data/LipiMix.csv" "$project/build/eval"

# Rank arrays keep input order. Zero means absent from the five suggestions.
node "$project/eval/score.mjs" assets/type "$project/build/eval" "$project/build/new-ranks.json"

# Extract the original engine and static dictionaries to compare the identical rows
mkdir -p "$project/build/base"
git archive bfa418debcb67ced440a5dba1658c1a38a5fc6df assets/type | tar -x -C "$project/build/base"
node "$project/eval/score.mjs" "$project/build/base/assets/type" "$project/build/eval" "$project/build/base-ranks.json"

# Also compare the revision before local prediction
mkdir -p "$project/build/rules"
git archive 01ccf0847fffc39f2df524ea8687ce8ac85c3588 assets/type | tar -x -C "$project/build/rules"
node "$project/eval/score.mjs" "$project/build/rules/assets/type" "$project/build/eval"

node "$project/eval/regression.mjs"
node "$project/poc/test_engine.mjs"
python3 "$project/pipeline/test_normalize.py"
python3 "$project/pipeline/test_supplement.py"
```

Word matching uses Unicode NFC and a single reference per row. WER uses token-level edit distance divided by reference tokens. CER uses Unicode code points. Both sentence scores ignore punctuation, retain spaces between tokens, and use the engine's first candidate at each step. The engine receives the preceding predicted word. Physical keyboard behavior, punctuation and draft editing are covered separately by the browser suite.

## Historical implementation and limits

- Literal Roman aliases preserve meaningful distinctions such as `pani` and `paani`. The supplementary index records 17,563 attested Roman spellings from Aksharantar training and validation pairs, after a phonetic agreement check.
- The supplement supplies 13,440 additional forms from the Leipzig Nepali 2010 news corpus. The earlier dictionary loads and remains usable independently. Suffixes use known stems and compound candidates use known constituents.
- For ambiguous words, a compact bigram table uses the preceding word at the editor caret. Rendering and Space use the same context. The editor preserves user-entered word boundaries. The poetry writer retains its existing core-only loading policy.
- Before the weighted search, unknown words used the existing phonetic rules with a wider beam for inputs of 3–32 letters. A character-trigram model built from the base lexicon scored those candidates. A new first choice required a score margin of six. That margin was selected using rule-fallback words in the Aksharantar validation file, which also contributed aliases to the historic lexicon.
- The curated checks passed for 20/20 everyday words, 13/13 literary cases, 5/5 inflections, 20/20 mixed-language cases and 3/3 literals. They are development regressions, with no claim of population accuracy.
- The optional supplement is roughly 0.35 MB compressed. In one desktop Chromium run, the 95th-percentile time from keydown to updated suggestion DOM was 1.6 ms over 228 keys. A phone-sized viewport at 4× CPU throttling measured 8.4 ms over the same keys. Physical-phone performance remains unmeasured.

Use the existing Puppeteer setup and a locally served build for the browser checks:

```sh
TYPE_TEST_URL=http://localhost:8261/type/ node roman_nepali_transliteration/poc/test_type_browser.cjs
TYPE_TEST_URL=http://localhost:8261/type/ node roman_nepali_transliteration/eval/browser-latency.cjs
```
