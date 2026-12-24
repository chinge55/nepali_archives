// Pure detector. The caller supplies the same versioned scanner and catalogue as the writer.
// No titles, work IDs, source annotations or previously selected metre enter the ranking.
const matras = pattern => {
  let n = pattern.length;
  for (let i = 0; i < pattern.length; i++) if (pattern[i] === 'G') n++;
  return n;
};
const range = rows => [rows[0].start, rows.at(-1).end];

function reading(text, start, scan, overrides) {
  const local = {};
  for (const key in overrides) {
    const colon = key.indexOf(':'), i = Number(key.slice(0, colon)) - start;
    if (i >= 0 && i < text.length) local[i + key.slice(colon)] = overrides[key];
  }
  const { words, syllables, pattern, issues } = scan(text.replace(/\.(?=\s*$)/u, ' '), local);
  const breaks = new Set(), drops = [];
  let i = 0;
  for (const word of words) {
    i += word.syllables.length;
    breaks.add(i);
    if (word.canDrop && !word.dropped) drops.push({ word: word.text, boundary: i, offset: start + word.start });
  }
  const last = syllables.at(-1);
  return { start, end: start + text.length, pattern, breaks, drops, words, syllables,
    // What the neighbouring line needs to know when two lines are read as one.
    cluster: syllables[0]?.onset >= 2 && !text.slice(0, syllables[0].start).trim(),
    open: !!last && !text.slice(last.end).trim(),
    uncertain: !!issues.length || syllables.length > 40 };
}

// Read consecutive lines as one without scanning them again.
function join(rows) {
  const breaks = new Set(), drops = [];
  let pattern = '';
  rows.forEach((row, k) => {
    const n = pattern.length;
    for (const b of row.breaks) breaks.add(n + b);
    for (const d of row.drops) drops.push({ ...d, boundary: n + d.boundary });
    pattern += row.open && rows[k + 1]?.cluster ? row.pattern.slice(0, -1) + 'G' : row.pattern;
  });
  return { start: rows[0].start, end: rows.at(-1).end, pattern, breaks, drops, uncertain: false };
}

// Only a single substitution, insertion or deletion can earn partial credit.
// This bounded edit distance has linear cost and never counts as an exact reading.
function fit(row, target, flexible) {
  const actual = row.pattern, delta = actual.length - target.length;
  if (delta > 1 || delta < -1) return null;
  const matches = p => p === target || (flexible && p.length === target.length &&
    p.endsWith('L') && target.endsWith('G') && p.slice(0, -1) === target.slice(0, -1));
  if (matches(actual)) return { weight: 1, final: actual !== target };
  if (delta === 1 && row.drops && actual.length <= 24) {
    // One optional silent अ at a time. Never change the original syllables or the draft.
    const variant = row.drops.find(({boundary:i}) => matches(actual.slice(0, i - 2) + 'G' + actual.slice(i)));
    if (variant) return { weight: 0.7, variant };
  }
  const expected = flexible && actual.endsWith('L') && target.endsWith('G')
    ? target.slice(0, -1) + 'L' : target;
  let i = 0;
  while (i < Math.min(actual.length, expected.length) && actual[i] === expected[i]) i++;
  if (actual.slice(i + Number(delta >= 0)) === expected.slice(i + Number(delta <= 0))) {
    return { weight: delta ? 0.25 : 0.4, edit: i + 1, delta };
  }
  return null;
}

function patternHit(row, patterns, flexible) {
  let best;
  for (const target of patterns) {
    const hit = fit(row, target, flexible);
    if (hit && (!best || hit.weight > best.weight)) best = { ...hit, target };
  }
  return best;
}

function countHit(row, target, flexible, tail = '') {
  const p = row.pattern, count = matras(p);
  const final = flexible && count === target - 1 && p.endsWith('L');
  if (count + Number(final) !== target) return null;
  if (tail && !(final ? p.slice(0, -1) + 'G' : p).endsWith(tail)) return null;
  return { weight: 1, final };
}

