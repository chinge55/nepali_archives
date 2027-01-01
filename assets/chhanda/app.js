// Drafts and analysis stay in this browser. Only static assets are fetched.
const $ = id => document.getElementById(id);
const VERSION = new URL(import.meta.url).searchParams.get('v') || '';
const versioned = path => `${path}?v=${encodeURIComponent(VERSION)}`;
const DRAFT_KEY = 'nepaliarchives:chhanda:draft:v1';
const FREE = 'muktachhanda';
const tool = $('chhanda-tool');
const notice = message => { $('notice').textContent = message; };
const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
let bootstrapAttempt = 0;
$('boot-retry').addEventListener('click', boot);

async function start() {
  // The first attempt uses the addresses the page has already asked for.
  const again = bootstrapAttempt++ ? `&attempt=${bootstrapAttempt}` : '';
  const module = name => import(versioned(`./${name}.js`) + again);
  const [{ createMetres, VOCABULARY, GANAS }, { analyse, rebaseOverrides, splitPadas, suggestWords, digits, weightName },
    { pendingWord, changedRange, transliterateEdit, inputScript }, { problemRanges, createMarks }, { beat, shape, sign, measureOf },
    { createSearch, attachChooser }, data] = await Promise.all([
    module('metres'), module('engine'), module('inline'), module('underlines'), module('beat'), module('choose'),
    fetch(versioned('metres.json') + again).then(response => { if (!response.ok) throw new Error('Metres unavailable'); return response.json(); }),
  ]);
  const METRES = createMetres(data.metres);
  const poem = $('poem'), marks = createMarks(poem, $('poem-measure'), $('poem-underlines'));
  let state = { version: 2, text: poem.value, metre: FREE, overrides: {}, finalFlexible: true, mode: 'devanagari', automatic: $('roman-mode').checked };
  let parts = [], readings = [], beats = [], active = 0, composing = false, timer, picked = -1;
  let typingEngine = null, typingLoading = false, typingAttempt = 0, dirtyRoman = null;
  let vocabulary = [...VOCABULARY], undo = [], redo = [], suggestionTimer;
  let selection = { start: poem.selectionStart, end: poem.selectionEnd };
  const metreOf = id => METRES.find(m => m.id === id), currentMetre = () => metreOf(state.metre);
  const chosenMetre = () => state.metre === FREE ? null : currentMetre();
  const romanEnabled = () => state.automatic || state.mode === 'roman';
  const clone = value => JSON.parse(JSON.stringify(value));
  const snapshot = () => ({ ...clone(state), selection: { ...selection } });

  function validProject(value) {
    if (!value || ![1, 2].includes(value.version) || typeof value.text !== 'string' || value.text.length > 500000 ||
      !METRES.some(m => m.id === value.metre) || typeof value.finalFlexible !== 'boolean' ||
      value.pending !== undefined && typeof value.pending !== 'string') throw new Error('Invalid draft');
    const overrides = {};
    if (value.overrides && typeof value.overrides === 'object' && !Array.isArray(value.overrides)) {
      for (const [key, choice] of Object.entries(value.overrides)) {
        const colon = key.indexOf(':'), pos = Number(key.slice(0, colon)), word = key.slice(colon + 1);
        if (colon > 0 && Number.isInteger(pos) && pos >= 0 && word && value.text.slice(pos, pos + word.length) === word && choice === 'drop') overrides[key] = choice;
      }
    }
    const oldPending = value.version === 1 ? (value.pending || '').slice(0, 2000) : '';
    return { version: 2, text: value.text + (oldPending ? (value.text && !/\s$/.test(value.text) ? ' ' : '') + oldPending : ''),
      metre: value.metre, overrides, finalFlexible: value.finalFlexible,
      mode: value.mode === 'roman' || oldPending ? 'roman' : 'devanagari', automatic: value.automatic === true };
  }

  const KEPT = $('draft-status').textContent;
  function save() {
    try {
      if (state.text || state.metre !== FREE) localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
      else localStorage.removeItem(DRAFT_KEY);
      $('draft-status').textContent = state.text ? 'यही यन्त्रमा सुरक्षित छ, हामीकहाँ आउँदैन।' : KEPT;
    } catch {
      $('draft-status').textContent = 'ब्राउजरमा सुरक्षित भएन। “राख्नुहोस्” बाट फाइल डाउनलोड गर्नुहोस्।';
    }
  }

  function remember() {
    undo.push(snapshot()); if (undo.length > 100) undo.shift(); redo = [];
  }
  function action(fn) { remember(); fn(); sync(); render(); save(); }
  function sync() {
    if (poem.value !== state.text) poem.value = state.text;
    $('roman-mode').checked = romanEnabled();
    $('final-flexible').checked = state.finalFlexible;
    $('undo').disabled = !undo.length; $('redo').disabled = !redo.length;
    if (typingEngine) renderRoman();
  }
  function travel(from, to) {
    if (!from.length) return;
    to.push(snapshot()); const previous = from.pop();
    state = validProject(previous); selection = previous.selection || { start: 0, end: 0 };
    dirtyRoman = null;
    sync(); poem.focus({ preventScroll: true }); poem.setSelectionRange(selection.start, selection.end); render(); reveal(); save();
    if (pendingWord(state.text, selection.start)) loadTyping();
  }
  function edited() {
    marks.clear();
    let updated = poem.value, caret = poem.selectionStart;
    const area = changedRange(state.text, updated, caret);
    const added = updated.slice(area.start, area.end);
    if (state.automatic) state.mode = inputScript(added) || state.mode;
    const needsTyping = romanEnabled() && (/[A-Za-z]/.test(added) || dirtyRoman);
    if (romanEnabled()) {
      if (typingEngine) {
        const converted = transliterateEdit(state.text, updated, caret, convertRoman);
        updated = converted.text; caret = converted.caret;
      } else if (needsTyping) dirtyRoman = { start: Math.min(dirtyRoman?.start ?? area.start, area.start),
        end: Math.max(area.end, dirtyRoman ? dirtyRoman.end + updated.length - state.text.length : area.end) };
    }
    state.overrides = rebaseOverrides(state.text, updated, state.overrides); state.text = updated;
    if (poem.value !== updated) { poem.value = updated; poem.setSelectionRange(caret, caret); }
    selection = { start: caret, end: poem.selectionEnd };
    picked = -1; notice('');
    marks.follow(updated); reveal();
    clearTimeout(timer); timer = setTimeout(() => { render(); renderRoman(); reveal(); save(); }, 75);
    $('undo').disabled = !undo.length; $('redo').disabled = !redo.length;
    if (needsTyping && !typingEngine) loadTyping();
  }
  function insert(text, startPos, endPos) {
    action(() => {
      const updated = state.text.slice(0, startPos) + text + state.text.slice(endPos);
      state.overrides = rebaseOverrides(state.text, updated, state.overrides); state.text = updated; picked = -1;
      selection = { start: startPos + text.length, end: startPos + text.length };
    });
    back();
  }

  // Back to the writing, at the place where it was left.
  function back() { poem.focus({ preventScroll: true }); poem.setSelectionRange(selection.start, selection.end); reveal(); }

  // The line being written stays above the beat, and the beat above the keyboard.
  function reveal() {
    if (document.activeElement !== poem) return;
    const view = window.visualViewport, foot = document.querySelector('.ch-foot').offsetHeight;
    const hidden = marks.caret(selection.start).bottom + 14 - ((view ? view.height + view.offsetTop : innerHeight) - foot);
    if (hidden > 0) scrollBy({ top: hidden, behavior: 'instant' });
  }

  function options(part) {
    const overrides = {};
    for (const [key, value] of Object.entries(state.overrides)) {
      const colon = key.indexOf(':'), pos = Number(key.slice(0, colon));
      if (pos >= part.start && pos < part.end) overrides[`${pos - part.start}:${key.slice(colon + 1)}`] = value;
    }
    return { overrides, finalFlexible: state.finalFlexible, pada: part.ordinal || 0 };
  }
  // Unchanged lines keep their reading: only the line being written is read again.
  let known = new Map(), knownMetre = null;
  function read(text, part, metre, writing) {
    const settings = options(part), id = JSON.stringify([text, writing, settings]);
    let entry = known.get(id);
    if (!entry) { const reading = analyse(text, metre, settings); entry = { reading, beat: beat(reading, metre, writing) }; }
    return [id, entry];
  }

  function render() {
    const metre = currentMetre(), free = metre.id === FREE;
    tool.dataset.metre = metre.id;
    tool.classList.toggle('free', free);
    chooser?.refresh();
    $('free').setAttribute('aria-pressed', String(free));
    $('pulse').hidden = free; $('guide-open').hidden = free;
    poem.placeholder = free ? 'पहिलो हरफ…' : [metre.example, metre.author && '— ' + metre.author].filter(Boolean).join('\n');
    marks.follow(state.text);
    if (openPanel === 'identify') askAgain();
    if (openPanel === 'guide') free ? togglePanel('guide') : showGuide();
    if (free) {   // Free writing: nothing is counted, marked or judged.
      parts = []; readings = []; beats = []; known.clear(); marks.clear(); toggleLook(false);
      return;
    }
    if (knownMetre !== metre) { known.clear(); knownMetre = metre; }
    parts = splitPadas(state.text);
    // After the closing । the finished line is still the one spoken of, until the next begins.
    active = parts.findIndex(p => selection.start >= p.start && (selection.start <= p.end || /^[ \t।॥|/]*$/.test(state.text.slice(p.end, selection.start))));
    if (active < 0) {
      const last = parts.at(-1), between = parts.findIndex(p => p.start > selection.start);
      const empty = { text: '', start: selection.start, end: selection.start,
        stanza: between >= 0 ? parts[between].stanza : (last?.stanza || 0) + (/\n\s*\n/.test(state.text.slice(last?.end || 0)) ? 1 : 0) };
      active = between >= 0 ? between : parts.length;
      parts.splice(active, 0, empty);
    }
    const ordinals = new Map();
    parts.forEach(p => { p.ordinal = ordinals.get(p.stanza) || 0; if (p.text) ordinals.set(p.stanza, p.ordinal + 1); });
    const pending = romanEnabled() ? pendingWord(state.text, selection.start) : null, kept = new Map();
    const decorations = [];
    readings = []; beats = [];
    parts.forEach((p, i) => {
      const at = pending ? pending.start - p.start : -1, waiting = at >= 0 && pending.end <= p.end;
      const text = waiting ? p.text.slice(0, at) + ' '.repeat(pending.end - pending.start) + p.text.slice(pending.end - p.start) : p.text;
      const writing = i === active && (waiting || selection.start <= p.end && selection.start >= p.start + p.text.trimEnd().length);
      const [id, entry] = read(text, p, metre, writing); kept.set(id, entry);
      const { reading } = entry, unread = dirtyRoman && !typingEngine && dirtyRoman.start < p.end && dirtyRoman.end > p.start;
      readings.push(reading); beats.push(entry.beat);
      p.status = waiting || unread ? 'typing' : reading.status;
      if (!p.text || p.status === 'typing' || composing) return;
      const unfinished = writing && reading.syllables.length < (reading.targetPattern.length || Infinity);
      if (p.status === 'match' || p.status === 'counted') decorations.push({ start: p.start, end: p.end, sign: '✓' });
      else if (!unfinished && ['mismatch', 'partial'].includes(p.status)) {
        decorations.push(...problemRanges(state.text, p, p.status, entry.beat.cells), { start: p.start, end: p.end, sign: '≈', off: true });
      }
    });
    known = kept;
    // A long poem is measured only around the line being written.
    const near = parts.length > 120 ? [parts[Math.max(0, active - 60)].start, parts[Math.min(parts.length - 1, active + 60)].end] : [0, Infinity];
    marks.update(state.text, decorations.filter(d => d.start >= near[0] && d.end <= near[1]));
    const { cells, say } = beats[active], typing = parts[active].status === 'typing';
    $('beat').replaceChildren(...cells.map(cell => element('i', cell.sign, cell.kind + (cell.next ? ' next' : '') + (cell.rest ? ' rest' : ''))));
    $('beat').dataset.status = parts[active].status;
    $('say').textContent = typing && !readings[active].syllables.length ? '' : say;
    renderLook();
  }

  function toggleLook(open) {
    $('look').hidden = !open; $('look-open').setAttribute('aria-expanded', String(open));
    if (!open) return;
    loadCore(); renderLook();
  }
  // The word of the pressed syllable is what the writer may want to change; otherwise the place of the cursor.
  function target() {
    const part = parts[active], syllable = beats[active].cells[picked]?.syllable;
    const word = syllable && readings[active].words.find(w => syllable.start >= w.start && syllable.start < w.end);
    if (word) return { part, word, start: word.start, end: word.end };
    const at = p => Math.max(0, Math.min(part.text.length, p - part.start));
    return { part, start: at(selection.start), end: at(selection.end) };
  }
  function renderLook() {
    if ($('look').hidden || !beats[active]) return;
    const metre = currentMetre(), reading = readings[active], { cells } = beats[active];
    $('scansion').replaceChildren(...cells.map((cell, i) => {
      const s = cell.syllable, node = element(s ? 'button' : 'span', undefined, cell.kind + (cell.rest ? ' rest' : ''));
      node.append(s ? s.text : '–', element('small', s ? sign(s.weight) + (cell.kind === 'off' && cell.expected && cell.expected !== s.weight ? ` (${sign(cell.expected)})` : '') : cell.sign));
      if (s) {
        node.type = 'button'; node.setAttribute('aria-pressed', String(i === picked));
        node.setAttribute('aria-label', `“${s.text}” ${weightName(s.weight)}`);
        node.addEventListener('click', () => { picked = picked === i ? -1 : i; renderLook(); $('scansion').children[i].focus({ preventScroll: true }); });
      }
      return node;
    }));
    const shown = cells[picked] || cells.find(c => c.kind === 'off' && c.syllable), s = shown?.syllable;
    const cut = reading.pauses.filter(p => p.wordBoundary === false).map(p => `${digits(p.position)}औँ अक्षरको यतिमा शब्द सकिएको छैन।`);
    $('syllable-detail').textContent = s ? `“${s.text}” ${weightName(s.weight)}: ${s.reasons.join(' ')}` : ['अक्षर थिच्दा त्यो किन लघु वा गुरु भयो भनेर देखिन्छ।', ...cut].join(' ');
    $('reading-choices').replaceChildren(...(reading.oversized ? [] : reading.words.filter(w => w.canDrop)).map((w, i) => {
      const label = element('label', undefined, 'ch-check'), box = element('input');
      box.type = 'checkbox'; box.checked = w.dropped;
      box.addEventListener('change', () => {
        action(() => {
          const id = `${parts[active].start + w.start}:${w.text}`;
          if (box.checked) state.overrides[id] = 'drop'; else delete state.overrides[id];
        });
        $('reading-choices').querySelectorAll('input')[i]?.focus({ preventScroll: true });
      });
      label.append(box, `“${w.text}” को अन्तिम अ नबोल्ने`); return label;
    }));
    $('final').hidden = !metre.allowFinalFlexible;
    const written = parts.filter(p => p.text), matched = written.filter(p => p.status === 'match' || p.status === 'counted').length;
    $('stanza-summary').textContent = written.length > 1 && metre.mode !== 'guided' ? `${digits(written.length)} ${metre.lineName}मध्ये ${digits(matched)} मा ${metre.mode === 'pattern' ? 'लय' : 'गणना'} मिल्यो।` : '';
    queueSuggestions();
  }
  function queueSuggestions() {
    clearTimeout(suggestionTimer);
    if (!$('look').hidden) suggestionTimer = setTimeout(renderSuggestions, 60);
  }
  // The beginning of a word may be typed in Roman too, with the same engine as the poem.
  function beginnings(typed) {
    if (!/^[a-z]+$/i.test(typed)) return typed;
    if (!typingEngine) { loadTyping(); return typed; }
    return typingEngine.candidates(typed, 5).map(c => c.d.replace(/्$/, '')).filter(d => /^[\u0900-\u097f]+$/.test(d));
  }
  function renderSuggestions() {
    if ($('look').hidden || !parts[active]) return;
    const { part, word, start: from, end } = target();
    const response = suggestWords(part.text, from, end, currentMetre(), vocabulary, beginnings($('word-prefix').value.trim()), options(part));
    document.querySelector('.ch-words label').textContent = word ? `“${word.text}” को सट्टा` : 'मिल्ने शब्द';
    $('word-choices').replaceChildren(...response.results.map(candidate => {
      const button = element('button', candidate.word); button.type = 'button'; button.title = candidate.candidate;
      button.addEventListener('click', () => insert(candidate.inserted, part.start + from, part.start + end));
      return button;
    }));
    if (!response.results.length) $('word-choices').append(element('p', word ? 'यसको सट्टा मिल्ने शब्द भेटिएन।'
      : response.needsRepair ? 'फरक परेको अक्षर थिच्दा त्यसको सट्टा मिल्ने शब्द आउँछन्।'
        : parts[active].status === 'match' ? 'पाउ पूरा भयो। अर्को हरफ सुरु गर्नुहोस्।' : 'यहाँ मिल्ने शब्द भेटिएन। सुरुको अक्षर बदलेर हेर्नुहोस्।'));
  }

  // One worker listens to the newest text; an answer to an older one is dropped.
  let worker = null, answer = null;
  function identify() {
    if (answer) { worker?.terminate(); worker = null; answer(null); }
    return new Promise((resolve, reject) => {
      const fresh = !worker;
      worker ||= new Worker(versioned('./identify-worker.js'), { type: 'module' });
      const finish = answer = value => { if (answer === finish) answer = null; resolve(value); };
      const fail = () => { worker?.terminate(); worker = null; if (answer === finish) answer = null; reject(new Error('Identification failed')); };
      worker.onerror = event => { event.preventDefault(); fail(); };
      worker.onmessage = ({ data: result }) => result.failed ? fail() : finish(result);
      worker.postMessage({ text: state.text, options: { overrides: state.overrides, finalFlexible: state.finalFlexible }, metres: fresh ? METRES : undefined });
    });
  }
  async function heard() {
    if (!state.text.trim()) return null;
    const result = await identify(), top = result && !result.mixed && result.candidates[0];
    return top && (top.confidence !== 'low' || sounds(top)) ? metreOf(top.metre) : null;
  }
  // One line is little evidence, but a long one that keeps the whole beat is hardly chance.
  function sounds(candidate) {
    return !candidate.structural && candidate.exact === candidate.total && (metreOf(candidate.metre).pattern || '').length >= 11;
  }

  let openPanel = null, asked = null, askTimer;
  function togglePanel(name) {
    openPanel = openPanel === name ? null : name;
    for (const id of ['identify', 'guide']) {
      $(id).hidden = openPanel !== id; $(id + '-open').setAttribute('aria-expanded', String(openPanel === id));
    }
    asked = null; clearTimeout(askTimer);
    if (openPanel === 'identify') askAgain(0);
    if (openPanel === 'guide') showGuide();
  }
  const question = () => JSON.stringify([state.text, state.overrides, state.finalFlexible, state.metre]);
  function askAgain(wait = 200) {
    const mine = question();
    if (mine === asked) return;
    asked = mine; clearTimeout(askTimer);
    // Written on in the meantime: the new text asks for itself, and nothing is drawn twice.
    const over = () => { if (mine === asked && mine !== question()) asked = null; return mine !== asked; };
    const status = $('identify-status'), output = $('identify-results');
    if (!state.text.trim()) { status.textContent = 'पहिले एक–दुई हरफ लेख्नुहोस्। पूरा श्लोकबाट लय चिन्न सजिलो हुन्छ।'; output.replaceChildren(); return; }
    if (!wait) status.textContent = 'सुन्दै…';
    askTimer = setTimeout(async () => {
      if (over()) return;
      try {
        const [{ showIdentification }, result] = await Promise.all([import(versioned('./identify-panel.js')), identify()]);
        if (over()) return;
        if (!result) { asked = null; askAgain(); return; }   // the list of metres listened in between
        showIdentification({ metres: METRES, ganas: GANAS, digits, element, sounds, current: currentMetre, status, output, select: choose,
          locate(from, to) {
            selection = { start: from, end: to };
            poem.focus({ preventScroll: true }); poem.setSelectionRange(from, to); render();
          } }, result, state.text);
      } catch {
        if (over()) return;
        asked = null; output.replaceChildren(); status.textContent = 'छन्द पहिचान खुल्न सकेन। बन्द गरेर फेरि खोल्नुहोस्।';
      }
    }, wait);
  }

  let guides = null;
  async function showGuide() {
    const metre = currentMetre(), panel = $('guide');
    if (panel.dataset.metre === metre.id) return;
    panel.dataset.metre = metre.id; panel.replaceChildren(element('p', 'खुल्दै…'));
    try {
      guides ||= fetch(versioned('writer-data.json')).then(response => { if (!response.ok) throw new Error('Guides unavailable'); return response.json(); });
      const guide = (await guides).metres.find(m => m.id === metre.id);
      if (panel.dataset.metre !== metre.id) return;
      const tips = element('ul'); tips.append(...guide.tips.map(tip => element('li', tip)));
      panel.replaceChildren(element('h2', guide.name), element('p', guide.description), element('p', shape(metre), 'ch-shape' + (metre.mode === 'pattern' ? ' signs' : '')), element('p', guide.structure), tips);
      if (guide.example) {
        const source = element('p'), link = element('a', [guide.author, guide.citation].filter(Boolean).join(', ')), use = element('button', 'यो नमुना लेखेर हेर्ने');
        link.href = guide.source; source.append(link); use.type = 'button'; use.id = 'use-example';
        use.addEventListener('click', () => {
          action(() => { state.text = guide.draftExample || guide.example; state.overrides = {}; selection = { start: 0, end: 0 }; });
          notice('नमुना राखियो। ↶ ले तपाईंको पाठ फर्काउँछ।');
        });
        panel.append(element('blockquote', guide.example), source, element('p', guide.exampleNote, 'ch-quiet'), use);
      }
    } catch { guides = null; delete panel.dataset.metre; panel.replaceChildren(element('p', 'खुल्न सकेन। बन्द गरेर फेरि खोल्नुहोस्।')); }
  }

  function choose(metre) {
    const id = metre?.id || FREE;
    if (id !== state.metre) action(() => { state.metre = id; picked = -1; });
    back();
  }
  let chooser = null;
  // A family's own example may follow its second pattern: the beat shown beside a line is the beat of that line.
  const shapes = new Map();
  function shapeOf(metre) {
    if (!shapes.has(metre)) shapes.set(metre, shape(metre, analyse((metre.example || '').split('\n')[0], metre).targetPattern || undefined));
    return shapes.get(metre);
  }

  $('free').addEventListener('click', () => choose(null));
  $('look-open').addEventListener('click', () => toggleLook($('look').hidden));
  $('identify-open').addEventListener('click', () => togglePanel('identify'));
  $('guide-open').addEventListener('click', () => togglePanel('guide'));
  poem.addEventListener('beforeinput', event => {
    if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
      event.preventDefault(); event.inputType === 'historyUndo' ? travel(undo, redo) : travel(redo, undo);
    } else if (!composing && !event.isComposing) remember();
  });
  poem.addEventListener('compositionstart', () => { remember(); composing = true; marks.clear(); });
  poem.addEventListener('compositionend', () => { composing = false; edited(); });
  poem.addEventListener('input', event => { if (!composing && !event.isComposing) edited(); else marks.follow(poem.value); });
  function selectionChanged() {
    if (composing || selection.start === poem.selectionStart && selection.end === poem.selectionEnd) return;
    selection = { start: poem.selectionStart, end: poem.selectionEnd }; picked = -1;
    render(); renderRoman();
  }
  for (const name of ['click', 'keyup', 'select']) poem.addEventListener(name, selectionChanged);
  // The text may have changed while the cursor was elsewhere, which moves its place to the end.
  poem.addEventListener('focus', () => {
    if (poem.selectionStart !== selection.start || poem.selectionEnd !== selection.end) poem.setSelectionRange(selection.start, selection.end);
  });
  poem.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault(); event.shiftKey ? travel(redo, undo) : travel(undo, redo);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
      event.preventDefault(); travel(redo, undo);
    }
  });
  $('undo').addEventListener('click', () => travel(undo, redo)); $('redo').addEventListener('click', () => travel(redo, undo));
  $('final-flexible').addEventListener('change', () => action(() => { state.finalFlexible = $('final-flexible').checked; }));
  $('word-prefix').addEventListener('input', queueSuggestions);
  const files = document.querySelector('.ch-file-menu');
  document.addEventListener('click', event => { if (files.open && !files.contains(event.target)) files.open = false; });
  files.addEventListener('keydown', event => { if (event.key === 'Escape') { files.open = false; files.firstElementChild.focus(); } });
  $('clear').addEventListener('click', () => {
    action(() => { Object.assign(state, { text: '', overrides: {}, automatic: true, mode: 'devanagari' }); selection = { start: 0, end: 0 }; dirtyRoman = null; });
    files.open = false;
    notice('नयाँ पाना। ↶ ले अघिल्लो पाठ फर्काउँछ।'); poem.focus();
  });
  $('copy').addEventListener('click', async () => {
    finishRoman();
    const captured = state.text;
    try { await navigator.clipboard.writeText(captured); notice('पाठ कपी भयो।'); }
    catch {
      const copyBox = element('textarea'); copyBox.value = captured; document.body.append(copyBox); copyBox.select();
      const copied = document.execCommand('copy'); copyBox.remove();
      notice(copied ? 'पाठ कपी भयो।' : 'पाठ छानेर Ctrl/⌘+C प्रयोग गर्नुहोस्।');
    }
  });
  function download(content, name, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const anchor = element('a'); anchor.href = url; anchor.download = name; document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('download-text').addEventListener('click', () => { finishRoman(); download(state.text, 'kabita.txt', 'text/plain;charset=utf-8'); });
  $('export-project').addEventListener('click', () => download(JSON.stringify(state, null, 2) + '\n', 'chhanda-draft.json', 'application/json'));
  $('import-project').addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    try {
      if (file.size > 2000000) throw new Error('Large file');
      const imported = validProject(JSON.parse(await file.text()));
      action(() => { state = imported; selection = { start: 0, end: 0 }; });
      files.open = false;
      notice('मस्यौदा खुल्यो। ↶ ले अघिल्लो पाठ फर्काउँछ।');
    } catch { notice('मस्यौदा खुलेन। यहीँबाट राखिएको JSON फाइल छान्नुहोस्। तपाईंको पाठ उस्तै छ।'); }
    event.target.value = '';
  });

  // The word list serves the fitting words and Roman typing. It is fetched for the first of the two, not before.
  const typingVersion = document.querySelector('script[data-type-v]').dataset.typeV;
  let core = null;
  function loadCore() {
    if (core) return core;
    core = fetch(`../type/lexicon-core.json?v=${typingVersion}`).then(response => {
      if (!response.ok) throw new Error('Core vocabulary unavailable');
      return response.json();
    });
    core.then(words => {
      vocabulary = [...new Set([...VOCABULARY, ...words.words.map(row => row[0])])];
      queueSuggestions();
    }).catch(() => { core = null; /* The bundled common vocabulary remains available. */ });
    return core;
  }
  function convertRoman(word, prefix) {
    return typingEngine.candidatesAt(word, prefix, prefix.length, 1)[0]?.d || word;
  }

  async function loadTyping() {
    if (typingLoading || typingEngine) return;
    typingLoading = true; $('roman-retry').hidden = true;
    $('roman-status').textContent = 'रोमनका शब्द आउँदैछन्…';
    try {
      const url = `../type/loader.js?v=${typingVersion}&attempt=${typingAttempt++}`;
      const {loadTypingEngine} = await import(url);
      const loaded = await loadTypingEngine({core: loadCore()});
      typingEngine = loaded.engine;
      tool.dataset.typingReady = 'true';
      loaded.assets.spelling.then(ok => { tool.dataset.spelling = ok ? 'ready' : 'unavailable'; });
      for (const asset of Object.values(loaded.assets)) asset.then(renderRoman);
      Promise.all(Object.values(loaded.assets)).then(() => { tool.dataset.words = 'all'; });
      $('roman-status').textContent = '';
      if (dirtyRoman && romanEnabled()) {
        const converted = transliterateEdit('', state.text, selection.start, convertRoman, { range: dirtyRoman });
        state.overrides = rebaseOverrides(state.text, converted.text, state.overrides); state.text = converted.text;
        selection = { start: converted.caret, end: converted.caret }; dirtyRoman = null;
        sync(); render(); save();
        // Setting the place takes the cursor along in some browsers: not while somebody searches for a metre.
        if (document.activeElement === poem) poem.setSelectionRange(selection.start, selection.end);
      }
      renderRoman(); queueSuggestions();
    } catch {
      $('roman-status').textContent = 'रोमनका शब्द आएनन्। नेपालीमा सिधै लेख्न सकिन्छ।'; $('roman-retry').hidden = false;
    } finally { typingLoading = false; }
  }
  function currentRoman() { return romanEnabled() ? pendingWord(state.text, selection.start) : null; }
  function finishRoman() {
    if (composing || !romanEnabled() || !typingEngine) return;
    const pending = currentRoman();
    if (!pending) return;
    const converted = transliterateEdit(state.text, state.text, selection.start, convertRoman,
      { force: true, range: { start: pending.start, end: pending.end } });
    if (converted.text !== state.text) action(() => {
      state.overrides = rebaseOverrides(state.text, converted.text, state.overrides); state.text = converted.text;
      selection = { start: converted.caret, end: converted.caret };
    });
  }
  function renderRoman() {
    const pending = typingEngine && currentRoman();
    const candidates = pending ? typingEngine.candidatesAt(pending.text, state.text, pending.start) : [];
    $('roman-choices').hidden = !candidates.length;
    $('roman-choices').replaceChildren(...candidates.map(candidate => {
      const button = element('button', candidate.d); button.type = 'button';
      button.addEventListener('mousedown', event => event.preventDefault());
      button.addEventListener('click', () => {
        const word = currentRoman();
        if (word) insert(candidate.d, word.start, word.end);
      }); return button;
    }));
  }
  $('roman-mode').addEventListener('change', () => {
    const on = $('roman-mode').checked;
    action(() => { state.automatic = on; state.mode = 'devanagari'; if (!on) dirtyRoman = null; });
    if (!on) { $('roman-status').textContent = ''; $('roman-retry').hidden = true; }
    else if (currentRoman()) loadTyping();
    renderRoman();
  });
  $('roman-retry').addEventListener('click', loadTyping);

  // On a slow connection somebody may have begun to write before this script came. After Back, or in a tab the
  // phone had put away, the browser fills the sheet itself: then it is the stored draft, with all its choices.
  const early = state.text, off = !state.automatic;
  let kept = false;
  try {
    const stored = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'), draft = stored && validProject(stored);
    if (draft && early && draft.text && draft.text !== early) {
      undo.push({ ...draft, selection: { start: draft.text.length, end: draft.text.length } });
      notice('अघिल्लो मस्यौदा पनि छ: ↶ थिच्दा फर्कन्छ।');
    } else if (draft && (!early || draft.text === early)) {
      state = draft; kept = true; selection = { start: state.text.length, end: state.text.length };
      if (state.text) $('draft-status').textContent = 'अघिल्लो मस्यौदा यहीँ छ। यही यन्त्रमा सुरक्षित रहन्छ।';
    }
  } catch { notice('अघिल्लो मस्यौदा खुल्न सकेन। लेख्न सकिन्छ; राखेको फाइल भए खोल्नुहोस्।'); }
  // Roman typing switched off in the meantime stays off, whatever the draft was written with.
  if (off) Object.assign(state, { automatic: false, mode: 'devanagari' });
  if (/[A-Za-z]/.test(early) && !kept && romanEnabled()) dirtyRoman = { start: 0, end: early.length };
  const requestedMetre = new URL(location.href).searchParams.get('metre');
  if (METRES.some(metre => metre.id === requestedMetre) && requestedMetre !== state.metre) {
    remember(); state.metre = requestedMetre;
    if (state.text) notice('अघिल्लो मस्यौदा उस्तै छ; छन्द मात्र छानिएको छ।');
  }
  if (requestedMetre !== null) {
    // A link presets this visit; later reloads respect the writer's saved choice.
    const clean = new URL(location.href); clean.searchParams.delete('metre');
    try { history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash); } catch { /* Writing still works if history is unavailable. */ }
  }
  window.addEventListener('pagehide', () => { if (composing) edited(); save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (composing) edited(); save(); } });
  const view = window.visualViewport;
  function keyboard() {
    const covered = Math.max(0, Math.round(document.documentElement.clientHeight - view.height - view.offsetTop));
    tool.style.setProperty('--keyboard', (view.scale > 1.05 ? 0 : covered) + 'px');
  }
  for (const name of view ? ['resize', 'scroll'] : []) view.addEventListener(name, keyboard);
  sync();
  chooser = attachChooser({ field: $('metre'), box: $('metres'), metres: METRES, search: createSearch(METRES, { measureOf }), shape: shapeOf, element,
    current: chosenMetre, heard, select: choose, leave: back });
  render();
  if (romanEnabled() && /[A-Za-z]/.test(state.text)) loadTyping();
  $('boot-status').textContent = '';
  tool.dataset.ready = 'true';
}

function boot() {
  $('boot-retry').hidden = true;
  start().catch(() => {
    $('boot-status').textContent = 'छन्दको साथ खुलेन। लेखेको पाठ यहीँ छ।';
    $('boot-retry').hidden = false;
  });
}
boot();
