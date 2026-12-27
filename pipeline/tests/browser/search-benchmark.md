# Lines in Nepali letters

A search in Nepali letters used to need every word exactly as the archive prints it. Old poems are spelled differently
in every book and on every site, so a line copied from elsewhere, or typed from memory, was usually not found. Since
December 2026 `near.js` looks such a line up in a small index of folded words (`pipeline/sitegen/lines.py`), opens the
likeliest pages and compares the whole line with the print by edit distance.

The questions are lines of the archive in four forms: as printed; with one to three changes a reader makes (vowel
length, ब/व, श/स, a dropped हलन्त, को or मा written apart); as they stood in an earlier copy taken from another site,
where that differs; and with one word missing, added or replaced. Titles were changed in the same way. Ranking was tuned
on one half of the works; the figures are from the other half. "Before" is from the first half, which was the only one
measured with the old search.

| Right work among the first three | Before | Now |
| --- | ---: | ---: |
| Line as printed | 97% | 100% |
| Reader's own spelling | 14% | 100% |
| Copied from another site | 29% | 100% |
| One word wrong | 59% | 97% |
| Title in another spelling | 83% | 97% |

A first search on 3G (200 KB/s, 300 ms, a processor four times slower) loaded 1.9 to 3.2 MB in 11 to 18 seconds; it now
loads 0.3 to 0.8 MB in 4 to 7 seconds, including the title list. These are constructed questions, not live traffic.

# Roman passage search

Archive search uses the typing engine to propose readings of Roman words. The search box keeps what the reader typed. In such a query, Devanagari and number tokens stay literal. A search for `jarur sathi ma pagal` still finds the printed **जरूर साथी म पागल**, even when the typing editor prefers different spellings. A search for `jhan aago vayo` can now find **झन् आगो भयो**.

The title list still responds immediately. After the search debounce, eligible Roman queries load the same versioned assets as the two editors. Exact Roman titles and authors take precedence over generated titles. The dictionary and Pagefind run independently of the typing engine, so the first archive results are available even if that download stalls.

Full-text retrieval keeps up to 24 original query combinations. A complete phrase found by the archive dictionary takes priority. For a single word with fewer than ten exact results, or a query with no matching phrase, up to 12 more combinations can be searched. The second pass interleaves the original surface forms with contextual predictions. It checks the existing dictionary for nasalized forms and alternate past-tense endings. Extra matches require adjacent words in the source text and respect the same scope filters. Queries above 16 tokens or with a token over 32 characters use the original search alone. The full model, dictionaries, rules and modules add about 1.72 MB gzip on a cold Roman search. Devanagari-only searches skip the typing download.

## Results

The control used the search script from `bfa418d`, unchanged through `0ccfb16`. The two scripts ran against the same 933 indexed pages, title index, archive dictionary and Pagefind 1.5.2 index. The benchmark submits each query to the home search box in Chromium and inspects the displayed full-text results. A page match requires the exact target path, including the page number for long works. A phrase match additionally requires one highlight covering the reference on that page, ignoring punctuation, spacing and joiners after Unicode NFC normalization.

| Measure | Dictionary and Pagefind | With shared predictions |
| --- | ---: | ---: |
| Held-out first page | 30/46 (65.2%) | 40/46 (87.0%) |
| Held-out target in first ten | 34/46 | 41/46 |
| Held-out first page with exact highlight | 29/46 | 40/46 |
| Development first page | 44/60 | 53/60 |
| Development first page with exact highlight | 38/60 | 53/60 |

All 30 previously correct first results on the held-out queries stayed first. The ten gains included five informal queries, two shorthand queries, two historical spellings and one plain query. Six queries still missed first place, including four in the historical group.

The [46 held-out queries](search-holdout.tsv) use Roman input from ten authors and separate works from the [60 development queries](search-passages.tsv). The latter cover all eleven authors, including six mixed-script and five Devanagari controls. We inspected development errors when refining the search. Each target phrase occurs on a single indexed page. These are constructed queries based on public archive texts. They do not measure live user traffic, title ranking, or false positives for queries with no intended answer. The browser regressions separately check titles, quotes, unknown words, filters, retry, highlighting and unavailable predictions.

## Reproduce

From the repository root, use the site's usual build dependencies, Chromium, Node 20 or later and Puppeteer 21.11.0. Build once. To compare both clients against the identical index, copy the built site to a temporary directory and replace only its generated search script with the historical one.

```sh
python3 pipeline/build_index.py
python3 pipeline/build_site.py --reader-assistance
npx -y pagefind@1.5.2 --site site
control=$(mktemp -d)
cp -R site/. "$control/"
git show bfa418debcb67ced440a5dba1658c1a38a5fc6df:assets/site/search.js |
  PYTHONPATH=pipeline python3 -c '
import json, sys
from sitegen.config import GENRE
labels = json.dumps({k: v[0] for k, v in GENRE.items()}, ensure_ascii=False)
sys.stdout.write(sys.stdin.read().replace("__GENRE_MAP__", labels))
' > "$control/search.js"

python3 -m http.server 8261 --bind 127.0.0.1 --directory "$control" &
first=$!
python3 -m http.server 8262 --bind 127.0.0.1 --directory site &
second=$!
trap 'kill "$first" "$second"' EXIT
for port in 8261 8262; do
  export SEARCH_TEST_URL="http://127.0.0.1:$port/"
  node pipeline/tests/browser/benchmark-search.cjs --holdout
  node pipeline/tests/browser/benchmark-search.cjs
done
```

The JSON reports each query's target rank (zero if absent), highlight status and elapsed time from the input event to settled results, including the 250 ms debounce. Existing results can be visible before the optional second pass finishes. Timing depends on the server, browser, caching and CPU load.
