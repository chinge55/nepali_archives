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
        word: word.text, offset: start + word.start });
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

// Return evidence in units of the tested layout. For forms with alternating
// padas, require the two halves together, in order, inside the same stanza.
function evaluate(m, rows, i, flexible, patterns) {
  const a = rows[i], b = rows[i + 1], p = a.pattern;
  if (a.uncertain) return null;
  if (patterns.length && !m.sequence) return patternHit(a, patterns[0], flexible);
  if (m.id === 'padakulak') return countHit(a, m.targets[0], flexible);
  if (m.id === 'jhyaure') {
    // This is evidence for the 5+5+6 gait only. A count of 16 alone is insufficient.
    const first = a.breaks.has(5), second = a.breaks.has(10);
    if (p.length === 16 && first && second) return {weight: 1};
    if (p.length === 16 && (first || second)) return {weight: 0.4};
    if (p.length === 17 && first && second) return {weight: 0.4};
    return null;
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
    const start = rows[i].start;
    if (hit.pair) i++;
    hits.push({ ...hit, start, end: rows[i].end, units: hit.pair ? 2 : 1,
      pattern: hit.pair ? rows[i-1].pattern + '/' + rows[i].pattern : rows[i].pattern });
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
    if (m.id === 'padakulak' && ratio < 0.5) continue;
    if (['padakulak','giti'].includes(m.id) && total <= 4 && exact < total) continue;
    const minimum = m.id === 'jhyaure' && exact >= 4 ? 0.20 : 0.30;
    if (structural && (ratio < minimum || (exact < 2 && m.id !== 'anushtup'))) continue;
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
    const countOnly = m.id === 'padakulak' || m.id === 'giti';
    const specificity = countOnly ? 0.72 * Math.min(1, exact / 4)
      : m.id === 'jhyaure' ? 0.55 : structural ? 0.72 : 1;
    const score = strength * familyPenalty * specificity / stride ** 0.25;
    if (score <= (best.get(m.id)?.score || 0)) continue;
    best.set(m.id, { metre: m.id, structural, countOnly, stride, score, exact, readings, close, total,
      examples: hits.sort((a,b) => b.weight - a.weight).slice(0, 2),
      deviation: hits.find(h => h.edit),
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
      if (top.structural && top.metre !== 'anushtup') continue;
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
    const recurring = [...families.values()].filter(n => n >= (stanzas.length > 100 ? 2 : 1));
    const mixed = recurring.length > 1;
    const candidates = rank(aggregate.values(), mixed ? votes : undefined);
    return { candidates, stanzas, mixed, skipped, uncertain };
  };
}
