// Offline paired regression comparison, never an input to the editor or the archive build.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import * as scanner from '../../assets/chhanda/engine.js';
import {createMetres} from '../../assets/chhanda/metres.js';
import {createIdentifier} from '../../assets/chhanda/identify.js';
import {matchesCataloguePattern, assessmentIsCurrent} from './review-state.mjs';

// Read the catalogue from this build even when comparing on a pinned checkout.
const arg = process.argv.indexOf('--corpus');
if (arg !== -1 && !process.argv[arg + 1]) throw new Error('Expected --corpus ROOT');
const root = arg === -1 ? fileURLToPath(new URL('../../', import.meta.url)) : path.resolve(process.argv[arg + 1]);
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const catalogue = JSON.parse(fs.readFileSync(new URL('../../assets/chhanda/catalogue.json', import.meta.url), 'utf8')).metres;
const definitions = catalogue.filter(m => m.pattern || m.patterns?.length);
const identify = createIdentifier(scanner, createMetres(catalogue));
const digests = new Map(), manifest = crypto.createHash('sha256');
const digest = text => crypto.createHash('sha256').update(text).digest('hex');

// Frozen a3897fe ranking. Only the original patterns, no reconstructed lines or history.
function baseline(text) {
  const rows = scanner.splitPadas(text).filter(p => !/^\s*(?:वि|बि)\.?\s*सं\.?/u.test(p.text))
    .map(p => scanner.scan(p.text)).filter(p => p.syllables.length >= 8 && p.syllables.length <= 40);
  return definitions.map(m => ({
    metre: m.id, hits: rows.filter(p => !p.issues.length && (m.patterns || [m.pattern])
      .some(pattern => matchesCataloguePattern(p.pattern, pattern, m))).length,
  })).filter(c => c.hits).sort((a,b) => b.hits - a.hits || a.metre.localeCompare(b.metre))
    .slice(0,3).map(c => c.metre);
}

const singles = [], passages = [], free = [], mixed = [], short = [], couplets = [];
let uncertain = 0;
function score(work, text, label) {
  const before = baseline(text), result = identify(text);
  const after = result.candidates.map(c => c.metre);
  return {work, label, before, after, confidence: result.candidates[0]?.confidence, mixed: result.mixed,
    local: [...new Set(result.stanzas.map(s => s.candidates[0]?.metre).filter(Boolean))]};
}
const dirs = dir => fs.readdirSync(path.join(root,dir), {withFileTypes:true})
  .filter(d => d.isDirectory()).map(d => dir + '/' + d.name).sort();
for (const author of dirs('archives/authors')) {
  for (const work of dirs(author)) {
    if (!fs.existsSync(path.join(root, work, 'metadata.json'))) continue;
    const metadata = JSON.parse(read(work + '/metadata.json')), p = metadata.prosody;
    if (!p) continue;
    const text = read(work + '/text.txt');
    assert(assessmentIsCurrent(path.join(root,work), metadata, digest(text), digests), 'Stale: ' + work);
    manifest.update(JSON.stringify([work, p.text_sha256, p.status, p.kind, p.metres, p.passages]) + '\n');
    if (p.status !== 'reviewed') { uncertain++; continue; }
    if (p.kind === 'mixed') {
      mixed.push(score(work, text, p.metres));
      const lines = text.split('\n').map(l => l.trim());
      for (const x of p.passages) {
        const first = lines.indexOf(x.start.trim()), last = lines.indexOf(x.end.trim());
        assert(first >= 0 && last >= first && first === lines.lastIndexOf(x.start.trim()) &&
          last === lines.lastIndexOf(x.end.trim()), 'Ambiguous locator in ' + work);
        passages.push(score(work + '#' + x.id, lines.slice(first,last+1).join('\n'), x.metre));
      }
    } else {
      const label = p.kind === 'single' ? p.metres[0] : null;
      (label ? singles : free).push(score(work, text, label));
      // Stress test typical small pastes. Retain printed line breaks and punctuation.
      const excerpt = text.split('\n').filter(l => /[अ-ह]/u.test(l)).slice(0,4).join('\n');
      short.push(score(work, excerpt, label));
      couplets.push(score(work, excerpt.split('\n').slice(0,2).join('\n'), label));
    }
  }
}

