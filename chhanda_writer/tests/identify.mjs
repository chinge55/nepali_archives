import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as scanner from '../../assets/chhanda/engine.js';
import {createMetres} from '../../assets/chhanda/metres.js';
import {createIdentifier} from '../../assets/chhanda/identify.js';

const read = name => JSON.parse(readFileSync(new URL('../../assets/chhanda/' + name + '.json', import.meta.url)));
const metres = createMetres([...read('catalogue').metres, {id:'muktachhanda', kind:'free-verse'}]);
const {guides} = read('guides');
const identify = createIdentifier(scanner, metres);
const top = (text, options) => identify(text, options).candidates[0];
const repeat = (text, n = 4) => Array(n).fill(text).join('\n');
const example = id => guides[id].example.lines.join('\n');

test('all 31 named forms lead on repeated guide examples, without a target preset', () => {
  for (const m of metres.filter(m => m.kind !== 'free-verse')) {
    const candidate = top(repeat(example(m.id), 2));
    assert.equal(candidate?.metre, m.id);
    if (m.mode !== 'pattern') assert.notEqual(candidate.confidence, 'high');
  }
});

test('wrapped lines recover the same metre, preserving source offsets and explicit separators', () => {
  const printed = 'हामी सन्तति हौं अगाध जलका\nग्रीष्मर्तुको जन्म हो,';
  const joined = printed.replace('\n', ' ');
  assert.equal(top(joined).metre, 'shardul');
  const candidate = top(printed);
  assert.equal(candidate.metre, 'shardul');
  assert.equal(candidate.stride, 2);
  const {start,end} = candidate.examples[0];
  assert.equal(printed.slice(start,end), printed);
  for (const gap of ['\n\n', '/', '।', '॥', '|']) {
    assert.notEqual(top(printed.replace('\n', gap))?.metre, 'shardul');
  }
  const long = 'माया-जञ्जाल जान्ने\nविषयकन कुनै\nठान्दछन् उग्र गाह्रो ।';
  assert.equal(top(long)?.metre, 'sragdhara');
  assert.equal(top(long)?.stride, 3);
});

test('a single component does not outrank a specific metre by its id', () => {
  const [first, second] = guides.upajati_12.example.lines;
  assert.equal(top(repeat(first)).metre, 'vamshastha');
  assert.equal(top(repeat(first + '\n' + second)).metre, 'upajati_12');
  assert.equal(top(repeat(first,22) + '\n' + second).metre, 'vamshastha');
});

test('ordered pairs cannot be inferred from a reversed or interrupted example', () => {
  for (const id of ['viyogini','pushpitagra','giti','aupachchhandasika']) {
    const [odd,even] = guides[id].example.lines;
    assert.equal(top(odd + '\n' + even)?.metre, id);
    for (const input of [even + '\n' + odd, odd + '\n\n' + even]) {
      assert(!identify(input).candidates.some(c => c.metre === id), id);
    }
  }
  const joined = 'गिरिजा पनि यो सुनी कथा, मननै गर्न भनी बसिन् यता ॥';
  assert.equal(top(joined)?.metre, 'viyogini');
  assert.equal(top(example('anushtup')).metre, 'anushtup');
  assert.equal(top(guides.anushtup.example.reading[0].join('\n')).metre, 'anushtup');
});

test('line length alone does not prove a cadence or folk rhythm', () => {
  const text = repeat('क'.repeat(16));
  assert(!identify(text).candidates.some(c => ['jhyaure','anushtup'].includes(c.metre)));
  assert(!identify('क'.repeat(16)).candidates.some(c => c.metre === 'padakulak'));
});

test('weak coincidences and unknown text do not establish a metre or free verse', () => {
  for (const text of ['', '। (१) ॥', 'लय', 'अनिश्चित text', repeat('a'.repeat(50)), 'क'.repeat(122),
    example('totaka') + '\n' + repeat('मन र घरको कथा सुनाउनुहोस्', 32)]) {
    assert.deepEqual(identify(text).candidates, [], text.slice(0,40));
  }
  assert.equal(top('सुन तार बजाउँछ कल्कलले.')?.metre, 'totaka');
  assert.equal(top('सुन तार बजाउँछ कल्कलले abc'), undefined);
});

test('optional final weight and a spoken contraction stay distinguishable from literal scans', () => {
  const light = 'सुन तार बजाउँछ कल्कलल';
  assert.equal(top(light).examples[0].final, true);
  assert.notEqual(top(light, {finalFlexible:false})?.metre, 'totaka');
  const source = 'सुन तार बजाउँछ कल्कललन';
  const draft = repeat(source);
  const suggested = identify(draft).candidates.find(c => c.metre === 'totaka');
  assert.equal(suggested?.readings, 4);
  const {word,offset} = suggested.reading;
  assert.equal(draft.slice(offset,offset+word.length), word);
  const overrides = Object.freeze({[offset + ':' + word]:'drop'});
  const adjusted = identify(draft,{overrides}).candidates.find(c => c.metre === 'totaka');
  assert.equal(adjusted.exact, 1);
  assert.equal(adjusted.readings, 3);
});

test('edits supply weaker evidence and preserve the exact count and position', () => {
  const line = 'सुन तार बजाउँछ कल्कलले';
  const wrong = 'सून तार बजाउँछ कल्कलले';
  const c = top(line + '\n' + wrong);
  assert.equal(c.metre, 'totaka');
  assert.equal(c.exact, 1);
  assert.equal(c.close, 1);
  assert.equal(c.examples[1].edit, 1);
  assert.equal(c.confidence, 'low');
});

test('mixed stanzas retain both ranges, including continuous quatrains', () => {
  const first = repeat(example('totaka')), second = repeat(example('shardul'));
  for (const gap of ['\n\n','\n']) {
    const draft = first + gap + second;
    const result = identify(draft);
    assert(result.mixed);
    assert.deepEqual(result.stanzas.map(s => s.candidates[0].metre), ['totaka','shardul']);
    assert(draft.slice(...result.stanzas[1].range).startsWith(second.split('।')[0]));
  }
  assert(!identify(first + '\n\n' + first).mixed);
});
