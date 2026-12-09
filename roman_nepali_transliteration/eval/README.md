# Typing accuracy

This benchmark compares the first word the editor would commit and the five candidates available for correction. The evaluation runs locally against the same engine and JSON assets used by the typing page.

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

The Aksharantar test file and this LipiMix slice were previously used for error analysis. Treat these results as regression comparisons. A future release-quality estimate requires an independent, unseen set of naturally typed sentences and archive queries with accepted variants. The 61 hand-authored cases are behavior specifications, including known errors.

## Reproduce

Run from the repository root with Python 3 and Node 20 or later. Supply the [AI4Bharat Aksharantar Nepali archive](https://huggingface.co/datasets/ai4bharat/Aksharantar/resolve/ffda2564149218a91126f2e327139ae7e58c4423/nep.zip) and the [original LipiMix CSV](https://github.com/oceangiri23/Transliteration/blob/2cb5a442cbefeec5ae375a715d2b93741e1ef4f9/Final%20Datasets/Parallel/Parallel_orginal.csv). The preparation script verifies both SHA-256 digests. It reads the official word-test file, removes duplicate sentence pairs and assigns all equivalent Roman sentences to the same deterministic 20% slice. Raw external data belongs in the ignored data directory.

```sh
project=roman_nepali_transliteration
python3 "$project/eval/prepare.py" "$project/data/nep.zip" "$project/data/LipiMix.csv" "$project/build/eval"

# rank arrays keep input order; zero means absent from the five suggestions
node "$project/eval/score.mjs" assets/type "$project/build/eval" "$project/build/new-ranks.json"

# Extract the original engine and static dictionaries to compare the identical rows
mkdir -p "$project/build/base"
git archive ab868c1 assets/type | tar -x -C "$project/build/base"
node "$project/eval/score.mjs" "$project/build/base/assets/type" "$project/build/eval" "$project/build/base-ranks.json"

node "$project/eval/regression.mjs"
node "$project/poc/test_engine.mjs"
python3 "$project/pipeline/test_normalize.py"
python3 "$project/pipeline/test_supplement.py"
```

Word matching uses Unicode NFC and a single reference per row. WER uses token-level edit distance divided by reference tokens. CER uses Unicode code points. Both sentence scores ignore punctuation, retain spaces between tokens, and use the engine's first candidate at each step. The engine receives the preceding predicted word. Physical keyboard behavior, punctuation and draft editing are covered separately by the browser suite.

## Accuracy changes and limits

- Literal Roman aliases preserve meaningful distinctions such as `pani` and `paani`. The supplementary index records 17,563 attested Roman spellings from Aksharantar training and validation pairs, after a phonetic agreement check.
- The supplement supplies 13,440 additional forms from the Leipzig Nepali 2010 news corpus. The earlier dictionary loads and remains usable independently. Suffixes use known stems and compound candidates use known constituents.
- For ambiguous words, a compact bigram table uses the preceding word at the editor caret. Rendering and Space use the same context. The editor preserves user-entered word boundaries. The poetry writer retains its existing core-only loading policy.
- Unknown words use the existing phonetic rules with a wider beam for inputs of 3–32 letters. A character-trigram model built from the base lexicon scores those candidates. A new first choice requires a score margin of six. That margin was selected using rule-fallback words in the Aksharantar validation file, which also contributed aliases to the historic lexicon.
- The curated checks passed for 20/20 everyday words, 13/13 literary cases, 5/5 inflections, 20/20 mixed-language cases and 3/3 literals. They are development regressions, with no claim of population accuracy.
- The optional supplement is roughly 0.35 MB compressed. In one desktop Chromium run, the 95th-percentile time from keydown to updated suggestion DOM was 1.6 ms over 228 keys. A phone-sized viewport at 4× CPU throttling measured 8.4 ms over the same keys. Physical-phone performance remains unmeasured.

Use the existing Puppeteer setup and a locally served build for the browser checks:

```sh
TYPE_TEST_URL=http://localhost:8261/type/ node roman_nepali_transliteration/poc/test_type_browser.cjs
TYPE_TEST_URL=http://localhost:8261/type/ node roman_nepali_transliteration/eval/browser-latency.cjs
```
