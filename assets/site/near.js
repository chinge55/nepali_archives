// Finds a line in whatever spelling it is remembered. Old poems are spelled differently from book to
// book and site to site, and people remember a line with a word changed. search.js loads this when needed.
// Nothing here changes a text: words are folded for comparing alone, and the result shows the print.

// One form for spellings that sound alike: short and long vowels, ब/व, श/ष/स, the हलन्त, nasal signs.
const FOLD = [
  [/क्ष/g, 'छ'], [/ज्ञ/g, 'ग्य'], [/ऋ/g, 'रि'], [/ृ/g, '्रि'], [/[ङञणनम]्(?=[क-ह])/g, ''], [/[ँंः़ऽ]/g, ''],
  [/([क-ह])्\1/g, '$1'], [/च्छ/g, 'छ'], [/्/g, ''], [/ी/g, 'ि'], [/ू/g, 'ु'], [/ई|यि/g, 'इ'], [/ऊ/g, 'उ'], [/ये/g, 'ए'],
  [/व/g, 'ब'], [/[शष]/g, 'स'], [/ण/g, 'न'],
];
export function fold(word) {
  let s = word.normalize('NFC').replace(/[\u200c\u200d]/g, '').replace(/ी/g, 'ि');
  for (const [from, to] of FOLD) s = s.replace(from, to);
  return s;
}
const WORD = /[\u0900-\u0963\u0966-\u097f\u200c\u200d]+/g;
const words = text => text.normalize('NFC').match(WORD) || [];

// The stretch of a page that reads most like the line: edit distance over the folded letters without
// spaces, so that उमेरदेखि and उमेर देखि are the same. It begins where a word begins.
export function closest(line, text) {
  const q = words(line).map(fold).join(''), m = q.length;
  if (!m) return null;
  let t = '';
  const from = [], to = [], starts = new Set();
  for (const w of text.matchAll(WORD)) {
    const f = fold(w[0]);
    starts.add(t.length);
    for (let i = 0; i < f.length; i++) { from.push(w.index); to.push(w.index + w[0].length); }
    t += f;
  }
  let cost = new Uint16Array(m + 1), begin = new Int32Array(m + 1), c2 = new Uint16Array(m + 1), b2 = new Int32Array(m + 1);
  for (let i = 0; i <= m; i++) cost[i] = i;
  let best = m, at = null;
  for (let j = 1; j <= t.length; j++) {
    const ch = t.charCodeAt(j - 1), free = starts.has(j);
    c2[0] = free ? 0 : Math.min(cost[0] + 1, 999); b2[0] = free ? j : begin[0];
    for (let i = 1; i <= m; i++) {
      let c = cost[i - 1] + (q.charCodeAt(i - 1) === ch ? 0 : 1), b = begin[i - 1];
      if (cost[i] + 1 < c) { c = cost[i] + 1; b = begin[i]; }
      if (c2[i - 1] + 1 < c) { c = c2[i - 1] + 1; b = b2[i - 1]; }
      c2[i] = c; b2[i] = b;
    }
    [cost, c2] = [c2, cost]; [begin, b2] = [b2, begin];
    if (cost[m] < best) { best = cost[m]; at = [begin[m], j - 1]; }
  }
  if (!at || at[0] > at[1]) return null;
  return {like: 1 - best / m, start: from[at[0]], end: to[at[1]]};
}

// How far a title reads like the line, 0 to 1. A poem often bears its first words as its title.
export function titleLike(line, title) {
  const q = words(line).map(fold).join(''), t = words(title).map(fold).join('');
  if (q.length < 2 || t.length < 2) return 0;
  if (q === t) return 1;
  if (t.startsWith(q) && q.length > 3) return .95;
  if (q.startsWith(t) && t.length > 7) return .9;
  return 0;
}

// Which pages a word stands on: pipeline/sitegen/lines.py writes the index, in small pieces sorted by word.
const base = new URL('khoj/', import.meta.url);
const get = async (url, how) => { const r = await fetch(url); if (!r.ok) throw Error(url); return r[how](); };
const kept = new Map();
function once(key, make) {
  if (!kept.has(key)) kept.set(key, make().catch(e => { kept.delete(key); throw e; }));
  return kept.get(key);
}
const map = () => once('map', () => get(new URL('pages.json', base), 'json'));
const piece = (m, i) => once(i, async () => (await get(new URL(`${m.version}/${i}.txt`, base), 'text')).split('\n'));

