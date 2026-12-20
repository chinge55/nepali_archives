const meta = document.querySelector('script[data-reader-work]').dataset;
const work = document.querySelector('article .work');
const passages = [...(work?.querySelectorAll(':scope > .stanza:not(.snum)') || [])]
  .filter(p => /\p{L}/u.test(p.textContent));
// Requests quote the preserved text, also while the page shows Roman Nepali.
const source = target => globalThis.NepaliRoman?.source(target) ?? (target.textContent ?? target.toString());
const types = {simple: 'सरल अर्थ', interpretation: 'भावार्थ'};
const sheet = matchMedia('(max-width: 48rem), (pointer: coarse) and (max-height: 32rem)');
const poem = ['kavita', 'balkavita', 'khandakavya', 'mahakavya'].includes(meta.genre);
const wholeLabel = poem ? 'पूरै कविताको व्याख्या' : 'पूरै कृतिको व्याख्या';

function button(className, text, label = text) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = className;
  el.textContent = text;
  el.setAttribute('aria-label', label);
  return el;
}

const whole = button('ra-whole', wholeLabel);
document.querySelector('article .page-heading').append(whole);
const action = button('ra-selection', 'अर्थ हेर्नुहोस्', 'छानिएको पाठको अर्थ हेर्नुहोस्');
const panel = document.createElement('section');
panel.className = 'ra-panel';
panel.id = 'reader-note';
panel.setAttribute('role', 'dialog');
panel.setAttribute('aria-labelledby', 'ra-heading');
panel.innerHTML = `<header><strong id="ra-heading"></strong><button type="button" aria-label="व्याख्या बन्द गर्नुहोस्">×</button></header>
<blockquote></blockquote><div class="ra-types" role="group" aria-label="व्याख्याको प्रकार"></div>
<p class="ra-answer" role="status" aria-live="polite" aria-atomic="true"></p>
<button type="button" class="ra-retry" hidden>फेरि प्रयास गर्नुहोस्</button>
<footer>${meta.endpoint ? '' : 'नमुना · '}AI-सहायित व्याख्या · मूल कृतिको अंश होइन।</footer>`;
panel.hidden = action.hidden = true;
document.body.append(action, panel);
const heading = panel.querySelector('strong');
const closeButton = panel.querySelector('header button');
const quote = panel.querySelector('blockquote');
const modes = panel.querySelector('.ra-types');
const answer = panel.querySelector('.ra-answer');
const retry = panel.querySelector('.ra-retry');
const passageButtons = [];
const visibleMargins = new Set();
let selectionRange, current, pending, frame;
// Identify this document's sheet entry without changing a literary URL or fragment.
const sheetId = Math.random().toString(36).slice(2);
let returning = false;
let previousRestoration;

function enterSheet() {
  if (!sheet.matches || returning || previousRestoration !== undefined) return;
  previousRestoration = history.scrollRestoration;
  history.scrollRestoration = 'manual';
  if (history.state?.readerSheet !== sheetId) history.pushState({...history.state, readerSheet: sheetId}, '');
}
const marks = document.createElement('div'); // Fallback for browsers without CSS Custom Highlight.
marks.className = 'ra-marks';
marks.setAttribute('aria-hidden', 'true');
document.body.append(marks);

function viewport() {
  const v = window.visualViewport;
  const left = v?.offsetLeft || 0, top = v?.offsetTop || 0;
  return {left, top, right: left + (v?.width || innerWidth), bottom: top + (v?.height || innerHeight)};
}

function anchorRect(range, trigger, view) {
  if (!range) return trigger.getBoundingClientRect();
  const rects = [...range.getClientRects()].filter(r => r.width && r.height && r.bottom > view.top && r.top < view.bottom);
  return rects.at(-1); // The selected line closest to the end of the visible range.
}