// Sung metres. A song is not written to an exact count: a final or inner अ
// falls silent, इ and उ glide into the vowel before them, and one पाउ may
// stand on one, two or three printed lines. So each word has a range of
// lengths, and the question is how much of the poem can be sung this way.
//   parts: the length on either side of the main pause; beat: where the first
//   part itself divides; end: the closing weights. chance and spread: the share
//   of lines that fewer than 3 in 1000 excerpts of prose and free verse reach by
//   accident, and how much more a short text needs (measured, see identification.md).
const SUNG = {
  sawai: {parts:[8,6], beat:4, division:'8+6', chance:0.42, spread:1.90},
  jhyaure: {parts:[10,6], beat:5, division:'5+5+6', chance:0.35, spread:1.00},
  padakulak: {parts:[16], beat:8, matras:true, twin:true, division:'8+8', chance:0.43, spread:0.80},
  sar: {parts:[16,12], beat:8, matras:true, end:'GG', division:'16+12', chance:0.25, spread:1.00},
  sarasi: {parts:[16,11], beat:8, matras:true, end:'GL', division:'16+11', chance:0.25, spread:1.00},
  vir: {parts:[16,15], beat:8, matras:true, end:'GL', division:'16+15', chance:0.25, spread:1.00},
};

// Running totals before each word: syllables spoken at least (a) and as written
// (b), matras at least (c) and as written (d). Every later question is a subtraction.
function lengths(row) {
  if (row.lengths) return row.lengths;
  const a = [0], b = [0], c = [0], d = [0];
  let k = 0, w = 0;
  for (const word of row.words) {
    const own = word.syllables, n = own.length;
    if (!n) continue;
    const silent = i => own[i].implicit && own[i].onset === 1;
    let few = n, count = 0;
    for (let i = 0; i < n; i++) count += row.pattern[k + i] === 'G' ? 2 : 1;
    let least = count;
    const dropped = n > 1 && word.canDrop && !word.dropped && silent(n - 1);
    if (dropped) { few--; if (row.pattern[k + n - 2] === 'G') least--; }
    for (let i = n - (dropped ? 3 : 2); i > 0; i--) {
      if (silent(i) && own[i].weight === 'L' && own[i + 1].onset === 1) { few--; i--; }
    }
    for (let i = 1; i < n; i++) if (!own[i].onset && 'इउ'.includes(row.syllables[k + i].text[0]) && few > 1) few--;
    // Heavy only because of the next word's conjunct.
    if (own[n - 1].weight === 'L' && row.pattern[k + n - 1] === 'G') least--;
    a.push(a[w] + few); b.push(b[w] + n); c.push(c[w] + least); d.push(d[w] + count);
    k += n; w++;
  }
  return row.lengths = {a, b, c, d};
}

const away = (low, high, target) => target < low ? low - target : target > high ? target - high : 0;

// Do syllables end on every fourth matra up to the beat and beyond it?
function inFours(pattern, i, end) {
  let count = 0;
  for (; i < end; i++) {
    count += pattern[i] === 'G' ? 2 : 1;
    if (count > 4) return false;
    if (count === 4) count = 0;
  }
  return true;
}

// How far the words from..to are from a part of the given length. A beat that
// falls inside a word costs half a step, unless the line runs in even fours.
function part(row, low, high, from, to, target, beat, matras) {
  const cost = away(low[to] - low[from], high[to] - high[from], target);
  if (!beat || cost > 1) return cost;
  for (let i = from + 1; i < to; i++) {
    if (!away(low[i] - low[from], high[i] - high[from], beat) &&
        !away(low[to] - low[i], high[to] - high[i], target - beat)) return cost;
  }
  return matras && inFours(row.pattern, row.lengths.b[from], row.lengths.b[to]) ? cost : cost + 0.5;
}

