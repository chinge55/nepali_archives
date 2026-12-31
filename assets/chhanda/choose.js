// Finding a metre by what a writer remembers: its name in Nepali or Roman letters, however spelled, the number of
// its syllables, a word of its line, or the beat itself.
const LATIN = Object.fromEntries(('क k ख kh ग g घ gh ङ n च c छ c ज j झ jh ञ n ट t ठ th ड d ढ dh ण n त t थ th द d ध dh न n प p फ f ब b भ bh ' +
  'म m य y र r ल l व b श sh ष sh स s ह h ि i ी i ु u ू u ृ ri े e ै i ो o ौ u ं n ँ n इ i ई i उ u ऊ u ए e ऐ i ओ o औ u ऋ ri')
  .split(' ').reduce((pairs, part, i, all) => i % 2 ? pairs : [...pairs, [part, all[i + 1]]], []));
// Written long or short, with or without the unwritten a: the same key.
const near = text => [...text.toLowerCase()].map(c => LATIN[c] ?? (/[a-z]/.test(c) ? c : '')).join('')
  .replace(/[vw]/g, 'b').replace(/z/g, 'j').replace(/ph/g, 'f').replace(/chh|ch/g, 'c').replace(/oo/g, 'u').replace(/ee/g, 'i')
  .replace(/m(?=[bp])/g, 'n').replace(/a/g, '').replace(/(.)\1+/g, '$1');
export const key = text => near(text).replace(/sh/g, 's');
const KINDS = { varnika: 'शास्त्रीय वर्णिक', matrika: 'मात्रिक शास्त्रीय', bahr: 'गजल बहर', folk: 'लोकलय लोकगीत', 'free-verse': 'गद्य कविता free verse' };
// Other names under which the catalogue's own guides speak of a metre.
const ALSO = { upajati: 'इन्द्रवज्रा उपेन्द्रवज्रा', upajati_12: 'इन्द्रवंशा वंशस्थ', jhyaure: 'मुनामदन', vir: 'आल्हा', totaka: 'त्रोटक', muktachhanda: 'स्वतन्त्र' };
const NUMBER = /^\s*([0-9०-९]+)\s*(?:अक्षर|मात्रा)?\s*$/, SIGNS = /^[ऽ।|SI\s]{2,}$/;

export function createSearch(metres, { measureOf }) {
  const index = metres.map(metre => ({ metre, near: near(metre.name), name: key(metre.name), id: key(metre.id),
    also: (ALSO[metre.id] || '').split(' ').map(key).filter(Boolean), kind: key(KINDS[metre.kind] || ''), line: key(metre.example || ''),
    counts: measureOf(metre).counts, patterns: metre.patterns || metre.sequence || (metre.pattern ? [metre.pattern] : []) }));
  return function search(query) {
    const number = NUMBER.exec(query);
    if (number) {
      const n = Number(number[1].replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d)));
      return index.filter(row => row.counts.includes(n) || row.counts.reduce((a, b) => a + b, 0) === n).map(row => row.metre);
    }
    if (SIGNS.test(query)) {
      const beat = query.replace(/\s/g, '').replace(/[ऽS]/g, 'G').replace(/[।|I]/g, 'L');
      return index.filter(row => row.patterns.some(p => p.startsWith(beat))).map(row => row.metre);
    }
    const wanted = key(query), exact = near(query);
    if (!wanted) return query.trim() ? [] : metres;
    const rank = row => row.near === exact ? -1 : row.near.startsWith(exact) ? 0 : row.name.startsWith(wanted) || row.id.startsWith(wanted) ? 1
      : wanted.length > 1 && row.also.some(name => name.startsWith(wanted)) ? 2
        : row.name.includes(wanted) || row.id.includes(wanted) ? 3
          : wanted.length > 2 && row.kind.includes(wanted) ? 4
            : wanted.length > 4 && row.line.includes(wanted) ? 5 : 9;
    return index.map(row => [rank(row), row.metre]).filter(row => row[0] < 9).sort((a, b) => a[0] - b[0]).map(row => row[1]);
  };
}