function position(el, rect, v) {
  if (el === panel && sheet.matches) {
    el.style.visibility = '';
    el.style.maxWidth = (v.right - v.left) + 'px';
    el.style.maxHeight = Math.max(1, (v.bottom - v.top) * .77) + 'px';
    el.style.left = v.left + 'px';
    el.style.top = 'auto';
    el.style.bottom = Math.max(0, innerHeight - v.bottom) + 'px';
    return;
  }
  el.style.bottom = '';
  const visible = rect && rect.bottom >= v.top && rect.top <= v.bottom;
  el.style.visibility = visible ? '' : 'hidden';
  if (!visible) return;
  const gap = el === action ? (matchMedia('(pointer: coarse)').matches ? 26 : 12) : 8;
  el.style.maxWidth = Math.max(1, v.right - v.left - 16) + 'px';
  const below = v.bottom - rect.bottom - gap - 8;
  const above = rect.top - v.top - gap - 8;
  const screenHeight = v.bottom - v.top;
  const noteHeight = Math.max(235, Math.min(440, screenHeight * .5));
  const room = Math.max(180, above, below);
  el.style.maxHeight = Math.max(1, Math.min(screenHeight - 16, noteHeight, room)) + 'px';
  const {width, height} = el.getBoundingClientRect();
  const y = below >= height || below >= above ? rect.bottom + gap : rect.top - height - gap;
  el.style.left = Math.max(v.left + 8, Math.min(rect.left, v.right - width - 8)) + 'px';
  el.style.top = Math.max(v.top + 8, Math.min(y, v.bottom - height - 8)) + 'px';
}

function layout() {
  frame = 0;
  const v = viewport();
  releasePassageButtons(v);
  if (current) {
    position(panel, anchorRect(current.range, current.trigger, v), v);
    answer.tabIndex = answer.scrollHeight > answer.clientHeight ? 0 : -1;
    if (current.range && !window.CSS?.highlights) {
      marks.replaceChildren();
      for (const r of current.range.getClientRects()) {
        if (r.bottom < v.top || r.top > v.bottom) continue;
        const mark = document.createElement('i');
        Object.assign(mark.style, {left: r.x+'px', top: r.y+'px', width: r.width+'px', height: r.height+'px'});
        marks.append(mark);
      }
    }
  } else if (!action.hidden) {
    position(action, anchorRect(selectionRange, action, v), v);
  }
}

function schedule() {
  if ((visibleMargins.size || current || !action.hidden) && !frame) frame = requestAnimationFrame(layout);
}
window.addEventListener('resize', schedule);
window.addEventListener('scroll', schedule, {passive: true});
window.visualViewport?.addEventListener('resize', schedule);
window.visualViewport?.addEventListener('scroll', schedule);
if (window.ResizeObserver) new ResizeObserver(schedule).observe(panel);

function clearNote(restoreFocus) {
  pending?.abort();
  pending = null;
  if (current) {
    current.trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) (current.range ? passageButtons[current.index] || whole : current.trigger).focus({preventScroll: true});
  }
  current = selectionRange = null;
  panel.hidden = action.hidden = true;
  window.CSS?.highlights?.delete('reader-selection');
  marks.replaceChildren();
}

function dismiss(restoreFocus) {
  clearNote(restoreFocus);
  if (!returning && history.state?.readerSheet === sheetId) {
    returning = true;
    history.back();
  }
}

window.addEventListener('popstate', () => {
  if (history.state?.readerSheet === sheetId) return;
  if (previousRestoration === undefined) return;
  history.scrollRestoration = previousRestoration;
  previousRestoration = undefined;
  if (returning) {
    // Preserve a new selection or passage made while the explicit close was navigating back.
    returning = false;
    if (current) enterSheet();
  } else {
    clearNote(true);
  }
});
sheet.addEventListener('change', () => { if (current) enterSheet(); schedule(); });

function readSelection() {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) {
    if (!current && document.activeElement !== action) { selectionRange = null; action.hidden = true; }
    return;
  }
  const range = selection.getRangeAt(0);
  if (!work?.contains(range.startContainer) || !work.contains(range.endContainer) || !range.toString().trim()) {
    if (!current) { selectionRange = null; action.hidden = true; }
    return;
  }
  if (current?.range && current.range.compareBoundaryPoints(Range.START_TO_START, range) === 0 &&
      current.range.compareBoundaryPoints(Range.END_TO_END, range) === 0) return;
  if (current) dismiss(false);
  selectionRange = range.cloneRange();
  action.hidden = false;
  layout();
}
document.addEventListener('selectionchange', readSelection);

function contextFor(index, range) {
  const p = passages[index];
  const selectedText = range ? source(range).trim() : '';
  const wholeWork = !range && !p;
  let operation = 'stanza_explanation';
  if (wholeWork) operation = 'work_analysis';
  if (range) operation = /\s/u.test(selectedText) ? 'phrase_meaning' : 'word_meaning';
  return {
    operation,
    workId: meta.readerWork, title: meta.title, author: meta.author,
    sectionId: wholeWork ? null : meta.section || null,
    passageId: p ? (meta.section || 'work') + '/p' + (index + 1) : null,
    selectedText, passageText: p ? source(p).trim() : '',
    context: wholeWork ? null : {
      before: passages[index - 1] ? source(passages[index - 1]).trim().slice(-400) : '',
      after: passages[index + 1] ? source(passages[index + 1]).trim().slice(0, 400) : '',
    },
  };
}