// The cost of one पाउ on lines i..i+k-1: whole on one line, its two parts on
// two, or the first part halved over three. "written" allows no silent letter.
function sungCost(rows, i, k, form, flexible, written) {
  const {parts:[first, second], beat, matras, end, twin} = form;
  const last = rows[i + k - 1], light = last.pattern.endsWith('L');
  const held = light && flexible && matras && end !== 'GL' ? 1 : 0;
  // A 16+12 line that needs its last light syllable held may be 16+11 as printed.
  let cost = !end || last.pattern.endsWith(end) ? 0 : held && last.pattern.endsWith('GL') ? 0.5 : 1;
  const targets = k === 1 ? [first] : k === 2 ? [second ? first : beat, second || first - beat]
    : second ? [beat, first - beat, second] : null;
  if (!targets) return Infinity;
  for (let line = 0; line < k && cost <= 1; line++) {
    const row = rows[i + line], l = lengths(row), high = matras ? l.d : l.b, n = high.length - 1;
    const low = written ? high : matras ? l.c : l.a;
    // A light last syllable may be held for one more matra.
    const to = goal => line === k - 1 && held && high[n] - high[0] < goal ? held : 0;
    if (k > 1) {
      const target = targets[line] - to(targets[line]);
      cost += part(row, low, high, 0, n, target, targets[line] === first ? beat : 0, matras);
    } else if (!second) {
      let best = part(row, low, high, 0, n, first - to(first), beat, matras);
      if (best > 1 && twin) for (let c = 1; c < n; c++) {
        const rest = part(row, low, high, c, n, first, beat, matras);
        if (rest <= 1) best = Math.min(best, rest + part(row, low, high, 0, c, first, beat, matras));
      }
      cost += best;
    } else {
      let best = Infinity;
      for (let c = 1; c < n && best; c++) {
        const rest = away(low[n] - low[c], high[n] - high[c] + held, second);
        if (rest <= 1 && rest < best) best = Math.min(best, rest + part(row, low, high, 0, c, first, beat, matras));
      }
      cost += best;
    }
  }
  return cost;
}

// Choose the reading of a stanza that explains most of its lines. A refrain
// or a stray line in between is left out instead of shifting the rest.
function sung(rule, rows) {
  const form = SUNG[rule.m.id], n = rows.length, best = [0], from = [], hits = [], fits = new Set();
  for (let i = 1; i <= n; i++) {
    best[i] = best[i - 1];
    for (let k = 1; k <= Math.min(3, i); k++) {
      const top = i - k;
      if (rows[top].uncertain || k > 1 && rows[top + 1].apart) break;
      const cost = sungCost(rows, top, k, form, rule.flexible);
      const weight = cost === 0 ? 1 : cost === 0.5 ? 0.8 : cost === 1 ? 0.5 : 0;
      if (weight && best[top] + weight * k > best[i]) {
        best[i] = best[top] + weight * k;
        from[i] = {k, weight, cost};
      }
    }
  }
  for (let i = n; i > 0;) {
    const step = from[i];
    if (!step) { i--; continue; }
    const {k, cost} = step, used = rows.slice(i - k, i);
    const spoken = cost < 1 && sungCost(rows, i - k, k, form, rule.flexible, true) !== cost;
    for (const row of used) fits.add(row);
    hits.push({weight: spoken ? step.weight - 0.1 : step.weight, spoken, whole: cost < 1 && !spoken,
      final: form.end === 'GG' && !used[k - 1].pattern.endsWith('GG'), units:k, pair:k > 1, wrapped:k > 1,
      division:form.division, start:used[0].start, end:used[k - 1].end, pattern:used.map(r => r.pattern).join('/'), rows:used});
    i -= k;
  }
  // A refrain that does not fit counts once, however often it returns.
  let total = 0;
  for (const row of rows) if (!row.again || fits.has(row)) total++;
  return {rule, stride:1, hits:hits.reverse(), total};
}

