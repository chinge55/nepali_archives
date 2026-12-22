/* Roman → Devanagari candidate engine. Direct dictionary matches compete with
 * a small set of pronunciation variants. Unseen words use morphology, compound
 * splits and phonetic rules. A small optional window classifier proposes
 * additional spellings and can rerank low-priority guesses.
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

// ---- rule layer: bounded phonetic search ------------------------------------
const VIRAMA = '्';
const SIGNS = new Set(['ं', 'ँ']); // ं ँ attach without virama

export function ruleCandidates(word, rules, topN = 6, beam = 12, costs = null) {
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
      const emit = (length, text, cost, cons) => {
        const out = st.out + text;
        const extra = costs ? transitionCost(st.out, text, costs) : 0;
        states[i + length].push({ out, cost: st.cost + cost + extra, cons });
      };
      let matched = false;
      for (let L = Math.min(maxTok, word.length - i); L >= 1; L--) {
        const sub = word.slice(i, i + L);
        // A split like b+h pays two spelling costs. Reward the single token bh.
        const bonus = (costs ? -3 : -0.15) * (L - 1);
        const vEnt = lookup(vows, sub), cEnt = lookup(cons, sub);
        if (vEnt) {
          matched = true;
          if (sub === 'a' && i + L === word.length && st.cons) {
            // word-final 'a' after a consonant: typists who mean bare ल omit the
            // a entirely, so the ा reading wins (bhetaula -> भेटौला over भेटौल)
            emit(L, 'ा', 0.5, false);
            emit(L, '', 0.75, false);
          } else {
            for (const [ind, mat, c] of vEnt) {
              emit(L, st.cons ? mat : ind, c + bonus, false);
            }
          }
        }
        if (cEnt) {
          matched = true;
          for (const [d, c] of cEnt) {
            if (SIGNS.has(d)) {
              if (st.out) emit(L, d, c + bonus, false);
            } else {
              emit(L, (st.cons ? VIRAMA : '') + d, c + bonus, true);
              // A missing Roman schwa need not imply a conjunct.
              if (costs && st.cons) emit(L, d, c + bonus + 1.6, true);
            }
          }
        }
      }
      if (!matched) { // unknown char: literal map or pass through
        const ch = word[i].toLowerCase();
        emit(1, lits[ch] || ch, 3, false);
      }
    }
  }
  const finals = [];
  for (const st of states[word.length]) {
    finals.push({ out: st.out, cost: st.cost });
    if (st.cons) {
      const extra = costs ? transitionCost(st.out, VIRAMA, costs) : 0;
      finals.push({ out: st.out + VIRAMA, cost: st.cost + 1.5 + extra });
    }
  }
  if (costs) {
    for (const st of finals) st.cost += transitionCost(st.out, '$', costs);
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
  bata: 'बाट', lai: 'लाई', ko: 'को', ki: 'की',
  ka: 'का', le: 'ले', ma: 'मा', maa: 'मा', baata: 'बाट', laai: 'लाई',
  samma: 'सम्म', sammale: 'सम्मले', sammako: 'सम्मको', sannga: 'सँग',
  mathi: 'माथि', bhitra: 'भित्र', tira: 'तिर', dwara: 'द्वारा', dwaraa: 'द्वारा',
  anusar: 'अनुसार', anusarko: 'अनुसारको', prati: 'प्रति', bhanda: 'भन्दा',
  jasto: 'जस्तो', jastai: 'जस्तै', pachi: 'पछि', pachhi: 'पछि', paxi: 'पछि',
  batai: 'बाटै', bina: 'बिना', binako: 'बिनाको', madhye: 'मध्ये',
}).sort(([a], [b]) => b.length - a.length);

// Longer endings must precede the -cha family.
const VERB_ENDINGS = Object.entries({
  nuhos: 'नुहोस्', nuparcha: 'नुपर्छ', nuhuncha: 'नुहुन्छ', nubhayo: 'नुभयो',
  cha: 'छ', chan: 'छन्', chau: 'छौ', chu: 'छु', dai: 'दै', daina: 'दैन',
});
const BEFORE_PRONOUN = new Set(['', 'आज', 'भोलि', 'हिजो', 'अब', 'अनि', 'पनि', 'तर', 'र', 'त्यसैले', 'भने', 'मा']);

// Return the preceding word at the insertion point. An empty string marks the
// beginning of a sentence. Null (the engine API default) means no context.
export function previousWord(text, caret) {
  const prefix = text.slice(Math.max(0, caret - 128), caret).replace(/[ \t]+$/, '');
  const match = prefix.match(/([\p{L}\p{M}]+|[०-९0-9]+)$/u);
  return match ? match[1] : '';
}

// Read only text before the insertion point, including when replacing a
// selection or reopening a word. Never carry a subject into another clause.
export function sentenceHistory(text, caret) {
  const prefix = text.slice(Math.max(0, caret - 512), caret);
  const clause = prefix.split(/[।॥.!?,;:|…\n\r]/u).at(-1);
  return (clause.match(/[\p{L}\p{M}\p{N}]+/gu) || []).slice(-8);
}

// Score new characters before pruning, with the same backoff as the old
// final reranker. Center and scale the quantized costs so a shorter spelling
// does not win just by emitting fewer characters (tuned on validation words).
function transitionCost(prefix, text, costs) {
  let context = ('^^' + prefix).slice(-2);
  let sum = 0;
  for (let i = 0; i < text.length; i++) {
    const gram = context + text[i];
    context = gram.slice(1);
    const n = costs[gram] ?? (18 + (costs[context] ?? (28 + (costs[text[i]] ?? 120))));
    sum += (n - 24) / 10;
  }
  return sum;
}

// Spoken variants use the literal Roman input. Folding b and v first would
// conflate बन्यो and भन्यो. Keep both readings available through normal lookup.
const SPOKEN = new Map([
  ['तिमी', 'tmi tm'], ['तिम्रो', 'tmro'], ['तिमीलाई', 'tmlai'], ['तिमीले', 'tmle'],
  ['मेरो', 'mro'], ['हाम्रो', 'hmro'], ['अहिले', 'ailey ahiley'], ['कहिले', 'kaile kailey'],
  ['केही', 'kei kehi'], ['बाहिर', 'bahira baira'], ['भोलि', 'voli'],
  ['त्यहाँ', 'teha tyaa tehaan'], ['यही', 'yei yehi'], ['त्यही', 'tei tehi tyehi'],
  ['यति', 'yeti eti'], ['त्यति', 'teti'], ['यत्तिकै', 'yettikai yetikai ettikai'],
  ['यस्तो', 'esto yesto'], ['यस्तै', 'estai yestai'], ['त्यस्तो', 'testo'], ['त्यस्तै', 'testai'],
  ['यसरी', 'esari yesari'], ['त्यसरी', 'tesari'], ['बहिनी', 'baini bahini'],
  ['भयो', 'vyo'], ['भए', 'vaye vae'], ['भएर', 'vayera vaera'], ['भएको', 'vaeko vako'],
  ['भइसकेको', 'vaisakeko'], ['भइसक्यो', 'vaisakyo'], ['भन्दा', 'vanda vandaa'],
  ['भन', 'vana'], ['भने', 'vane vaney'], ['भन्न', 'vanna'], ['भन्यो', 'vanyo'],
  ['भनेर', 'vanera'], ['भनेको', 'vaneko'], ['भन्छ', 'vancha vanchha vanxa'],
  ['भन्छु', 'vanchu vanchhu vanxu'], ['भन्दै', 'vandai'], ['भन्नुस्', 'vannus'],
  ['छौं', 'chham cham xam'], ['थियो', 'thyo'], ['दिन', 'dina'], ['हुन', 'huna'],
  ['थाहा', 'tha thaa'], ['गाह्रो', 'garho garo gahro'], ['मात्र', 'matra'], ['सञ्चै', 'sanchai sanchhai'],
  ['आएन', 'aayena'], ['गएन', 'gayena'], ['आयौ', 'aayeu aayau'],
  ['गयौ', 'gayeu'], ['खायौ', 'khayeu khayou'], ['आऊ', 'aau'], ['खाना', 'khaana'],
].flatMap(([word, inputs]) => inputs.split(' ').map(key => [key, word])));

function spokenChoice(raw, previous) {
  const prev = previous ?? '';
  if (raw === 'jana' || raw === 'jaana') {
    if (/^(?:[०-९0-9]+|एक|दुई|तीन|चार|पाँच|छ|सात|आठ|नौ|दस|कति|केही|सबै|धेरै|जति|कुनै|अन्य|अरू|अर्को|एकै|सय|हजार)$/.test(prev)) return 'जना';
    if (prev || raw === 'jaana') return 'जान';
  }
  if ((raw === 'khana' || raw === 'khaana') && /^(खाना|भात|चिया|खाजा|दूध|रोटी|पानी|औषधि|मासु|फलफूल|कफी|जागिर)$/.test(prev)) return 'खान';
  if ((raw === 'gayo' || raw === 'gaayo') && prev === 'गीत') return 'गायो';
  if (raw === 'bhana' && (prev === 'मलाई' || prev === 'अब')) return 'भन';
  if (raw === 'kam' && /(?:भन्दा|एकदम|निकै|अलि|एकदमै|सबैभन्दा)$/.test(prev)) return 'कम';
  if (raw === 'bhai' && /^(?:|हे|ए|दाइ|दाजु|दिदी|साथी|सानो|कान्छा|ठूलो|मेरो|तेरो|तिम्रो|उनको|उसको|आफ्नो|हाम्रो|तपाईंको|एक|दुई)$/.test(prev)) return 'भाइ';
  if (raw === 'pani' && /^(?:चिसो|तातो|मनतातो|उमालेको|पिउने|धाराको|नदीको|लिटर|गिलास|शुद्ध|सफा|पर्ने|बोतल)$/.test(prev)) return 'पानी';
  if (raw === 'tala' && !/^(?:चाबी|साँचो|ढोकामा|ताल्चा)$/.test(prev)) return 'तल';
  if (raw === 'paila' && !/^(?:एक|दुई|तीन|पहिलो|अर्को)$/.test(prev)) return 'पहिला';
  if (raw === 'thiye' && (prev === 'म' || /[ेए]को$/.test(prev))) return 'थिएँ';
  if (prev === 'म' || prev === 'मैले') {
    const past = {gare:'गरेँ', gaye:'गएँ', aaye:'आएँ', bhaye:'भएँ', khaye:'खाएँ', paye:'पाएँ', dekhe:'देखेँ'};
    if (Object.hasOwn(past, raw)) return past[raw];
  }
  const determiner = raw.match(/^(tes|yes|es)(lai|ko|le|ma|ka|sanga|bata)$/);
  if (determiner) {
    const d = determiner[1] === 'tes' ? 'त्यस' : 'यस';
    return d + ({lai:'लाई', ko:'को', ka:'का', le:'ले', ma:'मा', sanga:'सँग', bata:'बाट'})[determiner[2]];
  }
  return SPOKEN.get(raw);
}

// The sparse model sees up to eight committed words to the left of the caret.
// A later subject, even one with no matching inflection, masks an earlier one.
function sentenceChoice(raw, history, data) {
  if (!history?.length || !data?.choices || !data.aliases || !data.persons ||
      !Array.isArray(data.breaks) || data.window !== 8) return;
  const key = Object.hasOwn(data.aliases, raw) ? data.aliases[raw] : raw;
  if (!Object.hasOwn(data.choices, key)) return;
  const cues = data.choices[key];
  if (cues['+' + history.at(-1)]) return cues['+' + history.at(-1)];
  let seenSubject = false;
  for (let i = history.length - 1; i >= Math.max(0, history.length - data.window); i--) {
    const word = history[i];
    if (data.breaks.includes(word)) break;
    if (!seenSubject && Object.hasOwn(data.persons, word)) {
      seenSubject = true;
      const form = cues['@' + data.persons[word]];
      if (form) return form;
    }
    if (i < history.length - 1 && cues['~' + word]) return cues['~' + word];
  }
  return cues['*'];
}

// Rerank only the backoff paths. Preserve exact aliases, English and explicit
// context. A productive suffix or two supported stems carry a stronger prior
// than the first rule spelling. Costs and priors were compared on validation.
function combine(choices, guesses, spelling) {
  if (!guesses.length || !choices.length) return choices;
  const first = choices[0];
  // A typed b can represent either ब or व. Keep the spelling of a
  // recognized stem when the predictor differs only on this choice.
  const stem = first.src === 'suffix' || first.src === 'compound';
  const ranks = new Map(choices.map(c => [c.d, c]));
  const scored = guesses.map(({d, cost}) => {
    const native = ranks.get(d);
    return {candidate: native || {d, src: 'model'}, cost};
  });
  if (!guesses.some(g => g.d === first.d)) {
    scored.push({candidate: first, cost: guesses[0].cost + 3});
  }
  const prior = first.src === 'rule' ? 0 : 2;
  for (const item of scored) {
    const {candidate} = item;
    if (spelling) {
      const d = candidate.d;
      item.cost += 0.25 * transitionCost('', d + '$', spelling) / (d.length + 1);
    }
    if (candidate === first) item.cost -= prior;
    if (candidate.src !== 'model') item.cost -= 0.5;
  }
  scored.sort((a, b) => a.cost - b.cost);
  // Keep the original first choice reachable even when the model disagrees.
  const result = new Map();
  const add = c => result.set(c.d, c);
  const best = scored[0].candidate;
  if (stem && first.d.replaceAll('व', 'ब') === best.d.replaceAll('व', 'ब')) add(first);
  add(best);
  add(first);
  for (const item of scored) add(item.candidate);
  for (const c of choices) add(c);
  return [...result.values()];
}

export function createEngine(rules, autocorrect = {}, english = null) {
  let lexicon = null, supplement = null, speller = null, sentence = null;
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

  // Rank exact spellings alongside common variants. A non-exact match
  // needs corpus support and pays a penalty in the lexicon's log-frequency
  // units. Do not change normalize(): e.g. kaha and kahan must stay distinct.
  function variants(raw, entries) {
    if (!lexicon || raw.length < 3 || raw.length > 32) {
      return entries.filter(entry => entry[1] === raw).map(entry => entry[0]);
    }
    const choices = new Map();
    const offer = (word, score) => {
      if (score > (choices.get(word) ?? -Infinity)) choices.set(word, score);
    };
    for (const [word, canonical, freq] of entries) {
      if (canonical === raw) {
        offer(word, freq);
      } else if (freq >= 7 && canonical.replace(/a(ma|ko|ka|ki|lai|le|bata|haru)$/, '$1') === raw) {
        offer(word, freq - 2);
      } else if (freq >= 7 && canonical === raw.replace(/ch(a|an|u|au)$/, 'chh$1')) {
        offer(word, freq - 3);
      }
    }
    const rewrite = (variant, pattern, penalty) => {
      if (variant === raw) return;
      for (const [word, , freq] of entriesFor(variant)) {
        if (pattern.test(word) && freq >= 5) offer(word, freq - penalty);
      }
    };
    rewrite(raw.replace(/([aiu])ye/, '$1e'), /ए/, 3);
    rewrite(raw.replace(/(au|iu)(?=ch|x|dai|so)/, '$1n'), /[ँं](?:छ|द|स)/, 1);
    rewrite(raw.replace(/a(?=ch|x|dai)/, 'an'), /[ँं](?:छ|द)/, 4);
    if (raw.length >= 4 && /(?:aha+|aya+|ai|au)$/.test(raw) && !/(?:chh?|x)au$/.test(raw)) {
      rewrite(raw + 'n', /[ँं]$/, 4);
    }
    rewrite(raw.replace(/^tim(le|lai)$/, 'timi$1'), /^तिमी/, 3);
    rewrite(raw.replace(/([ln])ey$/, '$1e'), /[लन]े$/, 3);
    return [...choices].sort((a, b) => b[1] - a[1]).map(x => x[0]);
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

  // Require an infinitive, checking doubled n before stripping नु.
  // The normalized index otherwise treats dekhinu and dekhinnu alike.
  function verbStem(roman) {
    const base = entriesFor(roman + 'nu').find(([d, canonical]) =>
      d.endsWith('नु') && canonical.endsWith('nnu') === roman.endsWith('n'));
    return base ? base[0].slice(0, -2) : '';
  }

  function verb(raw) {
    // हेरिसकेको takes a short connective vowel, unlike हेरी in isolation.
    const aux = raw.match(/^(.{2,})i((?:rah|sak|din|di[ey]|hal).*)$/);
    if (aux) {
      const right = entriesFor(aux[2])[0]?.[0];
      if (right && /^(?:रह|सक|दि|हाल)/.test(right)) {
        const stem = verbStem(aux[1]);
        if (stem.endsWith(VIRAMA)) return stem.slice(0, -1) + 'ि' + right;
        if (aux[1].endsWith('a')) {
          const causative = verbStem(aux[1] + 'u');
          if (causative.endsWith('ाउ')) return causative.slice(0, -1) + 'इ' + right;
        }
      }
    }
    const key = raw.replace(/(?:chh|x)(a[un]?|u)$/, 'ch$1');
    for (const [ending, form] of VERB_ENDINGS) {
      if (!key.endsWith(ending) || key.length < ending.length + 2) continue;
      const stem = verbStem(key.slice(0, -ending.length));
      if (!stem) continue;
      if (ending.startsWith('nu') || stem.endsWith(VIRAMA)) return stem + form;
      if (!/[ाउु]$/.test(stem)) continue;
      const join = stem.endsWith('ा') && ending.startsWith('ch') ? 'न्' : 'ँ';
      return stem + join + form;
    }
    return null;
  }

  // Consider both halves of a compound, instead of accepting the first split.
  function compounds(raw) {
    if (!lexicon || raw.length < 9 || raw.length > 30) return [];
    function parts(roman) {
      const key = normalize(roman);
      return entriesFor(roman, key).slice(0, 3).map(([d, canonical, freq]) => {
        const match = canonical === roman ? 4 : normalize(canonical) === key ? 2 : 0;
        return { d, score: Math.min(14, freq) + match };
      });
    }
    const matches = [];
    for (let i = 3; i <= raw.length - 4; i++) {
      // Avoid splitting a single vowel or aspirated consonant.
      if (/[bcdfgjkpt]h|[aeiou]{2}/.test(raw.slice(i - 1, i + 1))) continue;
      if (/^chh?(?:au|an|a|u)$/.test(raw.slice(i))) continue;
      const left = parts(raw.slice(0, i));
      if (!left.length) continue;
      const right = parts(raw.slice(i));
      for (const a of left) {
        for (const b of right) matches.push({d: a.d + b.d, score: a.score + b.score});
      }
    }
    return matches.sort((a, b) => b.score - a.score);
  }

  function candidates(buffer, topN = 5, previous = null, history = []) {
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
    if (cased === raw) {
      push(sentenceChoice(raw, history, sentence), 'sentence');
      push(spokenChoice(raw, previous), 'spoken');
    }
    // Context applies to the original spelling only: paani always means पानी.
    if (previous !== null && Object.hasOwn(supplement?.context || {}, raw)) {
      push(supplement.context[raw][previous], 'context');
    }
    if (englishFirst && ['a', 'an', 'the'].includes(previous?.toLowerCase())
        && ['man', 'sun', 'ban', 'ram', 'bus', 'run'].includes(raw)) push(cased, 'eng');
    // The locative मा remains first after nouns, e.g. घर मा.
    if (raw === 'ma' && BEFORE_PRONOUN.has(previous)) push('म', 'context');
    for (const form of surfaces.get(raw) || []) push(form, 'alias');
    push(ac[key], 'ac');
    const entries = entriesFor(raw, key);
    for (const form of variants(raw, entries)) push(form, 'lex');
    // Observed spellings precede the remaining folded aliases.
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
      if (raw.length <= 32) push(verb(raw), 'verb');
      for (const form of suffixed(raw)) push(form, 'suffix');
    }
    const canSuggest = speller && raw === cased && raw.length >= 3 && raw.length <= 24
      && !raw.includes('q') && !/(.)\1{3}/.test(raw);
    const rerank = canSuggest && ((fallback && out[0]?.src !== 'verb') ||
      out[0]?.src === 'supplement');
    // Preserve high-priority choices. Use any spare slots to offer alternatives.
    if (canSuggest && !rerank && out.length < topN && raw.length >= 4) {
      for (const {d} of speller(raw).slice(0, 2)) push(d, 'model');
    }
    if (!rerank && out.length >= topN) return out.slice(0, topN);
    // Bound the scored search to ordinary words with no direct dictionary hit.
    const scoreSpelling = fallback && supplement?.spelling && cased.length >= 3 && cased.length <= 32;
    const phonetic = scoreSpelling
      ? ruleCandidates(cased, rules, 8, 12, supplement.spelling)
      : ruleCandidates(cased, rules);
    const pairs = fallback ? compounds(raw) : [];
    // Each half contributes at most 18. Shorter words are prone to
    // accidental splits, so require stronger evidence from both halves.
    const threshold = raw.length < 12 ? 30 : 19;
    if (pairs[0]?.score >= threshold) push(pairs[0].d, 'compound');
    push(phonetic[0], 'rule');
    for (const pair of pairs.slice(0, 2)) push(pair.d, 'compound');
    for (const form of phonetic.slice(1)) push(form, 'rule');
    if (rerank) return combine(out, speller(raw), supplement?.spelling).slice(0, topN);
    return out.slice(0, topN);
  }

  // The displayed candidates and commits in both editors use this path.
  function candidatesAt(buffer, text, caret, topN = 5) {
    return candidates(buffer, topN, previousWord(text, caret), sentenceHistory(text, caret));
  }

  const setSpeller = (predict, context = null) => {
    speller = predict;
    sentence = context;
  };
  const setSupplement = data => { supplement = data; };
  const setEnglish = lst => { engSet = lst instanceof Set ? lst : new Set(lst?.words || []); };
  const setEnglishFirst = value => { englishFirst = !!value; };
  return { candidates, candidatesAt, setSpeller, setLexicon, setSupplement, setEnglish, setEnglishFirst, normalize,
    get lexiconSize() { return lexicon ? lexicon.words.length : 0; } };
}