async function showAnswer(type, force = false) {
  if (!current || (!force && current.type === type)) return;
  current.type = type;
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  for (const b of modes.children) b.setAttribute('aria-pressed', String(b.dataset.type === type));
  if (document.activeElement === retry) closeButton.focus({preventScroll: true});
  retry.hidden = true;
  panel.dataset.state = 'loading';
  const wholeWork = current.request.operation === 'work_analysis';
  const loadingText = wholeWork ? 'पूरै कृतिको व्याख्या तयार हुँदै छ…' : 'अर्थ खुल्दै छ…';
  answer.textContent = loadingText;
  answer.scrollTop = panel.scrollTop = 0;
  schedule();
  try {
    const {explain} = await import(meta.endpoint ? './worker-service.js' : './service.js').catch(() => {
      throw Object.assign(new Error('Explanation provider unavailable'), {code: 'unavailable'});
    });
    if (controller !== pending) return;
    const result = await explain({...current.request, type}, {
      signal: controller.signal, status: answer,
      verifying(active) {
        if (controller !== pending) return;
        panel.dataset.state = active ? 'verification' : 'loading';
        if (!active) answer.textContent = loadingText;
      },
    });
    if (controller !== pending) return;
    if (typeof result?.text !== 'string' || !result.text.trim()) throw new Error('Empty explanation');
    answer.textContent = result.text;
    panel.dataset.state = 'success';
  } catch (error) {
    if (controller !== pending) return;
    const messages = {
      verification_script: 'ब्राउजरले Cloudflare जाँच लोड गर्न सकेन। challenges.cloudflare.com खुल्छ कि जाँचेर फेरि प्रयास गर्नुहोस्।',
      verification_challenge: 'ब्राउजर जाँच पूरा हुन सकेन। फेरि प्रयास गर्नुहोस्।',
      unavailable: 'व्याख्या सेवा अहिले उपलब्ध छैन। केही बेरपछि फेरि प्रयास गर्नुहोस्।',
      limit: 'व्याख्याको प्रयोग सीमा पुगेको छ। केही बेरपछि फेरि प्रयास गर्नुहोस्।',
      monthly_limit: 'यस महिनाका लागि नयाँ व्याख्याको सीमा पुगेको छ। पहिले तयार भएका व्याख्या हेर्न सकिन्छ।',
      too_large: wholeWork
        ? 'पूरै कृति एकपटकमा व्याख्या गर्न धेरै लामो छ। ' + (work
          ? 'कुनै पद्यांश वा अनुच्छेदको छेउमा रहेको व्याख्या बटन थिच्नुहोस्।'
          : 'तलको सूचीबाट खण्ड खोल्नुहोस् र चाहेको अंशको छेउमा रहेको व्याख्या बटन थिच्नुहोस्।')
        : 'यो पाठ एकपटकमा व्याख्या गर्न धेरै लामो छ। कृपया सानो अंश छान्नुहोस्।',
      stale_source: 'यस कृतिको पाठ अद्यावधिक भएको छ। पृष्ठ फेरि खोल्नुहोस्।',
      error: 'व्याख्या देखाउन सकिएन। फेरि प्रयास गर्नुहोस्।',
    };
    const code = Object.hasOwn(messages, error.code) ? error.code : 'error';
    panel.dataset.state = code;
    answer.textContent = messages[code];
    retry.hidden = ['too_large', 'stale_source', 'monthly_limit'].includes(code);
  }
  schedule();
}

function open(trigger, index, range) {
  if (current?.trigger === trigger && !range) return;
  clearNote(false);
  const request = contextFor(index, range);
  current = {trigger, index, range, request};
  enterSheet();
  const wholeWork = request.operation === 'work_analysis';
  heading.textContent = range ? 'छानिएको पाठको अर्थ' : wholeWork ? wholeLabel :
    work.classList.contains('prose') ? 'अनुच्छेदको व्याख्या' : 'पद्यांशको व्याख्या';
  const excerpt = range ? request.selectedText : wholeWork ? meta.title : request.passageText;
  quote.textContent = excerpt.length > 110 ? excerpt.slice(0, 106).replace(/\s+\S*$/u, '') + '…' : excerpt;
  modes.hidden = !!range;
  if (range && window.CSS?.highlights) CSS.highlights.set('reader-selection', new Highlight(range));
  trigger.setAttribute('aria-expanded', 'true');
  panel.hidden = false;
  showAnswer('simple');
  layout();
  closeButton.focus({preventScroll: true});
}