// Name the one silent अ that alone makes a line fit, to show it to the writer.
function spokenWord({rows}, {m, flexible}) {
  for (const row of rows) for (const drop of row.drops) {
    // After a conjunct the final अ is spoken: सूर्य, मित्र.
    if (row.syllables[drop.boundary - 1].onset > 1) continue;
    const l = lengths(row), less = (list, by) => list.map((n, i) => l.b[i] >= drop.boundary ? n - by : n);
    const b = less(l.b, 1), d = less(l.d, row.pattern[drop.boundary - 2] === 'G' ? 1 : 0);
    const tried = rows.map(r => r === row ? {...r, lengths:{a:b, b, c:d, d}} : r);
    if (sungCost(tried, 0, tried.length, SUNG[m.id], flexible, true) < 1) return drop;
  }
}

function resolved(pattern, hit) {
  return hit.final ? pattern.slice(0,-1) + 'G' : pattern;
}

// Test four-matra groups as well as totals in the आर्या family. The
// shortened second half replaces group six by one laghu. No guru may
// straddle a group boundary. This does not certify all classical variants.
function aryaHalf(row, short, flexible, next) {
  const end = short ? 15 : 18;
  const total = matras(row.pattern) + (next ? matras(next.pattern) : 0);
  if (total > 12 + end || total < 12 + end - (flexible ? 2 : 0)) return null;
  const splits = next ? [row.pattern.length] : row.breaks;
  for (const cut of splits) {
    const a = row.pattern.slice(0,cut), b = next ? next.pattern : row.pattern.slice(cut);
    const left = countHit({pattern:a},12,flexible), right = countHit({pattern:b},end,flexible);
    if (!left || !right) continue;
    const pattern = resolved(a,left) + resolved(b,right);
    let pos = 0;
    const valid = [4,4,4,4,4,short ? 1 : 4,4,2].every((size, i) => {
      const start = pos;
      while (size > 0 && pos < pattern.length) size -= pattern[pos++] === 'G' ? 2 : 1;
      const group = pattern.slice(start,pos);
      if (size !== 0 || (i % 2 === 0 && group === 'LGL')) return false;
      if (i === 5 && !short) return group === 'LGL' || group === 'LLLL';
      return i !== 7 || group === 'G';
    });
    if (valid) return {final:left.final || right.final};
  }
  return null;
}

function arya(rows, i, flexible, short) {
  const [a,b,c,d] = rows.slice(i,i+4);
  if (!b || a.uncertain || b.uncertain) return null;
  const division = short ? '12+18 / 12+15' : '12+18 / 12+18';
  const odd = aryaHalf(a,false,flexible);
  if (odd) {
    const even = aryaHalf(b,short,flexible);
    if (even) return {weight:1, units:2, final:odd.final || even.final, division};
  }
  if (!short || !d || c.uncertain || d.uncertain) return null;
  const first = aryaHalf(a,false,flexible,b);
  const second = first && aryaHalf(c,true,flexible,d);
  return second ? {weight:1, units:4, final:first.final || second.final, division} : null;
}

