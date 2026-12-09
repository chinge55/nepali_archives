/* engine.js — Roman→Devanagari POC engine (Stage 2, plan.md).
 *
 * Layers (literature_review.md §2): rule fan-out (1+2) → normalized lexicon
 * lookup + frequency rank (3) → literal pass-through (4). Bigram re-rank and
 * selection learning are Stage 4. Pure ES module, no dependencies.
 *
 * normalize() MUST stay in sync with pipeline/translit_keys.py — the Python
 * test file is the spec.
 */

// ---- normalization (port of translit_keys.normalize) ----------------------
const SUB = [
  ['ksh', 'kC'], ['chh', 'C'], ['ch', 'C'], ['gy', 'J'], ['sh', 's'],
  ['ph', 'P'], ['ee', 'i'], ['oo', 'u'],
  ['c', 'C'], ['x', 'C'], ['f', 'P'], ['z', 'j'], ['w', 'b'], ['v', 'b'], ['q', 'k'],
];
const SUB_MAP = Object.fromEntries(SUB);
const SUB_RE = new RegExp(SUB.map(([k]) => k).sort((a, b) => b.length - a.length).join('|'), 'g');

export function normalize(s) {
  s = s.toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  if (!s) return '';
  return s.split(/ +/).map(w => {
    w = w.replace(SUB_RE, m => SUB_MAP[m]);
    w = w.replace(/(.)\1+/g, '$1');
    if (w.length > 1 && w.endsWith('a')) w = w.slice(0, -1);
    return w;
  }).join(' ');
}

// ---- reverse romanizer (JS port of pipeline devanagari_slug + translit_keys
// key_romanize: chandrabindu -> n). Feeds backspace-reopen for ANY output word;
// parity with Python is asserted in test_engine.mjs. ------------------------
const R_VOW = { 'अ':'a','आ':'a','इ':'i','ई':'i','उ':'u','ऊ':'u','ऋ':'ri','ॠ':'ri',
  'ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऎ':'e','ऒ':'o','ॲ':'a','ऍ':'e','ऑ':'o' };
const R_MAT = { 'ा':'a','ि':'i','ी':'i','ु':'u','ू':'u','ृ':'ri','ॄ':'ri',
  'े':'e','ै':'ai','ो':'o','ौ':'au','ॅ':'e','ॉ':'o','ॆ':'e','ॊ':'o' };
const R_CON = { 'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng','च':'ch','छ':'chh','ज':'j',
  'झ':'jh','ञ':'ny','ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d',
  'ध':'dh','न':'n','प':'p','फ':'ph','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l',
  'व':'b','श':'sh','ष':'sh','स':'s','ह':'h','ळ':'l' };
const R_SIGN = { 'ं':'n','ँ':'n','ः':'h','ऽ':'','ॐ':'om' };
const R_DIGRAPH = [['क्ष','ksh'],['त्र','tr'],['ज्ञ','gya'],['श्र','shr'],
  ['ड़','r'],['ढ़','rh'],['फ़','f'],['ज़','z'],['य़','y'],['क़','k'],['ख़','kh'],['ग़','g']];
const R_LIT = { '।':'.','॥':'.','०':'0','१':'1','२':'2','३':'3','४':'4',
  '५':'5','६':'6','७':'7','८':'8','९':'9' };

