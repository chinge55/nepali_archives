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

test('all catalogued named forms lead on repeated guide examples, without a target preset', () => {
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

// Exercise the extension with a minimal catalogue so these tests also run
// on a checkout without the companion archive and guide changes.
const extension = createIdentifier(scanner, createMetres([
  {id:'sawai', kind:'folk'}, {id:'jhyaure', kind:'folk'},
  ...['arya','vir','sar','padakulak','giti'].map(id => ({id,kind:'matrika'})),
]));
const detected = (id, text, options) => extension(text,options).candidates.find(c => c.metre === id);

test('folk readings require recurrent word breaks, preserving mixed line layouts and offsets', () => {
  const full = 'पृथिवीमा जीवनको किन हुन्छ हेँला';
  const split = full.replace(' किन', '\nकिन');
  const draft = [split,full,split].join('\n');
  const c = detected('sawai',draft);
  assert.equal(c.wrapped,2);
  assert.equal(c.exact,5);
  assert.equal(c.examples[0].division,'8+6');
  assert.equal(draft.slice(c.examples[0].start,c.examples[0].end),split);
  assert(!detected('sawai',split));
  assert(!detected('sawai',repeat('क'.repeat(14))));
  assert(detected('sawai',repeat('कककक कककक ककक ककक')));
  for (const gap of ['\n\n','।\n','/','॥','|','\nabc\n']) {
    assert(!detected('sawai',repeat(split.replace('\n',gap))), gap);
  }
  const song = 'आँखामा बत्ती नशामा जोश\nमुटुमा फुलाई';
  assert(!detected('jhyaure',song));
  assert(detected('jhyaure',repeat(song,2)));
  assert(!detected('jhyaure',repeat('क'.repeat(16))));
});

test('a sung सवाई is recognised across printed lines, silent अ, glides and a refrain', () => {
  // जङ्गलिनी, two stanzas: 8 and 6 spoken syllables on separate lines.
  const song = ['मेरो आत्मा भञ्ज्याङमा','सूर्य थिए सुनमा ।','कान्तिपुरी झिल्मिलाइन्','गाइन् तिनले वनमा ॥','',
    'मनमा सुत्ने चरा बोले','धेरै दिनका गुँडमा ।','मूर्ति तिनको देखिन्नथ्यो','बोल्थे तिनी कुनमा ॥'].join('\n');
  const c = top(song);
  assert.equal(c.metre,'sawai');
  assert(c.readings > 0 && c.wrapped >= 3);
  assert.equal(c.examples[0].pair,true);
  assert.notEqual(c.reading?.word,'सूर्य','the final अ after a conjunct is spoken');
  assert('rows' in c.examples[0] === false, 'only plain data leaves the worker');
  assert.equal(top(song.replaceAll('\n\n','\nहे वन !\n\n') + '\nहे वन !').metre,'sawai');
  assert.notEqual(top(song.split('\n').slice(0,2).join('\n'))?.metre,'sawai');
});

test('prose cut into lines of even length does not become a song', () => {
  const words = 'आज बिहान म बजार गएको थिएँ र त्यहाँ एउटा पुरानो किताब भेटेँ जसमा कसैले आफ्नो नाम लेखेर छोडेको रहेछ अनि मैले त्यो किताब घर ल्याएर बेलुकी सबैलाई पढेर सुनाएँ तर कसैले पनि त्यो मान्छेलाई चिनेको रहेनछ'.split(' ');
  for (const n of [3,4,5,6]) {
    const lines = [];
    for (let i = 0; i < words.length; i += n) lines.push(words.slice(i,i + n).join(' '));
    assert.deepEqual(identify(lines.join('\n')).candidates, [], String(n));
  }
});

test('सरसी keeps its short ending beside सार, and वीर beside पादाकुलक', () => {
  for (const id of ['sarasi','sar','vir']) assert.equal(top(repeat(example(id),2)).metre,id);
});

test('an optional spoken reading must restore the actual folk pauses', () => {
  const exact = 'तृप्त नभै चित्त पोख्थिन् प्रकृतिले पानी';
  const spoken = 'बल्ल लाग्यो आज घाम, भदौको यो पुछार';
  const text = repeat(exact,3) + '\n' + spoken;
  const c = detected('sawai',text);
  assert.equal(c.exact,3);
  assert.equal(c.readings,1);
  assert.equal(text.slice(c.reading.offset,c.reading.offset + c.reading.word.length),'पुछार');
  assert.equal(detected('sawai',repeat(exact,3) + '\n' + 'क'.repeat(15)).readings,0);
});

test('वीर and सार need the caesura and ending, including the final-weight preference', () => {
  const first = 'का'.repeat(8);
  const vir = first + ' ' + 'का'.repeat(7) + 'क';
  const sar = first + ' ' + 'का'.repeat(6);
  for (const [id,line] of [['vir',vir],['sar',sar]]) {
    assert(detected(id,repeat(line)));
    assert(!detected(id,repeat(line.replace(' ',''))));
    assert(!detected(id,line));
  }
  assert(!detected('vir',repeat(first + ' क' + 'का'.repeat(7))));
  const finalShort = repeat(sar.slice(0,-1));
  assert(detected('sar',finalShort).examples[0].final);
  assert(!detected('sar',finalShort,{finalFlexible:false}));
  assert(!detected('sar',repeat(first + ' ' + 'क'.repeat(12))));
});

test('आर्या distinguishes ordered halves and quarters from गीति and accidental totals', () => {
  const parts = ['अक्षर अक्षर भाँची,','कनि कृथि गरि खालि छन्दमा नाची',
    'प्रतिभा नभये कसरी ?', 'लेखनु कन्था अगाडि सरी ।'];
  const first = parts.slice(0,2).join(' '), second = parts.slice(2).join(' ');
  const pair = first + '\n' + second;
  assert.equal(detected('arya',pair).examples[0].units,2);
  assert.equal(detected('arya',parts.join('\n')).examples[0].units,4);
  assert(!detected('arya',second + '\n' + first));
  assert(!detected('arya',first + '\n\n' + second));
  assert(!detected('arya',first));
  assert(!detected('arya',repeat(first)));
  assert(detected('giti',repeat(first,2)));
  assert(!detected('giti',pair));
  assert(!detected('arya','का'.repeat(6) + ' ' + 'का'.repeat(9) + '\n' + second));
});

test('four-matra groups rule out misleading two-line counts', () => {
  assert(!detected('padakulak','म तृप्‍तिएर या रित्तिएर\nबियोगको धुन सुनाउदैछु'));
  assert(!detected('giti','भैगो भन्या, भैगो;\nतिम्रो दया मलाई चाहिन्न;'));
  const line = 'का'.repeat(8);
  assert(detected('padakulak',repeat(line + ' ' + line)));
  assert(!detected('padakulak',repeat(line + line)));
});
