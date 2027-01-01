import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { analyse } from '../../assets/chhanda/engine.js';
import { createMetres } from '../../assets/chhanda/metres.js';
import { beat, measureOf, shape } from '../../assets/chhanda/beat.js';
import { createSearch, key } from '../../assets/chhanda/choose.js';

const load = name => JSON.parse(fs.readFileSync(new URL(`../../assets/chhanda/${name}.json`, import.meta.url)));
const { guides } = load('guides');
const METRES = createMetres([...load('catalogue').metres, { id: 'muktachhanda', name: 'मुक्तछन्द', kind: 'free-verse' }]
  .map(m => ({ ...m, groups: guides[m.id].groups, example: guides[m.id].example.lines.join('\n') })));
const metre = id => METRES.find(m => m.id === id);
const at = (id, text, writing = true) => beat(analyse(text, metre(id)), metre(id), writing);
const kinds = result => result.cells.map(c => c.kind);

test('an empty line shows the whole beat and what it begins with', () => {
  const { cells, say } = at('shardul', '');
  assert.equal(cells.map(c => c.sign).join(''), 'ऽऽऽ।।ऽ।ऽ।।।ऽऽऽ।ऽऽ।ऽ');
  assert.equal(say, '१९ अक्षर। पहिलो गुरु।');
  assert.deepEqual(cells.filter(c => c.rest).map(c => c.position), [12]);
  assert.equal(cells.findIndex(c => c.next), 0);
});

test('a line in progress names only its first departure', () => {
  const { cells, say } = at('bhujanga', 'नदीको किनारामा बसेको');
  assert.equal(say, '“मा” गुरु छ, यहाँ लघु आउँथ्यो।');
  assert.deepEqual(kinds({ cells }), [...Array(6).fill('in'), 'off', 'after', 'after', 'after', 'to', 'to']);
  // Once the writer has moved on, the finished line is compared as a whole.
  assert.match(at('bhujanga', 'नदीको किनारामा बसेको', false).say, /^२ ठाउँमा लय फरक।/);
});

test('one departing syllable in a full line is said, and so is that the rest holds', () => {
  const { cells, say } = at('bhujanga', 'नाटी मेनका छम्छमाउन् अगाडि');
  assert.equal(say, '“ना” गुरु छ, यहाँ लघु आउँथ्यो। बाँकी लय मिल्यो।');
  assert.equal(kinds({ cells }).filter(k => k === 'off').length, 1);
});

test('counted and sung measures show what is written and how much remains, without a verdict on a song', () => {
  assert.equal(at('padakulak', 'सुखमय पारी').say, 'अझै ८ मात्रा।');
  const full = at('padakulak', 'सुखमय पारी सब संसार');
  assert.equal(full.say, 'पाउ पूरा भयो। अन्तिम लघु यहाँ गुरु मानिन्छ।');
  assert.ok(full.cells.every(c => c.kind === 'in'));
  const sung = at('sawai', 'पृथिवीमा जीवनको किन');
  assert.equal(sung.say, '१० अक्षर। अझै ४।');
  assert.equal(sung.cells.length, 14);
  assert.ok(at('sawai', 'पृथिवीमा जीवनको किन हुन्छ हेँला मनमा').cells.every(c => c.kind === 'in'));
});

test('every example keeps its beat, and none of them is spoken of as wrong', () => {
  for (const m of METRES.filter(m => m.mode === 'pattern')) {
    guides[m.id].example.lines.forEach((line, i) => {
      const result = beat(analyse(line, m, { pada: i }), m, false);
      assert.ok(kinds(result).every(k => k === 'in'), m.id); assert.match(result.say, /^पाउ पूरा भयो।/, m.id);
    });
  }
});

test('text that cannot be read and lines without end still get a sentence', () => {
  assert.ok(at('bhujanga', 'abc').say.length > 10);
  const long = at('bhujanga', 'मन '.repeat(200));
  assert.equal(long.cells.length, 0); assert.match(long.say, /धेरै लामो/);
});

test('the list shows signs where the order is fixed and a count where only the count is', () => {
  assert.equal(shape(metre('shardul')), 'ऽऽऽ।।ऽ।ऽ।।।ऽ ऽऽ।ऽऽ।ऽ');
  assert.equal(shape(metre('arya')), '१२ + १८ + १२ + १५ मात्रा');
  assert.equal(shape(metre('sawai')), '१४ अक्षर');
  assert.equal(shape(metre('muktachhanda')), '');
  for (const m of METRES.filter(m => m.kind !== 'free-verse')) assert.ok(shape(m), m.id);
});

test('a metre is found however its name is spelled, by its size, its beat or its line', () => {
  const search = createSearch(METRES, { measureOf }), first = q => search(q)[0]?.id;
  for (const [query, id] of Object.entries({ shardul: 'shardul', sardool: 'shardul', 'शार्दूल': 'shardul', 'सार्दुल': 'shardul', shikharini: 'shikharini', 'सिखरिनी': 'shikharini',
    basantatilaka: 'vasanta', vasanta: 'vasanta', jhyaure: 'jhyaure', munamadan: 'jhyaure', indravajra: 'upajati', 'इन्द्रवज्रा': 'upajati', totak: 'totaka',
    'त्रोटक': 'totaka', 19: 'shardul', '१९ अक्षर': 'shardul', '२१': 'sragdhara', 'ऽऽऽ।।ऽ।': 'shardul', SSSIISI: 'shardul', 'चिम्ली लोचन': 'shardul' })) assert.equal(first(query), id, query);
  assert.ok(search('गजल').length >= 6 && search('गजल').every(m => m.kind === 'bahr'));
  assert.equal(search('').length, METRES.length);
  assert.deepEqual(search('!!'), []); assert.deepEqual(search('९९'), []);
  // Each name finds its own metre, in Nepali letters and by its Roman identifier.
  for (const m of METRES) { assert.equal(first(m.name), m.id, m.name); assert.ok(search(m.id.replaceAll('_', ' ')).slice(0, 2).some(x => x.id === m.id), m.id); }
  assert.equal(key('वसन्त'), key('basanta'));
});