export function romanize(word) {
  for (const [d, r] of R_DIGRAPH) word = word.split(d).join('\x00' + r + '\x01');
  const toks = [];   // {r, schwa, conj}
  let prevVirama = false;
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (ch === '\x00') {
      const j = word.indexOf('\x01', i);
      toks.push({ r: word.slice(i + 1, j), schwa: true, conj: prevVirama });
      prevVirama = false; i = j; continue;
    }
    if (ch === '\u200c' || ch === '\u200d') continue;
    if (R_CON[ch]) { toks.push({ r: R_CON[ch], schwa: true, conj: prevVirama }); prevVirama = false; continue; }
    if (R_MAT[ch]) {
      if (toks.length) { toks[toks.length - 1].r += R_MAT[ch]; toks[toks.length - 1].schwa = false; }
      else toks.push({ r: R_MAT[ch], schwa: false, conj: false });
      continue;
    }
    if (ch === '\u094d') { if (toks.length) toks[toks.length - 1].schwa = false; prevVirama = true; continue; }
    if (R_VOW[ch]) { toks.push({ r: R_VOW[ch], schwa: false, conj: false }); prevVirama = false; continue; }
    if (ch in R_SIGN) {
      if (R_SIGN[ch]) {
        const t = toks[toks.length - 1];
        if (t) {
          if (t.schwa) { t.r += 'a'; t.schwa = false; }
          t.r += R_SIGN[ch];
        } else toks.push({ r: R_SIGN[ch], schwa: false, conj: false });
      }
      continue;
    }
    if (R_LIT[ch]) { toks.push({ r: R_LIT[ch], schwa: false, conj: false }); continue; }
    if (/[a-z0-9]/i.test(ch)) toks.push({ r: ch, schwa: false, conj: false });
  }
  // word-final schwa: drop unless the final consonant follows a conjunct
  let lastReal = -1;
  for (let k = toks.length - 1; k >= 0; k--) if (toks[k].r !== '') { lastReal = k; break; }
  return toks.map((t, k) => {
    if (t.schwa && k !== lastReal) return t.r + 'a';
    if (t.schwa && k === lastReal && t.conj) return t.r + 'a';
    return t.r;
  }).join('');
}

// ---- rule layer: greedy-fanout token DP ------------------------------------
const VIRAMA = '्';
const SIGNS = new Set(['ं', 'ँ']); // ं ँ attach without virama

export function ruleCandidates(word, rules, topN = 6, beam = 12) {
  // case-aware: uppercase retroflex/sibilant hints (T->ट, D->ड, N->ण, S->ष)
  // match exact-case tokens first, then fall back to lowercase.
  const cons = rules.consonants, vows = rules.vowels, lits = rules.literals || {};
  const lookup = (table, sub) => table[sub] || table[sub.toLowerCase()];
  const maxTok = 3;
  // states[i] = [{out, cost, cons:boolean}]
  const states = Array.from({ length: word.length + 1 }, () => []);
  states[0].push({ out: '', cost: 0, cons: false });
  for (let i = 0; i < word.length; i++) {
    if (!states[i].length) continue;
    prune(states[i], beam);
    for (const st of states[i]) {
      let matched = false;
      for (let L = Math.min(maxTok, word.length - i); L >= 1; L--) {
        const sub = word.slice(i, i + L);
        const bonus = -0.15 * (L - 1);   // prefer digraph tokens over char splits (bh > b+h)
        const vEnt = lookup(vows, sub), cEnt = lookup(cons, sub);
        if (vEnt) {
          matched = true;
          if (sub === 'a' && i + L === word.length && st.cons) {
            // word-final 'a' after a consonant: typists who mean bare ल omit the
            // a entirely, so the ा reading wins (bhetaula -> भेटौला over भेटौल)
            states[i + L].push({ out: st.out + 'ा', cost: st.cost + 0.5, cons: false });
            states[i + L].push({ out: st.out, cost: st.cost + 0.75, cons: false });
          } else {
            for (const [ind, mat, c] of vEnt) {
              states[i + L].push({ out: st.out + (st.cons ? mat : ind), cost: st.cost + c + bonus, cons: false });
            }
          }
        }
        if (cEnt) {
          matched = true;
          for (const [d, c] of cEnt) {
            if (SIGNS.has(d)) {
              if (st.out) states[i + L].push({ out: st.out + d, cost: st.cost + c + bonus, cons: false });
            } else {
              states[i + L].push({ out: st.out + (st.cons ? VIRAMA : '') + d, cost: st.cost + c + bonus, cons: true });
            }
          }
        }
      }
      if (!matched) { // unknown char: literal map or pass through
        const ch = word[i].toLowerCase();
        states[i + 1].push({ out: st.out + (lits[ch] || ch), cost: st.cost + 3, cons: false });
      }
    }
  }
  const finals = [];
  for (const st of states[word.length]) {
    finals.push({ out: st.out, cost: st.cost });
    if (st.cons) finals.push({ out: st.out + VIRAMA, cost: st.cost + 1.5 }); // गर्छन् variant
  }
  prune(finals, 50);
  const seen = new Set(), out = [];
  for (const f of finals) {
    if (!seen.has(f.out)) { seen.add(f.out); out.push(f.out); }
    if (out.length >= topN) break;
  }
  return out;
}

