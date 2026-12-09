"""Prepare the pinned external evaluation inputs without fetching or training."""
import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import unicodedata
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'pipeline'))
from aksharantar import parse_row

DIGEST = {
    'aksharantar': 'c43998103083d247af5060dc87d3c35fa9094308545678cd845942bc18a196f9',
    'lipimix': '40ed5410b2f45bb0e757e21992f6ea64d8108263fd092769397e74c3a6945af2',
}


def cleaned(text):
    return ' '.join(unicodedata.normalize('NFC', text).split())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('aksharantar', type=Path)
    parser.add_argument('lipimix', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    for name, expected in DIGEST.items():
        if hashlib.sha256(getattr(args, name).read_bytes()).hexdigest() != expected:
            parser.error(f'{name} differs from the pinned release')
    with ZipFile(args.aksharantar) as archive:
        with archive.open('nep/nep_test.json') as stream:
            rows = [parse_row(x) for x in io.TextIOWrapper(stream, encoding='utf-8') if x.strip()]
    words = [[r['english word'].strip(), cleaned(r['native word']), r['source']] for r in rows]
    with args.lipimix.open(encoding='utf-8', newline='') as src:
        pairs = dict.fromkeys((cleaned(r['romanized']), cleaned(r['devanagari']))
                              for r in csv.DictReader(src) if r['romanized'] and r['devanagari'])
    sentences = []
    for roman, deva in pairs:
        key = re.sub(r'[\W_]+', ' ', roman.lower()).strip()
        if int(hashlib.sha256(key.encode()).hexdigest()[:8], 16) % 5 == 0:
            sentences.append([roman, deva])
    args.output.mkdir(parents=True, exist_ok=True)
    for name, data in [('words', words), ('sentences', sentences)]:
        (args.output / f'{name}.json').write_text(json.dumps(data, ensure_ascii=False), encoding='utf-8')
        print(f'{name}: {len(data)}')


if __name__ == '__main__':
    main()