function register(trigger, handler) {
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.setAttribute('aria-controls', panel.id);
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('click', handler);
}
register(whole, () => open(whole, -1));
passages.forEach((p, index) => {
  const kind = work.classList.contains('prose') ? 'अनुच्छेद' : 'पद्यांश';
  const label = kind + ' ' + (index + 1).toLocaleString('ne-NP') + ' बुझ्नुहोस्';
  const icon = button('ra-passage', '', label);
  icon.title = label;
  icon.addEventListener('pointerenter', event => p.classList.toggle('ra-hover', event.pointerType !== 'touch'));
  icon.addEventListener('pointerleave', () => p.classList.remove('ra-hover'));
  // Empty of text so copying across passages preserves the original wording.
  icon.innerHTML = '<svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M3.5 3.5v13M7 5h9M7 9h7M7 13h5"/></svg>';
  const margin = document.createElement('span');
  margin.className = 'ra-margin';
  margin.append(icon);
  p.append(margin);
  passageButtons.push(icon);
  register(icon, () => open(icon, index));
});
// Each margin ends exactly where the following passage's button starts.
function sizeMargins() {
  if (!passageButtons.length) return;
  const starts = passageButtons.map(b => b.parentElement.getBoundingClientRect().top);
  const end = work.getBoundingClientRect().bottom;
  passageButtons.forEach((b, i) => {
    b.parentElement.style.height = Math.max(0, (starts[i + 1] ?? end) - starts[i]) + 'px';
  });
  schedule();
}

function releasePassageButtons(v) {
  const boundary = v.top + (v.bottom - v.top) / 3;
  const changes = [];
  for (const margin of visibleMargins) {
    const rect = margin.getBoundingClientRect();
    const b = margin.firstElementChild;
    const height = b.offsetHeight;
    // Slide the outgoing button off over the last button-height of approach.
    // offsetTop includes native stickiness and excludes our visual transform.
    const remaining = rect.bottom - boundary;
    const fraction = Math.max(0, Math.min(1, 1 - remaining / height));
    const distance = Math.max(0, rect.top + b.offsetTop + height - v.top);
    const lift = Math.ceil(fraction * distance);
    const transform = lift ? 'translateY(-' + lift + 'px)' : '';
    if (b.style.transform !== transform) changes.push([b, transform]);
  }
  for (const [b, transform] of changes) b.style.transform = transform;
}
if (passageButtons.length) {
  work.classList.add('ra-enabled');
  sizeMargins();
  if (window.ResizeObserver) new ResizeObserver(sizeMargins).observe(work);
  window.addEventListener('resize', sizeMargins);
  document.fonts.ready.then(sizeMargins);
  // The last button has no successor; its native sticky margin ends with the work.
  const margins = passageButtons.slice(0, -1).map(b => b.parentElement);
  if (window.IntersectionObserver) {
    const observer = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting) visibleMargins.add(target);
        else {
          visibleMargins.delete(target);
          target.firstElementChild.style.transform = '';
        }
      }
      schedule();
    });
    for (const margin of margins) observer.observe(margin);
  } else {
    for (const margin of margins) visibleMargins.add(margin);
    schedule();
  }
}
action.addEventListener('mousedown', event => event.preventDefault()); // Keep native selection on the action's mouse click.
register(action, () => {
  if (!selectionRange) return;
  const range = selectionRange.cloneRange();
  const start = range.startContainer;
  const p = (start.nodeType === Node.ELEMENT_NODE ? start : start.parentElement).closest('.stanza');
  open(action, passages.indexOf(p), range);
});
for (const [type, label] of Object.entries(types)) {
  const b = button('ra-type', label);
  b.dataset.type = type;
  b.addEventListener('click', () => showAnswer(type));
  modes.append(b);
}
closeButton.addEventListener('click', () => dismiss(true));
retry.addEventListener('click', () => showAnswer(current.type, true));
document.addEventListener('pointerdown', event => {
  if (current && !panel.contains(event.target) && !event.target.closest('.ra-passage, .ra-selection, .ra-whole')) dismiss(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && (current || !action.hidden)) { dismiss(true); return; }
  const focusInText = document.activeElement === document.body || work?.contains(document.activeElement);
  if (event.key === 'Tab' && !event.shiftKey && !action.hidden && focusInText) {
    event.preventDefault();
    action.focus({preventScroll: true});
  }
});
