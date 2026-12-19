// Hand-authored behavior checks. Some rows deliberately exercise exact aliases.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEngine, previousWord } from '../../assets/type/engine.js';

const data = name => JSON.parse(fs.readFileSync(new URL('../../assets/type/' + name + '.json', import.meta.url)));
const engine = createEngine(data('rules'), data('autocorrect'), data('english'));
engine.setLexicon(data('lexicon-full'));
engine.setSupplement(data('lexicon-extra'));
const tests = JSON.parse(fs.readFileSync(new URL('smoke.json', import.meta.url)));
const failures = [];
for (const { roman, previous, expected } of tests) {
  const choices = engine.candidates(roman, 5, previous).map(c => c.d);
  assert.equal(new Set(choices).size, choices.length);
  assert.equal(engine.candidates(roman, 1, previous)[0]?.d, choices[0], roman);
  if (choices[0] !== expected) failures.push({roman, previous, expected, actual: choices[0]});
}
assert.deepEqual(failures, []);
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
console.log('Passed', tests.length, 'product cases plus cursor, mode, alias and fallback checks.');
