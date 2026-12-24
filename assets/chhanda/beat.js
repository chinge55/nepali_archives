// The beat under the line being written, and one plain sentence about it.
// Nothing here changes the text or decides what a poet may do: it says what the metre would have here.
const digits = n => String(n).replace(/\d/g, c => '०१२३४५६७८९'[Number(c)]);
const weight = w => w === 'G' ? 'गुरु' : 'लघु';
export const sign = w => w === 'G' ? 'ऽ' : '।';
// Folk measures are sung: their syllables come in groups, but no count settles them.
const SUNG = { sawai: [8, 6], jhyaure: [5, 5, 6] };
const sum = numbers => numbers.reduce((a, b) => a + b, 0);

export function rests(metre) {
  if (metre.pauses?.length) return metre.pauses;
  const groups = SUNG[metre.id] || [];
  return groups.slice(0, -1).map((_, i) => sum(groups.slice(0, i + 1)));
}

export function measureOf(metre) {
  const pattern = metre.pattern || metre.patterns?.[0] || metre.sequence?.[0];
  if (pattern) return { counts: [pattern.length], unit: 'अक्षर' };
  if (metre.targets) return { counts: metre.targets, unit: metre.measure === 'matras' ? 'मात्रा' : 'अक्षर' };
  return { counts: SUNG[metre.id] ? [sum(SUNG[metre.id])] : [], unit: 'अक्षर' };
}

// For the list of metres: the signs where the order is fixed, the count where only the count is.
export function shape(metre, pattern = metre.pattern || metre.patterns?.[0] || metre.sequence?.[0]) {
  if (pattern) {
    const pauses = rests(metre);
    return [...pattern].map((w, i) => sign(w) + (pauses.includes(i + 1) && i + 1 < pattern.length ? ' ' : '')).join('');
  }
  const { counts, unit } = measureOf(metre);
  return counts.length ? `${counts.map(digits).join(' + ')} ${unit}` : '';
}

function patternCells(reading, writing) {
  const { slots, syllables, targetPattern: pattern } = reading;
  const oneChanged = slots.filter(s => s.kind === 'mismatch').length === 1 &&
    slots.every(s => s.kind !== 'extra' && (s.kind !== 'missing' || s.position > syllables.length));
  if (reading.status !== 'mismatch' || oneChanged || !writing || syllables.length > pattern.length) {
    const lastWritten = slots.map(s => !!s.syllable).lastIndexOf(true);
    return slots.map((s, i) => ({ sign: sign(s.syllable && s.kind === 'extra' ? s.syllable.weight : s.expected), expected: s.expected,
      syllable: s.syllable, position: s.position,
      kind: s.kind === 'extra' || s.kind === 'mismatch' || s.kind === 'missing' && i < lastWritten ? 'off' : s.syllable ? 'in' : 'to' }));
  }
  // A line in progress is read from its beginning: the first departure is named, what follows it waits.
  let departed = false;
  return [...pattern].map((expected, i) => {
    const syllable = syllables[i] || null, off = !!syllable && !departed && syllable.weight !== expected;
    const cell = { sign: sign(syllable && (departed || off) ? syllable.weight : expected), expected, syllable, position: i + 1,
      kind: !syllable ? 'to' : off ? 'off' : departed ? 'after' : 'in' };
    departed ||= off;
    return cell;
  });
}

function countCells(reading, metre) {
  const goal = reading.targetCount || (SUNG[metre.id] ? sum(SUNG[metre.id]) : 0), cells = [];
  let used = 0;
  for (const syllable of reading.syllables) {
    used += reading.measure === 'matras' && syllable.weight === 'G' ? 2 : 1;
    cells.push({ sign: sign(syllable.weight), expected: null, syllable, position: cells.length + 1,
      kind: reading.targetCount && used > goal ? 'off' : 'in' });
  }
  if (!reading.flexible) for (; used < goal; used++) cells.push({ sign: '·', expected: null, syllable: null, position: cells.length + 1, kind: 'to' });
  return cells;
}

export function beat(reading, metre, writing = false) {
  const n = reading.syllables.length, unit = reading.measure === 'matras' ? 'मात्रा' : 'अक्षर';
  const cells = reading.oversized ? [] : reading.targetPattern ? patternCells(reading, writing) : countCells(reading, metre);
  const pauses = rests(metre);
  for (const cell of cells) cell.rest = pauses.includes(cell.position);
  const next = cells.find(c => c.kind === 'to');
  if (next && !cells.slice(cells.indexOf(next)).some(c => c.syllable)) next.next = true;
  const goal = reading.targetCount || (SUNG[metre.id] ? sum(SUNG[metre.id]) : 0);
  const have = reading.measure === 'matras' ? reading.matras : n, left = goal - have;
  const more = left > 0 ? `अझै ${digits(left)} ${unit}` : '';
  const off = cells.filter(c => c.kind === 'off');
  let say;
  if (reading.oversized) say = 'यो हरफ धेरै लामो छ। नयाँ हरफ वा / ले पाउ छुट्याउनुहोस्।';
  else if (reading.status === 'uncertain') say = reading.issues[0];
  else if (!n) say = goal ? `${digits(goal)} ${unit}।${reading.targetPattern ? ` पहिलो ${weight(reading.targetPattern[0])}।` : ''}` : '';
  else if (reading.status === 'match' || reading.status === 'counted') say = `पाउ पूरा भयो।${reading.flexible ? ' अन्तिम लघु यहाँ गुरु मानिन्छ।' : ''}`;
  else if (reading.status === 'guided') say = `${digits(n)} अक्षर।${more ? ` अझै ${digits(left)}।` : ' गाएर हेर्नुहोस्।'}`;
  else if (reading.status === 'partial') say = `${more}${reading.remaining ? `, अब ${weight(reading.remaining[0])}` : ''}।`;
  else if (off.length === 1 && off[0].syllable && off[0].expected) {
    say = `“${off[0].syllable.text}” ${weight(off[0].syllable.weight)} छ, यहाँ ${weight(off[0].expected)} आउँथ्यो।`;
    if (left <= 0) say += ' बाँकी लय मिल्यो।';
  } else if (left < 0) say = `${digits(-left)} ${unit} बढी।`;
  else say = `${digits(off.length)} ठाउँमा लय फरक।${more ? ` ${more}।` : ''}`;
  return { cells, say };
}
