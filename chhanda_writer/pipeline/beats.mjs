// Writes assets/chhanda/beats.json: the example verses of the reading guides, syllable by syllable, as each metre
// reads them. A syllable is followed by its मात्रा (1 लघु, 2 गुरु), or by 0 where a sung line only counts syllables;
// a word ends at a space and "|" is the breath (यति). The site draws the movement of a metre from it.
//   node chhanda_writer/pipeline/beats.mjs           write it anew after a change of guides.json or the metres
import { readFileSync, writeFileSync } from 'node:fs';
import { analyse, metrePatterns, scan } from '../../assets/chhanda/engine.js';
import { createMetres } from '../../assets/chhanda/metres.js';
import { rests } from '../../assets/chhanda/beat.js';

const folder = new URL('../../assets/chhanda/', import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, folder), 'utf8'));
// Where a line of a counted metre is parted: after so many मात्रा, or for अनुष्टुप् after its first पाउ of eight syllables.
const BREATH_AT = { arya: 12, vir: 16, sar: 16, sarasi: 16 };

function line(text, metre, pada) {
  const sung = metre.kind === 'folk', fixed = metrePatterns(metre, pada).length > 0;
  const reading = fixed ? analyse(text, metre, { pada }) : scan(text);
  if (reading.issues.length || fixed && reading.status !== 'match') throw new Error(`${metre.id}: the example does not keep its metre: ${text}`);
  const weights = [...(fixed ? reading.targetPattern : reading.pattern)].map(w => w === 'G' ? 2 : 1);
  if (metre.kind === 'matrika') {
    const missing = metre.targets[pada % metre.targets.length] - weights.reduce((a, b) => a + b, 0);
    if (missing === 1 && weights.at(-1) === 1 && metre.allowFinalFlexible) weights[weights.length - 1] = 2;   // the last short syllable is held
  }
  const breaths = new Set(metre.id === 'anushtup' ? [8] : rests(metre));
  if (BREATH_AT[metre.id]) weights.reduce((sum, w, i) => { if (sum + w === BREATH_AT[metre.id]) breaths.add(i + 1); return sum + w; }, 0);
  let out = '', at = 0;
  reading.syllables.forEach((syllable, i) => {
    const between = text.slice(at, syllable.start);
    // A line that runs on over the place of the breath is read without one.
    out += (breaths.has(i) && /\s/.test(between) ? between.trimEnd() + ' | ' : between) + syllable.text + (sung ? 0 : weights[i]);
    at = syllable.end;
  });
  return (out + text.slice(at)).replace(/\s+/g, ' ').trim();
}

export function beats() {
  const { guides } = read('guides.json');
  const metres = createMetres(read('catalogue.json').metres);
  return Object.fromEntries(metres.filter(metre => metre.kind !== 'free-verse' && guides[metre.id])
    .map(metre => [metre.id, guides[metre.id].example.lines.map((text, pada) => line(text, metre, pada))]));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  writeFileSync(new URL('beats.json', folder), JSON.stringify({ version: 1, beats: beats() }, null, 1) + '\n');
}