function prune(arr, n) {
  arr.sort((a, b) => a.cost - b.cost);
  const seen = new Set();
  let w = 0;
  for (const st of arr) {
    const k = st.out + '|' + st.cons;
    if (seen.has(k)) continue;
    seen.add(k);
    arr[w++] = st;
    if (w >= n) break;
  }
  arr.length = w;
}

// Longer endings take precedence over shorter endings such as -le and -ma.
const ENDINGS = Object.entries({
  harusanga: 'हरूसँग', harubata: 'हरूबाट', harulai: 'हरूलाई', haruko: 'हरूको',
  harule: 'हरूले', haruma: 'हरूमा', haru: 'हरू', shastra: 'शास्त्र',
  shaastra: 'शास्त्र', dekhi: 'देखि', sangai: 'सँगै', sanga: 'सँग',
  samma: 'सम्म', bata: 'बाट', lai: 'लाई', ko: 'को', ki: 'की',
  ka: 'का', le: 'ले', ma: 'मा',
}).sort(([a], [b]) => b.length - a.length);

// Return the preceding word at the insertion point. An empty string marks the
// beginning of a sentence. Null (the engine API default) means no context.
export function previousWord(text, caret) {
  const prefix = text.slice(Math.max(0, caret - 128), caret).replace(/[ \t]+$/, '');
  const match = prefix.match(/([\p{L}\p{M}]+)$/u);
  return match ? match[1] : '';
}

// Combine the rule order with the average character surprisal of each form.
// Back off from a trigram to a bigram or unigram when the longer history is rare.
function spellingScore(word, costs) {
  const padded = '^^' + word + '$';
  let sum = 0;
  for (let i = 2; i < padded.length; i++) {
    const trigram = costs[padded.slice(i - 2, i + 1)];
    const bigram = costs[padded.slice(i - 1, i + 1)];
    sum += trigram ?? (18 + (bigram ?? (28 + (costs[padded[i]] ?? 120))));
  }
  return sum / (word.length + 1);
}

function rerankFallback(forms, costs) {
  const scored = forms.map((d, index) => ({
    d, score: spellingScore(d, costs) + 2 * Math.log1p(index),
  }));
  const original = scored[0];
  if (!original) return forms;
  scored.sort((a, b) => a.score - b.score);
  // Preserve the first rule choice unless the spelling evidence clears the
  // margin selected on validation. Retain it as an alternative in either case.
  const best = scored[0];
  const first = original.score - best.score >= 6 ? best : original;
  return [...new Set([first.d, best.d, original.d, ...scored.map(item => item.d)])];
}