// Return evidence in units of the tested layout. For forms with alternating
// padas, require the two halves together, in order, inside the same stanza.
function evaluate(m, rows, i, flexible, patterns) {
  const a = rows[i], b = rows[i + 1], p = a.pattern;
  if (a.uncertain) return null;
  if (patterns.length && !m.sequence) return patternHit(a, patterns[0], flexible);
  if (m.id === 'arya') return arya(rows,i,flexible,true);
  if (m.id === 'giti') {
    if (matras(p) >= 28) return arya(rows,i,flexible,false);
    if (!b || b.uncertain) return null;
    const half = aryaHalf(a,false,flexible,b);
    return half && {weight:1, pair:true, final:half.final, division:'12+18'};
  }
  if (m.id === 'anushtup' && p.length === 16) {
    return p.slice(4, 7) === 'LGG' && p.slice(12, 15) === 'LGL' ? {weight: 1} : null;
  }
  // Some editions print two padas together on one line.
  if (m.sequence && p.length === m.sequence[0].length + m.sequence[1].length) {
    const cut = m.sequence[0].length;
    if (a.breaks.has(cut)) {
      const first = fit({pattern:p.slice(0,cut)}, m.sequence[0], flexible);
      const second = fit({pattern:p.slice(cut)}, m.sequence[1], flexible);
      if (first && second) return {weight: Math.min(first.weight, second.weight),
        final:first.final || second.final};
    }
  }
  if (!b || b.uncertain) return null;
  if (m.id === 'anushtup') {
    return p.length === 8 && b.pattern.length === 8 &&
      p.slice(4, 7) === 'LGG' && b.pattern.slice(4, 7) === 'LGL' ? {weight: 1, pair: true} : null;
  }
  let left, right;
  if (m.sequence) {
    left = patternHit(a, patterns[0], flexible);
    right = patternHit(b, patterns[1], flexible);
  } else if (m.targets?.length === 2) {
    const tail = m.id === 'aupachchhandasika' ? 'GLGLGG' : '';
    left = countHit(a, m.targets[0], flexible, tail);
    right = countHit(b, m.targets[1], flexible, tail);
  }
  if (!left || !right) return null;
  return { weight: (left.weight + right.weight) / 2, pair: true, final: left.final || right.final,
    variant: left.variant || right.variant };
}

function evidence(rule, rows, stride) {
  const { m, flexible, patterns } = rule;
  const hits = [];
  for (let i = 0; i < rows.length; i++) {
    const hit = evaluate(m, rows, i, flexible, patterns);
    if (!hit) continue;
    const units = hit.units || (hit.pair ? 2 : 1);
    const parts = rows.slice(i,i+units);
    hits.push({...hit, units, pair:units > 1, start:parts[0].start, end:parts.at(-1).end,
      pattern:parts.map(r => r.pattern).join('/')});
    i += units - 1;
  }
  return { rule, stride, hits, total: rows.length };
}

