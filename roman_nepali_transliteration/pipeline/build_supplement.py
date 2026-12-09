"""Build the optional backoff vocabulary and selected bigrams from Leipzig news."""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import re

from aksharantar import parse_row
from translit_keys import edit_le, key_romanize, normalize, word_keys

ASSETS = Path(__file__).resolve().parents[2] / 'assets/type'
WORD = re.compile(r'[ऄ-ह][ऀ-ॣॱ-ॿ]*')
# Only disambiguate these spellings. Context never invents a new output word.
AMBIGUOUS = {
    'pani': ['पनि', 'पानी'], 'din': ['दिन', 'दीन'], 'tara': ['तर', 'तारा'],
    'ki': ['कि', 'की'], 'ra': ['र', 'रा'], 'ta': ['त', 'ता'],
    'phool': ['फूल', 'फुल'], 'ful': ['फूल', 'फुल'],
}


def vocabulary(path, known):
    counts = Counter()
    for line in path.read_text(encoding='utf-8').splitlines():
        _, word, frequency = line.split('\t')
        frequency = int(frequency)
        if frequency >= 5 and WORD.fullmatch(word) and word not in known:
            counts[word] += frequency
    buckets = defaultdict(list)
    for word in sorted(counts, key=lambda w: (-counts[w], w))[:30_000]:
        key = normalize(key_romanize(word))
        if len(key) >= 3:
            buckets[key].append(word)
    return dict(buckets)


def surface_aliases(directory, words):
    """Keep actual Roman spellings alongside the folded lookup keys."""
    rank = {word: i for i, word in enumerate(words)}
    keys = {word: word_keys(word) for word in rank}
    canonical = {word: key_romanize(word) for word in rank}
    aliases = defaultdict(set)
    for filename in ('nep_train.json', 'nep_valid.json'):
        with (directory / filename).open(encoding='utf-8') as source:
            for line in source:
                row = parse_row(line)
                word = row['native word'].strip()
                if word not in rank:
                    continue
                raw = row['english word'].strip().lower()
                if raw == canonical[word] or not re.fullmatch('[a-z]{4,}', raw):
                    continue
                key = normalize(raw)
                primary = normalize(canonical[word])
                if key in keys[word] or edit_le(primary, key, max(1, len(primary) // 5)):
                    aliases[raw].add(word)
    return {raw: sorted(forms, key=rank.__getitem__) for raw, forms in aliases.items()}


def spelling_costs(words):
    """Quantized character n-gram costs learned from the shipped vocabulary."""
    counts = Counter()
    for word in words:
        padded = '^^' + word + '$'
        for j in range(2, len(padded)):
            for order in (1, 2, 3):
                counts[padded[j + 1 - order:j + 1]] += 1
    characters = sum(n for gram, n in counts.items() if len(gram) == 1)
    costs = {}
    for gram, n in counts.items():
        if n >= 2:
            total = counts[gram[:-1]] if len(gram) > 1 else characters
            costs[gram] = min(160, round(-16 * math.log((n + .3) / (max(n, total) + 3))))
    return costs


def contextual_choices(path):
    targets = {word for variants in AMBIGUOUS.values() for word in variants}
    after = defaultdict(Counter)
    with path.open(encoding='utf-8') as source:
        for line in source:
            _, sentence = line.split('\t', 1)
            previous = ''
            for token in sentence.split():
                if token in targets:
                    after[previous][token] += 1
                previous = token if WORD.fullmatch(token) else ''
    mapping = {}
    for roman, variants in AMBIGUOUS.items():
        choices = {}
        for previous, frequencies in after.items():
            counts = [frequencies[word] for word in variants]
            peak = max(counts)
            if peak >= 8 and peak >= .9 * sum(counts):
                choices[previous] = variants[counts.index(peak)]
        mapping[roman] = choices
    return mapping


def write_supplement(corpus, assets):
    known = [w[0] for w in json.loads((assets / 'lexicon-full.json').read_text())['words']]
    extra = vocabulary(corpus / 'nep_news_2010_300K-words.txt', set(known))
    words = known + [form for bucket in extra.values() for form in bucket]
    data = {
        'version': 1,
        'source': 'Leipzig Nepali news 2010 300K (frequency and bigrams); AI4Bharat Aksharantar Nepali train and validation (Roman aliases)',
        'words': extra,
        'surfaces': surface_aliases(corpus, words),
        'spelling': spelling_costs(known),
        'context': contextual_choices(corpus / 'nep_news_2010_300K-sentences.txt'),
    }
    (assets / 'lexicon-extra.json').write_text(
        json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':')) + '\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus', type=Path, help='directory containing training pairs and Leipzig news text files')
    parser.add_argument('--assets', type=Path, default=ASSETS)
    args = parser.parse_args()
    write_supplement(args.corpus, args.assets)
