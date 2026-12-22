// Hand-authored behavior checks. Some rows deliberately exercise exact aliases.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createSpeller } from '../../assets/type/spelling.js';
import { createEngine, previousWord, sentenceHistory } from '../../assets/type/engine.js';

const data = name => JSON.parse(fs.readFileSync(new URL('../../assets/type/' + name + '.json', import.meta.url)));
const engine = createEngine(data('rules'), data('autocorrect'), data('english'));
engine.setLexicon(data('lexicon-full'));
engine.setSupplement(data('lexicon-extra'));
const tests = JSON.parse(fs.readFileSync(new URL('smoke.json', import.meta.url)));
const weights = data('spelling');
const predict = createSpeller(weights);
assert.throws(() => createSpeller({...weights, labels: ['']}), /Invalid label set/);
assert.throws(() => createSpeller({...weights, layers: weights.layers.toReversed()}), /Bad layer dimensions/);
for (const word of ['ka', 'x'.repeat(25), 'khaNa', 'abc2', 'घर']) {
  assert.deepEqual(predict(word), []);
}

assert.throws(() => createSpeller({...weights, decoder: {...weights.decoder, relative: []}}),
  /Bad attention weights/);
const local = createSpeller(weights, {attention: false});
const legacy = createSpeller({...weights, decoder: undefined});
for (const word of ['khola', 'swayamsewak', 'bhumandalikaran']) {
  assert.deepEqual(local(word), legacy(word));
}

// Prefix reuse must give the same result as scoring each word from scratch.
const clean = createSpeller(weights);
for (const word of ['bhumandalikaran', 'bhumandalikaranle', 'bhumandali', 'bhumandaliko']) {
  clean('ghar');
  assert.deepEqual(predict(word), clean(word));
}

const newWords = [
  ['abhilekhalaya', 'अभिलेखालय'],
  ['bhumandalikaran', 'भूमण्डलीकरण'],
  ['swayamsewak', 'स्वयंसेवक'],
];
const fallback = newWords.map(([word]) => engine.candidates(word)[0].d);
for (const speller of [null, local, predict]) {
  engine.setSpeller(speller, speller && weights.sentence);
  const failures = [];
  for (const { roman, previous, expected } of tests) {
    const choices = engine.candidates(roman, 5, previous).map(c => c.d);
    assert.equal(new Set(choices).size, choices.length);
    assert.equal(engine.candidates(roman, 1, previous)[0]?.d, choices[0], roman);
    if (choices[0] !== expected) failures.push({roman, previous, expected, actual: choices[0]});
  }
  assert.deepEqual(failures, []);
}
for (const [i, [word, expected]] of newWords.entries()) {
  const choices = engine.candidates(word).map(c => c.d);
  assert.equal(choices[0], expected);
  assert.equal(engine.candidates(word, 1)[0].d, expected);
  assert.ok(choices.slice(0, 2).includes(fallback[i]));
}
// Only words before the caret in the current clause supply context.
function contextual(raw, text, caret = text.length) {
  return engine.candidates(raw, 5, previousWord(text, caret), sentenceHistory(text, caret));
}
const prefix = 'मैले धेरै काम ';
assert.deepEqual(sentenceHistory(prefix + 'उसले', prefix.length), ['मैले', 'धेरै', 'काम']);
assert.equal(sentenceHistory('a b c d e f g h i', 17).length, 8);
assert.equal(contextual('gare', prefix + 'उसले', prefix.length)[0].d, 'गरेँ');
assert.ok(contextual('gare', prefix).some(c => c.d === 'गरे'));
assert.equal(contextual('chhau', 'हामी घरमा ')[0].d, 'छौँ');
assert.equal(contextual('padhe', 'मैले यो किताब ')[0].d, 'पढेँ');
assert.equal(contextual('khaye', 'मैले खाना ')[0].d, 'खाएँ');
assert.equal(contextual('janchhau', 'हामी घर ')[0].d, 'जान्छौँ');
assert.equal(contextual('gare', 'मैले उसले काम ')[0].d, 'गरे');
assert.equal(contextual('chhau', 'तिमी घरमा ')[0].d, 'छौ');
assert.equal(contextual('file', prefix)[0].d, 'file');
for (const sep of ['।', '.', '?', '!', '\n', ',', ' तर ']) {
  assert.equal(contextual('gare', 'मैले' + sep + ' काम ')[0].d, 'गरे', sep);
}
assert.equal(previousWord('३२ ', 3), '३२');
assert.equal(previousWord('12 ', 3), '12');
assert.equal(previousWord('घरमा छु। ', 9), '');
assert.equal(previousWord('यो\n', 3), '');
assert.equal(previousWord('the old man', 4), 'the');
assert.equal(engine.candidates('vayo')[0].d, 'भयो');
assert.notEqual(engine.candidates('bayo')[0].d, 'भयो'); // folded b/v must not inherit an exact alias
// Keep alternate readings and make sure context cannot change a different spelling.
assert.ok(engine.candidates('gharma').some(c => c.d === 'घर्म'));
assert.equal(engine.candidates('paani', 1, 'मलाई')[0].d, 'पानी');
assert.equal(engine.candidates('aauchhu', 1)[0].d, engine.candidates('aauxu', 1)[0].d);
engine.setEnglishFirst(false);
assert.notEqual(engine.candidates('file')[0].d, 'file');
assert.equal(engine.candidates('man', 1, 'the')[0].d, 'मन');
for (const roman of ['jhrrtavya', 'ghrshnyata', 'xqzvnam', 'dhrrkshyata']) {
  const choices = engine.candidates(roman);
  assert.ok(choices.length > 0 && choices.length <= 5);
  assert.ok(choices.every(choice => typeof choice.d === 'string' && choice.d));
}
console.log('Passed', tests.length, 'product cases with and without prediction, plus spelling and fallback checks.');
