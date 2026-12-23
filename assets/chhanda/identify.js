// Pure detector. The caller supplies the same versioned scanner and catalogue as the writer.
// No titles, work IDs, source annotations or previously selected metre enter the ranking.
const matras = pattern => pattern.length + (pattern.match(/G/g) || []).length;
const range = rows => [rows[0].start, rows.at(-1).end];

function reading(text, start, scan, overrides) {
  const local = {};
  // Joining visual lines replaces each newline with one space, preserving all offsets.
  for (const key of Object.keys(overrides)) {
    const colon = key.indexOf(':'), i = Number(key.slice(0, colon)) - start;
    if (i >= 0 && i < text.length) local[i + key.slice(colon)] = overrides[key];
  }
  const result = scan(text.replace(/\.(?=\s*$)/u, ' '), local);
  const { syllables, pattern } = result;
  const breaks = new Set(), variants = [];
  let i = 0;
  for (const word of result.words) {
    i += word.syllables.length;
    breaks.add(i);
    // One optional reading at a time. Never change the original syllables or the draft.
    if (word.canDrop && !word.dropped && pattern.length <= 24) {
      variants.push({ pattern: pattern.slice(0, i - 2) + 'G' + pattern.slice(i),
        word: word.text, boundary:i, offset: start + word.start });
    }
  }
  return { start, end: start + text.length, pattern, breaks, variants,
    uncertain: !!result.issues.length || syllables.length > 40 };
}