export function createEngine(rules, autocorrect = {}, english = null) {
  let lexicon = null, supplement = null;
  const ac = autocorrect.map || {};
  const surfaces = new Map(Object.entries(autocorrect.surfaces || {}));
  const englishSurfaces = new Set(autocorrect.englishSurfaces || []);
  const acronyms = new Set(autocorrect.acronyms || []);
  let engSet = english instanceof Set ? english : new Set(english?.words || []);
  let englishFirst = true;

  function setLexicon(lx) {
    if (!lexicon || lx.words.length >= lexicon.words.length) lexicon = lx;
  }

  function entriesFor(raw, key = normalize(raw)) {
    const indices = lexicon?.keys[key];
    if (!Array.isArray(indices)) return [];
    return indices.map(i => lexicon.words[i])
      .sort((a, b) => Number(b[1] === raw) - Number(a[1] === raw));
  }

  function stems(raw) {
    const aliases = surfaces.get(raw);
    return aliases || entriesFor(raw).map(entry => entry[0]);
  }

  function suffixed(raw) {
    for (const [ending, devanagari] of ENDINGS) {
      if (!raw.endsWith(ending)) continue;
      const stem = raw.slice(0, -ending.length);
      if (stem.length < (ending.length <= 2 ? 5 : 3)) continue;
      const forms = stems(stem).slice(0, 2);
      if (forms.length) return forms.map(form => form + devanagari);
    }
    return [];
  }

  function compound(raw) {
    if (raw.length < 9 || raw.length > 30) return null;
    for (let split = 3; split <= raw.length - 4; split++) {
      const left = stems(raw.slice(0, split))[0];
      if (!left) continue;
      const right = stems(raw.slice(split))[0];
      if (right) return left + right;
    }
    return null;
  }

  function candidates(buffer, topN = 5, previous = null) {
    const cased = buffer.trim();
    if (cased && !/^[a-zA-Z]+$/.test(cased)) return [{ d: cased, src: 'lit' }];
    const raw = cased.toLowerCase();
    if (!raw) return [];
    const out = [], seen = new Set();
    const push = (d, src) => {
      if (typeof d === 'string' && d && !seen.has(d)) {
        seen.add(d);
        out.push({ d, src });
      }
    };
    const key = normalize(raw);
    if (englishFirst && (engSet.has(raw) || englishSurfaces.has(raw) || acronyms.has(cased))) {
      push(cased, 'eng');
    }
    // Context applies to the original spelling only: paani always means पानी.
    if (previous !== null && Object.hasOwn(supplement?.context || {}, raw)) {
      push(supplement.context[raw][previous], 'context');
    }
    if (englishFirst && ['a', 'an', 'the'].includes(previous?.toLowerCase())
        && ['man', 'sun', 'ban', 'ram', 'bus', 'run'].includes(raw)) push(cased, 'eng');
    if (raw === 'ma' && previous === '') push('म', 'context');
    for (const form of surfaces.get(raw) || []) push(form, 'alias');
    push(ac[key], 'ac');
    const entries = entriesFor(raw, key);
    // Preserve exact canonical hits, then prefer observed spellings to folded
    // aliases that merely share a pronunciation key.
    for (const [form, canonical] of entries) {
      if (canonical === raw) push(form, 'lex');
    }
    const attested = supplement?.surfaces?.[raw];
    if (Array.isArray(attested)) {
      for (const form of attested) push(form, 'attested');
    }
    for (const [form] of entries) push(form, 'lex');
    const background = supplement?.words[key];
    if (Array.isArray(background)) {
      for (const form of background.slice(0, 2)) push(form, 'supplement');
    }

    const fallback = out.length === 0;
    if (fallback) {
      for (const form of suffixed(raw)) push(form, 'suffix');
    }
    if (out.length >= topN) return out.slice(0, topN);
    // Bound the wider search to ordinary words with no direct dictionary hit.
    const scoreSpelling = fallback && supplement?.spelling && cased.length >= 3 && cased.length <= 32;
    const phonetic = scoreSpelling
      ? rerankFallback(ruleCandidates(cased, rules, 30, 32), supplement.spelling)
      : ruleCandidates(cased, rules);
    push(phonetic[0], 'rule');
    if (fallback) push(compound(raw), 'compound');
    for (const form of phonetic.slice(1)) push(form, 'rule');
    return out.slice(0, topN);
  }

  const setSupplement = data => { supplement = data; };
  const setEnglish = lst => { engSet = lst instanceof Set ? lst : new Set(lst?.words || []); };
  const setEnglishFirst = value => { englishFirst = !!value; };
  return { candidates, setLexicon, setSupplement, setEnglish, setEnglishFirst, normalize,
    get lexiconSize() { return lexicon ? lexicon.words.length : 0; } };
}