function compare(rows) {
  const correct = (r, key) => r[key][0] === r.label;
  const hits = key => rows.filter(r => correct(r,key)).length;
  const top3 = key => rows.filter(r => r[key].includes(r.label)).length;
  const wins = rows.filter(r => correct(r,'after') && !correct(r,'before')).length;
  return {n:rows.length, top1:[hits('before'),hits('after')], top3:[top3('before'),top3('after')],
    wins, losses: hits('before') + wins - hits('after'),
    abstained: ['before','after'].map(k => rows.filter(r => !r[k].length).length)};
}
const supported = rows => rows.filter(r => definitions.some(m => m.id === r.label));
const suggestions = rows => ['before','after'].map(k => rows.filter(r => r[k].length).length);
const bands = rows => Object.fromEntries(['high','medium','low'].map(level => {
  const predicted = rows.filter(r => r.confidence === level);
  return [level,{matched:predicted.filter(r => r.label === r.after[0]).length, offered:predicted.length}];
}));
// Empirical check on short pastes. Estimate a band’s reliability using only
// other authors, with one success and one failure as prior observations.
// This calibration never changes the ranking or sends corpus data to the site.
function reliability(rows) {
  const offered = rows.filter(r => r.after.length);
  const author = r => r.work.split('/')[2];
  const hit = r => Number(r.label === r.after[0]);
  const summary = {};
  for (const level of ['high','medium','low']) {
    const group = offered.filter(r => r.confidence === level);
    if (!group.length) continue;
    let predicted = 0, squaredError = 0;
    for (const row of group) {
      const eligible = group.filter(other => author(other) !== author(row));
      const p = (1 + eligible.filter(hit).length) / (2 + eligible.length);
      predicted += p;
      squaredError += (p-hit(row)) ** 2;
    }
    summary[level] = {n:group.length, matched:group.filter(hit).length,
      expected:+(predicted/group.length).toFixed(4), brier:+(squaredError/group.length).toFixed(4)};
  }
  return summary;
}

const report = {
  sha256: manifest.digest('hex'), uncertain,
  single: compare(singles), originalCoverage: compare(supported(singles)),
  passage: compare(passages), originalPassageCoverage: compare(supported(passages)),
  freeVerse: {n:free.length, suggestions:suggestions(free)},
  mixed: {n:mixed.length, flagged:mixed.filter(r => r.mixed).length,
    falseFlags:[...singles,...free].filter(r => r.mixed).length,
    // Only evaluate recall: reviewed passages do not enumerate every metre in long works.
    labelledMetres:mixed.reduce((n,r) => n+r.label.length,0),
    recovered:Object.fromEntries(['before','after','local'].map(key => [key,
      mixed.reduce((n,r) => n+r.label.filter(id => r[key].includes(id)).length,0)]))},
  firstFourLines: {single:compare(short.filter(r => r.label)),
    freeVerseSuggestions:suggestions(short.filter(r => !r.label)), bands:bands(short)},
  firstTwoLines: {single:compare(couplets.filter(r => r.label)),
    freeVerseSuggestions:suggestions(couplets.filter(r => !r.label)), bands:bands(couplets)},
  shortCalibration: reliability([...short,...couplets]),
  fullBands:bands([...singles,...free]), passageBands:bands(passages),
  errors:[...singles,...free,...passages].filter(r => (r.after[0] || null) !== r.label),
};
if (process.argv.includes('--details')) report.rows = {singles, free, mixed, passages, short, couplets};
console.log(JSON.stringify(report, null, 2));