function rank(groups, localVotes = new Map()) {
  const best = new Map();
  for (const {rule, stride, hits, total} of groups) {
    if (!hits.length) continue;
    const { m } = rule;
    const sum = f => hits.reduce((n, h) => n + h.units * f(h), 0);
    const exact = sum(h => Number(h.whole ?? h.weight === 1));
    const readings = sum(h => Number(!!(h.variant || h.spoken)));
    const close = sum(h => Number(h.weight < 1 && !h.variant && !h.spoken && !h.whole));
    const support = sum(h => h.weight);
    const ratio = support / total;
    const structural = m.mode !== 'pattern';
    const form = SUNG[m.id];
    if (form) {
      // More of the poem must fit than prose does by accident, and a short text
      // almost entirely. Lines that fit as written are stronger evidence.
      const least = Math.min(0.92, form.chance + form.spread / Math.sqrt(total) / 2);
      const plain = hits.length > 1 && exact > 1 && (!form.twin || total > 2 || hits.every(h => h.rows.every(r => inFours(r.pattern, 0, r.pattern.length)))) &&
        exact >= total * (total < 4 ? 1 : 0.6);
      if (!plain && (hits.length < 2 || exact + readings < 3 || ratio < least)) continue;
      // Speech alone can bend many songs towards 5+5+6. Some lines must have it as written.
      if (m.id === 'jhyaure' && exact < total * 0.15) continue;
    }
    if (m.id === 'arya' && total > 4 && hits.length < 2) continue;
    if (m.id === 'giti' && total <= 4 && exact < total) continue;
    // Two independently scanned आर्या stanzas can be a minority in a
    // mixed work. Keep them available alongside the other local metre.
    const recurringArya = m.id === 'arya' && localVotes.get(m.id) >= 2;
    const minimum = recurringArya ? 0 : 0.30;
    if (structural && (ratio < minimum || (exact + readings < 2 && m.id !== 'anushtup'))) continue;
    if (!structural && !localVotes.has(m.id) && (ratio < 0.12 || (!exact && readings < 2 &&
        (close < 3 || close / total < 0.6)))) continue;
    if (stride > 1 && !exact) continue;
    const components = m.id === 'upajati_12'
      ? hits.filter(h => h.weight === 1 && h.target === m.patterns[1]).length : 0;
    // Vamshastha is a subset of twelve-syllable Upajati. Require evidence
    // for the second component before preferring the broader family.
    const familyPenalty = m.id === 'upajati_12' && components < (exact > 10 ? 2 : 1) ? 0.8 : 1;
    // In a mixed work favour direct evidence over near matches to other sections.
    const strength = localVotes.size ? (0.8 * exact + 0.2 * support) / total : ratio;
    // On a short paste a plausible count alone must not displace a fixed
    // pattern. Require a full stanza of support for full count credit.
    const countOnly = m.id === 'giti';
    const specificity = countOnly ? 0.72 * Math.min(1, exact / 4)
      : form ? 0.62 : structural ? 0.72 : 1;
    const score = strength * familyPenalty * specificity / stride ** 0.25;
    if (score <= (best.get(m.id)?.score || 0)) continue;
    best.set(m.id, { metre: m.id, structural, sung: !!form, countOnly, stride, score, exact, readings, close, total,
      examples: hits.sort((a,b) => b.weight - a.weight).slice(0, 2),
      deviation: hits.find(h => h.edit),
      wrapped: hits.filter(h => h.wrapped).length, rule, hits,
      reading: hits.find(h => h.variant)?.variant });
  }
  // Lines that follow a fixed pattern syllable by syllable also have a regular
  // count. The pattern is the better explanation when it recurs.
  const fixed = [...best.values()].some(c => !c.structural && c.exact >= 2 && c.exact / c.total >= 0.25);
  if (fixed) for (const c of best.values()) if (SUNG[c.metre]) c.score *= 0.5;
  const ranked = [...best.values()].sort((a,b) => b.score - a.score || b.exact - a.exact ||
    a.metre.localeCompare(b.metre)).slice(0, 3);
  for (const c of ranked) {
    const clear = (!c.countOnly || c.exact >= 4) && c === ranked[0] && c.score - (ranked[1]?.score || 0) >= 0.12;
    const spoken = c.hits.find(h => h.spoken);
    if (spoken) c.reading ||= spokenWord(spoken, c.rule);
    c.examples = c.examples.map(({rows, spoken, whole, ...hit}) => hit);
    delete c.hits; delete c.rule;
    c.confidence = !c.structural && c.exact >= 3 && c.score >= 0.65 && clear ? 'high'
      : c.exact + (c.structural ? c.readings : 0) >= (SUNG[c.metre] ? 4 : 2) && c.score >= 0.30 && clear ? 'medium' : 'low';
  }
  return ranked;
}

// In unspaced runs of full-length lines, test consecutive quatrains too.
// Do not split short fragments that may form a single longer pada.
function* stanzaGroups(blocks) {
  for (const rows of blocks) {
    if (rows.length >= 8 && rows.length % 4 === 0 && rows.every(r => r.pattern.length >= 8)) {
      for (let i = 0; i < rows.length; i += 4) yield rows.slice(i, i + 4);
    } else yield rows;
  }
}