// The field in the first line of the sheet. The list lies over the sheet, scrolls inside itself, and closes again.
export function attachChooser({ field, box, metres, search, shape, element, current, heard, select, leave }) {
  const rows = element('div', undefined, 'ch-rows');
  rows.tabIndex = -1;   // a list that scrolls is a stop of the Tab key otherwise, and the cursor would vanish with it
  let shown = [], at = -1, open = false, sounding = null, opened = 0;
  function mark(next) {
    at = next;
    [...rows.children].forEach((row, i) => {
      row.classList.toggle('at', i === at);
      if (i !== at) return;
      if (row.offsetTop < rows.scrollTop) rows.scrollTop = row.offsetTop;
      else if (row.offsetTop + row.offsetHeight > rows.scrollTop + rows.clientHeight) rows.scrollTop = row.offsetTop + row.offsetHeight - rows.clientHeight;
    });
    if (at >= 0) field.setAttribute('aria-activedescendant', rows.children[at].id); else field.removeAttribute('aria-activedescendant');
  }
  function show() {
    const query = field.value === current()?.name ? '' : field.value;
    shown = search(query);
    if (!query.trim() && sounding) shown = [sounding, ...shown.filter(m => m !== sounding)];
    rows.replaceChildren(...shown.map((metre, i) => {
      const row = element('div');
      row.id = 'ch-metre-' + i; row.dataset.metre = metre.id;
      row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(metre === current()));
      row.append(element('b', metre.name), element('span', (metre.example || '').split('\n')[0], 'ch-line'), element('span', shape(metre), 'ch-shape' + (metre.mode === 'pattern' ? ' signs' : '')));
      row.addEventListener('click', () => done(metre));
      return row;
    }));
    const note = !shown.length ? 'यस्तो छन्द भेटिएन। अर्को हिज्जे वा अक्षरको सङ्ख्या लेखेर हेर्नुहोस्।'
      : query.trim() ? '' : sounding ? 'तपाईंको हरफमा पहिलोको लय सुनिन्छ।' : 'नाम वा अक्षरको सङ्ख्या लेख्नुहोस्। ऽ गुरु, । लघु।';
    box.replaceChildren(...(note ? [element('p', note)] : []), rows);
    box.hidden = false; open = true; rows.scrollTop = 0;
    field.setAttribute('aria-expanded', 'true');
    mark(query.trim() && shown.length ? 0 : -1);
    fit();
  }
  // The list takes the room there is above the keyboard. The page moves only if that is less than three rows, and
  // only as far as needed.
  function fit() {
    if (!open) return;
    rows.style.maxHeight = '';
    const view = window.visualViewport, bottom = view ? view.height + view.offsetTop : innerHeight;
    const over = () => box.getBoundingClientRect().bottom + 8 - bottom;
    const least = Math.min(rows.offsetHeight, 176);
    if (over() <= 0) return;
    if (rows.offsetHeight - over() < least) {
      rows.style.maxHeight = least + 'px';
      if (over() > 0) scrollBy({ top: Math.min(over(), field.getBoundingClientRect().top - 8), behavior: 'instant' });
    } else rows.style.maxHeight = rows.offsetHeight - over() + 'px';
  }
  function shut() {
    box.hidden = true; open = false; opened++;
    field.setAttribute('aria-expanded', 'false'); field.removeAttribute('aria-activedescendant');
    field.value = current()?.name || '';
  }
  function done(metre) { field.blur(); shut(); select(metre); }
  async function start() {
    const turn = ++opened;
    sounding = null; field.select(); show();
    const metre = await heard().catch(() => null);
    if (turn !== opened || !metre || metre === current() || field.value && field.value !== current()?.name) return;
    sounding = metre; show();
  }
  field.addEventListener('focus', start);
  // The press that opens the list also ends the selection of the name; it is selected again to be written over.
  field.addEventListener('click', () => { if (!open) start(); else if (field.value === current()?.name) field.select(); });
  field.addEventListener('input', show);
  field.addEventListener('blur', shut);
  window.visualViewport?.addEventListener('resize', fit);
  // A press inside the list, on its scrollbar too, leaves the field its cursor.
  box.addEventListener('mousedown', event => event.preventDefault());
  // A press beside the list, on nothing in particular, leads back to the line being written.
  document.addEventListener('mousedown', event => {
    if (!open || event.button || event.target === document.documentElement /* the page's scrollbar */ || box.contains(event.target)
      || event.target.closest('a, button, input, textarea, label, summary')) return;
    event.preventDefault(); shut(); leave();
  });
  field.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show();
      if (shown.length) mark(event.key === 'ArrowDown' ? (at + 1) % shown.length : (at <= 0 ? shown.length : at) - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (at >= 0) done(shown[at]); else if (!field.value.trim()) done(null); else if (open) { shut(); leave(); }
    } else if (event.key === 'Escape') { shut(); leave(); }
    else if (event.key === 'Tab' && !event.shiftKey) { event.preventDefault(); shut(); leave(); }
  });
  if (document.activeElement === field) start(); else shut();
  return { refresh() { if (!open) field.value = current()?.name || ''; } };
}
