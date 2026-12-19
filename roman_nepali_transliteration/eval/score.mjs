// Score one asset directory against the frozen word and sentence manifests.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';

const {values, positionals} = parseArgs({
  options: {
    'no-attention': {type: 'boolean'},
    'no-context': {type: 'boolean'},
    'previous-only': {type: 'boolean'},
  },
  allowPositionals: true,
});
const [assets, manifests, ranksFile] = positionals;
if (!assets || !manifests || positionals.length > 3 ||
    (values['no-context'] && values['previous-only'])) {
  throw Error('Usage: node score.mjs ASSETS MANIFESTS [RANKS] [--no-attention] [--no-context | --previous-only]');
}
const read = (root, name) => JSON.parse(fs.readFileSync(path.join(root, name + '.json'), 'utf8'));
const { createEngine } = await import(pathToFileURL(path.resolve(assets, 'engine.js')));
const engine = createEngine(read(assets, 'rules'), read(assets, 'autocorrect'), read(assets, 'english'));
engine.setLexicon(read(assets, 'lexicon-full'));
if (engine.setSupplement) engine.setSupplement(read(assets, 'lexicon-extra'));
if (engine.setSpeller && fs.existsSync(path.join(assets, 'spelling.json'))) {
  const { createSpeller } = await import(pathToFileURL(path.resolve(assets, 'spelling.js')));
  const weights = read(assets, 'spelling');
  engine.setSpeller(createSpeller(weights, {attention: !values['no-attention']}), weights.sentence);
}
const percent = (correct, total) => +(100 * correct / total).toFixed(2);
const words = read(manifests, 'words');
const sentences = read(manifests, 'sentences');
const nfc = s => s.normalize('NFC');
const tokens = s => nfc(s).replace(/[^a-zA-Z\d\u0900-\u0963\u0966-\u097f\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
function distance(a, b) {
  let costs = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    const next = [i + 1];
    for (let j = 0; j < b.length; j++) {
      next.push(Math.min(costs[j+1] + 1, next[j] + 1, costs[j] + Number(a[i] !== b[j])));
    }
    costs = next;
  }
  return costs[b.length];
}
// Score each input once so every breakdown uses the same five choices.
const results = words.map(([roman, reference, source]) => {
  const candidates = engine.candidates(roman).map(c => nfc(c.d));
  const gold = nfc(reference);
  return {source, rank: candidates.indexOf(gold) + 1,
    errors: distance([...(candidates[0] || '')], [...gold]), chars: [...gold].length};
});
function summarize(rows) {
  let first = 0, inThree = 0, inFive = 0, reciprocal = 0, errors = 0, chars = 0;
  for (const row of rows) {
    if (row.rank === 1) first++;
    if (row.rank && row.rank <= 3) inThree++;
    if (row.rank) { inFive++; reciprocal += 1/row.rank; }
    errors += row.errors;
    chars += row.chars;
  }
  return {rows: rows.length, top1: percent(first, rows.length),
    top3: percent(inThree, rows.length), top5: percent(inFive, rows.length),
    MRR: +(reciprocal / rows.length).toFixed(4), CER: percent(errors, chars)};
}
const wordGroups = {};
if (results.length && results.every(r => r.source)) {
  wordGroups.withoutForeignNames = summarize(results.filter(r => r.source !== 'AK-NEF'));
  for (const source of new Set(results.map(r => r.source))) {
    wordGroups[source] = summarize(results.filter(r => r.source === source));
  }
}

// Disabling sentence context retains the original preceding-word rules.
function lookup(word, history) {
  const previous = history.at(-1) || '';
  if (values['no-context']) return engine.candidates(word, 5, previous);
  const context = values['previous-only'] ? history.slice(-1) : history;
  return engine.candidates(word, 5, previous, context);
}
let editWords = 0, editChars = 0, totalWords = 0, totalChars = 0;
for (const [roman, reference] of sentences) {
  const predicted = [];
  for (const word of tokens(roman)) {
    predicted.push(/^[a-z]+$/i.test(word)
      ? nfc(lookup(word, predicted)[0]?.d || word) : word);
  }
  const gold = tokens(reference);
  editWords += distance(predicted, gold);
  totalWords += gold.length;
  editChars += distance([...predicted.join(' ')], [...gold.join(' ')]);
  totalChars += [...gold.join(' ')].length;
}
// The synthetic set has aligned token boundaries and slash-separated variants.
// Commit predictions as context, never a reference token.
function typingCheck() {
  const lines = fs.readFileSync(new URL('typing.txt', import.meta.url), 'utf8').split(/\r?\n/);
  let rows = 0, total = 0, strict = 0, top1 = 0, top5 = 0, exact = 0;
  for (const line of lines) {
    if (!line || line.startsWith('#')) continue;
    const [source, target] = line.split(' | ');
    const inputs = source.split(' '), refs = target.split(' ');
    if (inputs.length !== refs.length) throw Error('Misaligned typing example: ' + source);
    const predicted = [];
    let correct = 0;
    for (const [i, word] of inputs.entries()) {
      const accepted = refs[i].split('/').map(nfc);
      const choices = lookup(word, predicted).map(c => nfc(c.d));
      predicted.push(choices[0] || word);
      if (choices[0] === accepted[0]) strict++;
      if (accepted.includes(choices[0])) correct++;
      if (choices.some(c => accepted.includes(c))) top5++;
    }
    total += inputs.length;
    top1 += correct;
    rows++;
    if (correct === inputs.length) exact++;
  }
  return {rows, tokens: total, exactSentences: exact, strictTop1: percent(strict, total),
    top1: percent(top1, total), top5: percent(top5, total)};
}

const timings = [];
for (const [roman] of words.filter((_, i) => i % 25 === 0)) {
  for (let end = 1; end <= roman.length; end++) {
    const prefix = roman.slice(0, end);
    const start = performance.now();
    engine.candidates(prefix);
    timings.push(performance.now() - start);
  }
}
timings.sort((a,b) => a-b);
console.log(JSON.stringify({words: summarize(results), wordGroups,
  sentences: {rows: sentences.length, referenceTokens: totalWords,
  WER: percent(editWords, totalWords), CER: percent(editChars, totalChars)},
  typing: typingCheck(), engineP95ms: +timings[Math.ceil(.95*timings.length)-1].toFixed(3)}, null, 2));
if (ranksFile) fs.writeFileSync(ranksFile, JSON.stringify(results.map(r => r.rank)));
