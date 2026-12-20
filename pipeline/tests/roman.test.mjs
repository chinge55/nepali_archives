// Run: node --test pipeline/tests/roman.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import '../../assets/site/roman.js';

const {word, text} = globalThis.NepaliRoman;
const spellings = {
  'मेरो': 'mero', 'नाम': 'naam', 'उसको': 'usko', 'मनमा': 'manma', 'गरेर': 'garera', 'आउँछ': 'aaunchha',
  'गर्नुहोस्': 'garnuhos', 'छैन': 'chhaina', 'वसन्त': 'basanta', 'हावा': 'hawa', 'ईश्वर': 'ishwar', 'पूर्व': 'purba',
  'ज्ञान': 'gyaan', 'सरकार': 'sarkar', 'राजकुमार': 'rajkumar', 'जङ्गल': 'jangal', 'बच्चा': 'bachcha', 'इच्छा': 'ichchha',
  'संसार': 'sansar', 'संवाद': 'sambad', 'गर्‍यो': 'garyo', 'कहाँ': 'kaha', 'पाँच': 'paanch', 'समय': 'samaya',
  'नेपालको': 'Nepalko', 'देवकोटाको': 'Devkotako', 'गीतहरू': 'githaru', 'विवाह': 'bibaha', 'दुःख': 'dukha',
};
for (const [nepali, roman] of Object.entries(spellings)) test(nepali, () => assert.equal(word(nepali), roman));

test('sentences, digits and punctuation', () => {
  assert.equal(text('नेपाली साहित्य, सबैका लागि। मेरो नाम राम हो ।'), 'Nepali sahitya, sabaika lagi. Mero naam Ram ho.');
  assert.equal(text('वि.सं. २०८३'), 'Bi.sam. 2083');
  assert.equal(text('नि:शुल्क पढ्नुहोस्'), 'Nishulka padhnuhos');
  assert.equal(text('PDF डाउनलोड'), 'PDF download');
  assert.equal(text('ऽऽ। ।ऽ'), 'ऽऽ। ।ऽ'); // Metre marks are not full stops.
});