// Only a single substitution, insertion or deletion can earn partial credit.
// This bounded edit distance has linear cost and never counts as an exact reading.
function fit(row, target, flexible) {
  const actual = row.pattern, delta = actual.length - target.length;
  const matches = p => p === target || (flexible && p.length === target.length &&
    p.endsWith('L') && target.endsWith('G') && p.slice(0, -1) === target.slice(0, -1));
  if (Math.abs(delta) > 1) return null;
  if (matches(actual)) return { weight: 1, final: actual !== target };
  if (delta === 1 && row.variants) {
    const variant = row.variants.find(v => matches(v.pattern));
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

// Folk phrasing counts spoken syllables. Only propose an optional final अ
// if the resulting word boundaries actually support every required pause.
function folk(row, sawai) {
  const cuts = sawai ? [4, 8, 14] : [5, 10, 16];
  const n = row.pattern.length;
  // Map each spoken cut back to the source boundary before suppression.
  const matches = (dropped = Infinity) => cuts.every(i => row.breaks.has(i < dropped - 1 ? i : i + 1));
  if (n === cuts[2] && matches()) {
    if (!sawai) return {weight:1, division:'5+5+6'};
    const division = row.breaks.has(12) ? '4+4+4+2' : row.breaks.has(11) ? '4+4+3+3' : '4+4+6';
    return {weight:1, division};
  }
  if (n === cuts[2] + 1) {
    const variant = row.variants.find(v => matches(v.boundary));
    if (variant) return {weight:0.7, variant};
  }
  if (!sawai && ((n === 16 && (row.breaks.has(5) || row.breaks.has(10))) ||
      (n === 17 && row.breaks.has(5) && row.breaks.has(10)))) return {weight:0.4};
  return null;
}

// A caesura is a real word boundary. Compute the left sum from the final
// scanned pattern, since a following cluster can change a word's last weight.
function divided(row, left, right, flexible, tail = '') {
  const count = matras(row.pattern);
  if (count !== left + right && !(flexible && count === left + right - 1)) return null;
  for (const cut of row.breaks) {
    const a = countHit({pattern:row.pattern.slice(0,cut)}, left, false);
    if (!a) continue;
    const b = countHit({pattern:row.pattern.slice(cut)}, right, flexible, tail);
    if (b) return {weight:1, final:b.final, division:left + '+' + right};
  }
  return null;
}

function resolved(pattern, hit) {
  return hit.final ? pattern.slice(0,-1) + 'G' : pattern;
}

// A पादाकुलक pada consists of four complete four-matra groups. A guru
// crossing a boundary can give the same total but a different rhythm.
function fourGroups(pattern, flexible) {
  const hit = countHit({pattern},16,flexible);
  if (!hit) return null;
  let count = 0;
  for (const w of resolved(pattern,hit)) {
    count += w === 'G' ? 2 : 1;
    if (count > 4) return null;
    if (count === 4) count = 0;
  }
  return hit;
}

function padakulak(row, flexible) {
  const single = fourGroups(row.pattern,flexible);
  if (single) return single;
  const total = countHit(row,16,flexible);
  if (total) return {...total, weight:0.4};
  if (matras(row.pattern) !== 32) return null;
  for (const cut of row.breaks) {
    if (fourGroups(row.pattern.slice(0,cut),false) && fourGroups(row.pattern.slice(cut),false)) {
      return {weight:1, division:'16+16'};
    }
  }
  return null;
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
  if (m.id === 'jhyaure' || m.id === 'sawai') {
    const direct = folk(a, m.id === 'sawai');
    if (!direct && a.wrap) {
      const joined = folk(a.wrap, m.id === 'sawai');
      if (joined && joined.weight >= 0.7) return {...joined, units:2, wrapped:true};
    }
    return direct;
  }
  if (m.id === 'arya') return arya(rows,i,flexible,true);
  if (m.id === 'vir') return divided(a,16,15,false,'GL');
  if (m.id === 'sar') return divided(a,16,12,flexible,'GG');
  if (m.id === 'sarasi') return divided(a,16,11,false,'GL');
  if (m.id === 'padakulak') return padakulak(a,flexible);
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
    const exact = sum(h => Number(h.weight === 1));
    const readings = sum(h => Number(!!h.variant));
    const close = sum(h => Number(h.weight < 1 && !h.variant));
    const support = sum(h => h.weight);
    const ratio = support / total;
    const structural = m.mode !== 'pattern';
    // Loose count coincidences, isolated edits and scattered fragments are
    // especially common in prose. Require repetition before offering them.
    // Plain matra totals are weaker evidence than an ordered ending.
    if (m.id === 'padakulak') {
      // A lone correct count never rescues a couplet. In a quatrain one
      // misplaced internal boundary may count as weak support.
      if (exact < Math.ceil(total / 2) || (hits.some(h => h.division) && exact < 3)) continue;
      if (total <= 4 && (hits.length !== total || exact < Math.min(total,3))) continue;
    }
    if (m.kind === 'folk' && hits.filter(h => h.weight === 1).length < 2) continue;
    if (m.id === 'sawai') {
      const complete = hits.filter(h => h.division === '4+4+4+2' || h.division === '4+4+3+3').length;
      const phrases = total - hits.filter(h => h.wrapped).length;
      if (complete < (phrases > 4 ? 3 : 2) || ratio < 0.34) continue;
    }
    if (m.id === 'arya' && total > 4 && hits.length < 2) continue;
    if (['vir','sar','sarasi'].includes(m.id) && (ratio < 0.4 || exact < Math.min(3,total))) continue;
    if (m.id === 'giti' && total <= 4 && exact < total) continue;
    // Two independently scanned आर्या stanzas can be a minority in a
    // mixed work. Keep them available alongside the other local metre.
    const recurringArya = m.id === 'arya' && localVotes.get(m.id) >= 2;
    const minimum = recurringArya ? 0 : m.id === 'jhyaure' && exact >= 4 ? 0.20 : 0.30;
    if (structural && (ratio < minimum || (exact < 2 && m.id !== 'anushtup'))) continue;
    if (!structural && !localVotes.has(m.id) && (ratio < 0.12 || (!exact && readings < 2 &&
        (close < 3 || close / total < 0.6)))) continue;
    if (stride > 1 && !exact) continue;
    const components = m.id === 'upajati_12'
      ? hits.filter(h => h.weight === 1 && h.target === m.patterns[1]).length : 0;
    // Vamshastha is a subset of twelve-syllable Upajati. Require evidence
    // for the second component before preferring the broader family.
    // A 16+12 line that needs its last light syllable held is a 16+11 सरसी line as printed.
    const held = m.id === 'sar' && hits.filter(h => h.final).length * 2 > hits.length;
    const familyPenalty = held || m.id === 'upajati_12' && components < (exact > 10 ? 2 : 1) ? 0.8 : 1;
    // In a mixed work favour direct evidence over near matches to other sections.
    const strength = localVotes.size ? (0.8 * exact + 0.2 * support) / total : ratio;
    // On a short paste a plausible count alone must not displace a fixed
    // pattern. Require a full stanza of support for full count credit.
    const countOnly = m.id === 'padakulak' || m.id === 'giti';
    const specificity = countOnly ? 0.72 * Math.min(1, exact / 4)
      : m.kind === 'folk' ? 0.55 : structural ? 0.72 : 1;
    const score = strength * familyPenalty * specificity / stride ** 0.25;
    if (score <= (best.get(m.id)?.score || 0)) continue;
    best.set(m.id, { metre: m.id, structural, countOnly, stride, score, exact, readings, close, total,
      examples: hits.sort((a,b) => b.weight - a.weight).slice(0, 2),
      deviation: hits.find(h => h.edit),
      wrapped: hits.filter(h => h.wrapped).length,
      reading: hits.find(h => h.variant)?.variant });
  }
  const ranked = [...best.values()].sort((a,b) => b.score - a.score || b.exact - a.exact ||
    a.metre.localeCompare(b.metre)).slice(0, 3);
  for (const c of ranked) {
    const clear = (!c.countOnly || c.exact >= 4) && c === ranked[0] && c.score - (ranked[1]?.score || 0) >= 0.12;
    c.confidence = !c.structural && c.exact >= 3 && c.score >= 0.65 && clear ? 'high'
      : c.exact >= 2 && c.score >= 0.30 && clear ? 'medium' : 'low';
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
    const blocks = new Map();
    let skipped = 0, uncertain = 0;
    for (const part of splitPadas(text)) {
      if (/^\s*(?:(?:वि|बि)\.?\s*सं\.?|[०-९0-9()\s.]+$)/u.test(part.text)) { skipped++; continue; }
      const row = reading(part.text, part.start, scan, overrides);
      if (row.pattern.length < 4 && !row.uncertain) { skipped++; continue; }
      if (row.uncertain) uncertain++;
      if (!blocks.has(part.stanza)) blocks.set(part.stanza, []);
      blocks.get(part.stanza).push(row);
    }
    const stanzas = [], aggregate = new Map();
    for (const rows of stanzaGroups(blocks.values())) {
      // Unevenly printed songs mix full lines with 10+6 or 8+6 fragments.
      // Join only consecutive eligible lines. A danda after the second
      // line is allowed. Never join across a pause. Count both source rows.
      for (let i = 1; i < rows.length; i++) {
        const a = rows[i-1], b = rows[i];
        if (a.uncertain || b.uncertain || ![8,9,10,11].includes(a.pattern.length) ||
            ![6,7].includes(b.pattern.length)) continue;
        const gap = text.slice(a.end,b.start);
        if (!/^[^\S\r\n]*\r?\n[^\S\r\n]*$/u.test(gap) || /[।॥|/]/u.test(text.slice(a.start,a.end))) continue;
        const joined = reading(text.slice(a.start,b.end).replace(/[\n\r]/g,' '),a.start,scan,overrides);
        if (!joined.uncertain) a.wrap = joined;
      }
      const groups = [];
      for (const stride of [1, 2, 3]) {
        // Count unjoinable blocks in the denominator too. A single join in a long
        // work must not be reported as 100% support for that layout.
        const layout = [];
        for (let i = 0; i < rows.length; i += stride) {
          if (stride === 1) { layout.push(rows[i]); continue; }
          const chunk = rows.slice(i, i + stride);
          const [start,end] = range(chunk);
          const raw = text.slice(start,end);
          if (chunk.length !== stride || /[।॥|/]/u.test(raw) || chunk.some(r => r.uncertain)
              || chunk.reduce((n,r) => n + r.pattern.length, 0) > 22) {
            layout.push({uncertain:true, start, end});
          } else layout.push(reading(raw.replace(/[\n\r]/g,' '), start, scan, overrides));
        }
        for (const rule of rules) {
          const group = evidence(rule, layout, stride);
          if (group.hits.length) groups.push(group);
          const key = rule.m.id + ':' + stride;
          if (!aggregate.has(key)) aggregate.set(key, {...group, hits:[], total:0});
          const all = aggregate.get(key);
          all.total += group.total;
          all.hits.push(...group.hits);
        }
      }
      const candidates = rank(groups);
      stanzas.push({index: stanzas.length, range: range(rows), candidates});
    }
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