// को, मा, ले … are written apart in one book and joined in another.
const JOINED = /^(.{3,}?)(?:देखि|बाट|लाइ|हरु|हरुको|हरुलाइ|हरुले|सग|भरि|माथि|को|का|कि|मा|ले)$/;
async function places(m, key) {
  const stem = key.replace(JOINED, '$1'), pages = new Map();
  let i = m.starts.length - 1;
  while (i > 0 && m.starts[i] > stem) i--;
  const read = async i => {
    for (const line of await piece(m, i)) {
      const word = line.slice(0, line.indexOf(' '));
      if (word !== key && word !== stem && !(stem.length > 3 && word.startsWith(stem))) continue;
      const close = word === key ? 1 : word === stem ? .95 : .8;
      let page = 0;
      for (const step of line.slice(word.length + 1).split(',')) {
        page += parseInt(step, 16);
        const often = close + .1 * (step.split('*').length - 1);
        if (often > (pages.get(page) || 0)) pages.set(page, often);
      }
    }
  };
  await read(i);
  // Words that begin alike may run on into the next piece.
  if (stem.length > 3 && m.starts[i + 1]?.startsWith(stem)) await read(i + 1);
  return pages;
}

// The page as the reader will open it: its title and the text of the work alone.
const page = path => once(path, async () => {
  const url = new URL('authors/' + path, new URL('.', import.meta.url));
  const source = (await get(url, 'text')).replace(/<(?=\/?(?:br|p|div|h\d|li|ul|ol|table|tr|td|th|section|hr|blockquote)\b)/g, ' <');
  const doc = new DOMParser().parseFromString(source, 'text/html'), body = doc.querySelector('[data-pagefind-body]');
  body?.querySelectorAll('[data-pagefind-ignore],script,style').forEach(e => e.remove());
  return {url: url.pathname, title: doc.querySelector('h1')?.textContent.trim() || '', text: (body?.textContent || '').replace(/\s+/g, ' ').trim()};
});

const ENOUGH = .72;
// forms: for every word of the line the spellings to look up. within: only pages that begin with one of these paths.
// The answer: pages with a line like this one, the best first (like: 1 is the same but for the spelling);
// if there is none, pages on which its words stand (like: 0).
export async function find(line, {forms, within, alive}) {
  const m = await map(), size = f => fold(f[0]).length;
  const tokens = [...new Map(forms.map(f => [fold(f[0]), f])).values()].sort((a, b) => size(b) - size(a));
  // The longest words are the rarest. What stands everywhere has no pages in the index and says nothing.
  const telling = tokens.filter(f => !m.common.includes(fold(f[0]))), long = telling.filter(f => size(f) > 2);
  const chosen = (long.length > 1 ? long : telling).slice(0, 5);
  if (!chosen.length) return null;    // only words that stand everywhere: the large index knows where they stand together
  const inside = within && m.pages.map(p => within.some(w => p.startsWith(w)));
  const sums = new Map();
  let asked = 0;
  await Promise.all(chosen.map(async f => {
    const all = new Map();
    for (const found of await Promise.all([...new Set(f.map(fold))].map(key => places(m, key))))
      for (const [p, close] of found) if (!inside || inside[p]) all.set(p, Math.max(close, all.get(p) || 0));
    if (!all.size) return;
    asked++;
    const worth = Math.log(1 + m.pages.length / all.size);
    for (const [p, close] of all) { const s = sums.get(p) || {sum: 0, words: 0}; s.sum += worth * close; s.words++; sums.set(p, s); }
  }));
  // A long page holds almost any word by chance: the shorter of two is the likelier, and opens faster.
  for (const [p, s] of sums) s.sum -= .9 * Math.LN2 * m.sizes[p] / 8;
  const ranked = [...sums].sort((a, b) => b[1].sum - a[1].sum), read = [];
  const whole = ([, s]) => s.words === chosen.length && asked === chosen.length;
  // The likeliest pages first. A line of common words alone stands on many: then all that hold every word.
  const rounds = [ranked.slice(0, 4), ranked.slice(4, 14), ranked.slice(14).filter(whole).slice(0, 36)];
  for (const [i, list] of rounds.entries()) {
    if (!alive()) return null;
    await Promise.all(list.map(async entry => {
      const data = await page(m.pages[entry[0]]), hit = closest(line, data.text);
      if (hit) read.push({...data, ...hit, sum: entry[1].sum, all: whole(entry)});
    }));
    // A line of some length stands on one page; two or three words may stand on many.
    if ((i || chosen.length > 3) && read.some(r => r.like > .85)) break;
  }
  read.sort((a, b) => b.like - a.like || b.sum - a.sum);
  const like = read.filter(r => r.like >= Math.max(ENOUGH, read[0].like - .15));
  if (like.length) return like;
  // No line like it: pages that have its words, shown at the longest of them.
  return read.filter(r => r.all).map(r => ({...r, ...closest(chosen[0][0], r.text), like: 0}));
}