export function createIdentifier({scan, splitPadas, metrePatterns}, metres) {
  const catalogue = metres.filter(m => m.kind !== 'free-verse').map(m => ({
    m, patterns: m.mode === 'pattern' ? [metrePatterns(m), metrePatterns(m, 1)] : [],
  }));
  return function identify(text, {overrides = {}, finalFlexible = true} = {}) {
    const rules = catalogue.map(rule => ({...rule, flexible: finalFlexible && rule.m.allowFinalFlexible}));
    const blocks = new Map(), seen = new Set();
    let skipped = 0, uncertain = 0, previous = 0;
    for (const part of splitPadas(text)) {
      if (/^\s*(?:(?:वि|बि)\.?\s*सं\.?|[०-९0-9()\s.]+$)/u.test(part.text)) { skipped++; continue; }
      const row = reading(part.text, part.start, scan, overrides);
      if (row.pattern.length < 4 && !row.uncertain) { skipped++; continue; }
      if (row.uncertain) uncertain++;
      const line = part.text.trim();
      row.again = seen.has(line);
      seen.add(line);
      row.apart = /[।॥|/]/u.test(text.slice(previous, row.start));
      previous = row.end;
      if (!blocks.has(part.stanza)) blocks.set(part.stanza, []);
      blocks.get(part.stanza).push(row);
    }
    const stanzas = [], aggregate = new Map(), unread = [0, 0, 0, 0];
    for (const rows of stanzaGroups(blocks.values())) {
      const groups = [];
      for (const stride of [1, 2, 3]) {
        // Count unjoinable blocks in the denominator too. A single join in a long
        // work must not be reported as 100% support for that layout.
        const layout = [];
        for (let i = 0; i < rows.length; i += stride) {
          if (stride === 1) { layout.push(rows[i]); continue; }
          const chunk = rows.slice(i, i + stride);
          const [start,end] = range(chunk);
          if (chunk.length !== stride || chunk.some(r => r.uncertain) || /[।॥|/]/u.test(text.slice(start,end))
              || chunk.reduce((n,r) => n + r.pattern.length, 0) > 22) {
            layout.push({uncertain:true, start, end});
          } else layout.push(join(chunk));
        }
        // Lines too long to be parts of one पाउ: only the total is needed.
        if (stride > 1 && layout.every(row => row.uncertain)) { unread[stride] += layout.length; continue; }
        for (const rule of rules) {
          const song = SUNG[rule.m.id];
          if (song && stride > 1) continue;
          const group = song ? sung(rule, rows) : evidence(rule, layout, stride);
          if (group.hits.length) groups.push(group);
          const key = rule.m.id + ':' + stride;
          if (!aggregate.has(key)) aggregate.set(key, {...group, hits:[], total:0});
          const all = aggregate.get(key);
          all.total += group.total;
          for (const hit of group.hits) all.hits.push(hit);
        }
      }
      const candidates = rank(groups);
      stanzas.push({index: stanzas.length, range: range(rows), candidates});
    }
    for (const group of aggregate.values()) if (!SUNG[group.rule.m.id]) group.total += unread[group.stride];
    const votes = new Map(), families = new Map();
    for (const stanza of stanzas) {
      const top = stanza.candidates[0];
      if (!top || top.confidence === 'low') continue;
      // A matching count alone cannot establish a change of metre. Nor can
      // switching between a family and one of its component patterns.
      if (top.structural && !['anushtup','arya'].includes(top.metre)) continue;
      if (top.exact < 2 || top.exact / top.total < 0.4) continue;
      // A competing pattern that still directly matches this stanza can
      // explain small variations in a recurring metre.
      if (top.exact / top.total <= 0.5 &&
          stanza.candidates.slice(1).some(c => c.exact && !c.structural && c.score > top.score / 2)) continue;
      const family = top.metre === 'vamshastha' ? 'upajati_12' : top.metre;
      families.set(family, (families.get(family) || 0) + 1);
      votes.set(top.metre, (votes.get(top.metre) || 0) + 1);
    }
    // A lone quotation in a long poem is still listed, without relabelling the work.
    const recurring = [...families].filter(([id,n]) => n >= (id === 'arya' || stanzas.length > 100 ? 2 : 1));
    const mixed = recurring.length > 1;
    const candidates = rank(aggregate.values(), mixed ? votes : undefined);
    return { candidates, stanzas, mixed, skipped, uncertain };
  };
}
