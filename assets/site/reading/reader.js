import {devanagari, isSaved, onChange, removeWork, saveWork} from './store.js';
import {offlineCopy, removeOffline, saveOffline, supported} from './offline.js';

const tools = document.querySelector('.reading-tools');
const {path, title, author, citation} = tools.dataset;
const work = {path, title, author};
const tool = name => tools.querySelector(`[data-tool="${name}"]`);
const status = tools.querySelector('.rt-status');
const say = text => { status.textContent = text; };
const label = (button, text) => { button.querySelector('span').textContent = text; };

/* Reading list and offline copy. A work kept offline is always on the list. */
const save = tool('save'), offline = tool('offline');
let copy = null, download = null;

function show() {
  const saved = isSaved(path);
  save.toggleAttribute('data-on', saved);
  label(save, saved ? 'सूचीबाट हटाउनुहोस्' : 'सूचीमा राख्नुहोस्');
  offline.hidden = !supported;
  offline.toggleAttribute('data-on', Boolean(copy));
  label(offline, download ? 'डाउनलोड रोक्नुहोस्' : copy ? 'अफलाइन प्रति हटाउनुहोस्' : 'अफलाइन राख्नुहोस्');
}

async function refresh() {
  try { copy = await offlineCopy(path); } catch { copy = null; }
  show();
}

const size = record => `${devanagari(record.pages)} पृष्ठ · ${devanagari(Math.max(1, Math.round(record.bytes / 1024)))} KB`;

save.addEventListener('click', async () => {
  if (!isSaved(path)) {
    say(saveWork(work) ? 'पठन सूचीमा राखियो।' : 'यस ब्राउजरमा सूची सुरक्षित गर्न सकिएन।');
  } else if (removeWork(path)) {
    const hadCopy = copy || download;
    download?.abort();
    if (hadCopy) await removeOffline(path);
    copy = null;
    say(hadCopy ? 'पठन सूची र अफलाइन प्रति दुवैबाट हटाइयो।' : 'पठन सूचीबाट हटाइयो।');
  }
  show();
});

offline.addEventListener('click', async () => {
  if (download) { download.abort(); return; }
  if (copy) {
    await removeOffline(path);
    copy = null;
    say('अफलाइन प्रति हटाइयो। कृति पठन सूचीमै छ।');
    show();
    return;
  }
  const controller = download = new AbortController();
  show();
  say('डाउनलोड हुँदैछ…');
  try {
    copy = await saveOffline(work, {signal: controller.signal, progress: (done, total) => {
      if (!controller.signal.aborted && total > 1) say(`डाउनलोड हुँदैछ… ${devanagari(done)}/${devanagari(total)}`);
    }});
    saveWork(work);
    say(`अफलाइन उपलब्ध · ${size(copy)} · PDF समावेश छैन।`);
  } catch {
    if (!controller.signal.aborted) say('अफलाइन राख्न सकिएन। इन्टरनेट र उपकरणको खाली ठाउँ जाँचेर फेरि प्रयास गर्नुहोस्।');
    else if (isSaved(path)) say('डाउनलोड रोकियो।');
  }
  download = null;
  show();
});

onChange(refresh);
refresh().then(() => { if (copy && !status.textContent) say(`अफलाइन उपलब्ध · ${size(copy)}`); });

/* Panels open in place, so they never cover the text. */
const panels = {cite: tools.querySelector('#rt-citation'), settings: tools.querySelector('#rt-settings')};

function toggle(name, open) {
  for (const [key, panel] of Object.entries(panels)) {
    if (!panel) continue;
    panel.hidden = key !== name || !open;
    tool(key).setAttribute('aria-expanded', String(!panel.hidden));
  }
}

function closePanel() {
  const name = Object.keys(panels).find(key => panels[key] && !panels[key].hidden);
  if (!name) return false;
  toggle(name, false);
  tool(name).focus({preventScroll: true});
  return true;
}
tools.querySelectorAll('.rt-close').forEach(button => button.addEventListener('click', closePanel));

/* Citation: MLA-style, built from metadata; only the access date is added here. */
const months = ['जनवरी', 'फेब्रुअरी', 'मार्च', 'अप्रिल', 'मे', 'जुन', 'जुलाई', 'अगस्ट', 'सेप्टेम्बर', 'अक्टोबर', 'नोभेम्बर', 'डिसेम्बर'];
const field = panels.cite.querySelector('textarea');

tool('cite').addEventListener('click', async () => {
  const today = new Date();
  field.value = `${citation} पहुँच मिति: ${devanagari(today.getDate())} ${months[today.getMonth()]} ${devanagari(today.getFullYear())}.`;
  toggle('cite', true);
  let copied = false;
  try {
    await navigator.clipboard.writeText(field.value);
    copied = true;
  } catch { // No clipboard API or permission: older command, then manual copying.
    field.select();
    try { copied = document.execCommand('copy'); } catch { copied = false; }
    if (copied) tool('cite').focus({preventScroll: true});
  }
  say(copied ? 'उद्धरण प्रतिलिपि भयो।' : 'आफैँ प्रतिलिपि हुन सकेन। छानिएको उद्धरण Ctrl/⌘+C थिचेर वा थिचिराखेर प्रतिलिपि गर्नुहोस्।');
});

/* Text size, line spacing and focus mode: only on pages with literary text. */
if (panels.settings) {
  const PREFERENCES = 'reading-preferences', FOCUS = 'reading-focus';
  const steps = {size: [.85, 1, 1.15, 1.3, 1.5, 1.75], spacing: [.85, 1, 1.15, 1.3]};
  const html = document.documentElement;
  const values = {size: 1, spacing: 1};

  function loadPreferences() {
    let stored = {};
    try { stored = JSON.parse(localStorage.getItem(PREFERENCES)) || {}; } catch { /* Use the defaults. */ }
    for (const name in steps) values[name] = steps[name].includes(stored[name]) ? stored[name] : 1;
  }

  function apply() {
    for (const [name, value] of Object.entries(values)) {
      if (value === 1) html.style.removeProperty('--reading-' + name);
      else html.style.setProperty('--reading-' + name, value);
      panels.settings.querySelector(`[data-value="${name}"]`).textContent = devanagari(Math.round(value * 100)) + '%';
      const at = steps[name].indexOf(value);
      // aria-disabled keeps keyboard focus on a button that reaches its limit.
      for (const button of panels.settings.querySelectorAll(`[data-adjust="${name}"]`)) {
        button.setAttribute('aria-disabled', String(!steps[name][at + Number(button.dataset.by)]));
      }
    }
    dispatchEvent(new Event('resize')); // Progress bar and passage controls re-measure.
  }

  function store() {
    try { localStorage.setItem(PREFERENCES, JSON.stringify(values)); } catch { /* Still applies to this page. */ }
    apply();
  }

  panels.settings.addEventListener('click', event => {
    const {adjust, by} = event.target.closest('button')?.dataset || {};
    if (!adjust) return;
    const next = steps[adjust][steps[adjust].indexOf(values[adjust]) + Number(by)];
    if (next) { values[adjust] = next; store(); }
  });
  tool('reset').addEventListener('click', () => {
    values.size = values.spacing = 1;
    store();
    say('अक्षर र हरफको दूरी पूर्ववत् भयो।');
  });
  tool('settings').addEventListener('click', () => toggle('settings', panels.settings.hidden));
  loadPreferences();
  apply();
  addEventListener('storage', event => {
    if (event.key === PREFERENCES || event.key === null) { loadPreferences(); apply(); }
  });

  // Focus mode lasts through the chapters opened in this tab, not future visits.
  const exit = tool('focus-exit');
  const focused = () => html.hasAttribute('data-reading-focus');
  function setFocus(on) {
    html.toggleAttribute('data-reading-focus', on);
    exit.hidden = !on;
    try { on ? sessionStorage.setItem(FOCUS, '1') : sessionStorage.removeItem(FOCUS); } catch { /* This page only. */ }
    dispatchEvent(new Event('resize'));
  }
  try { if (sessionStorage.getItem(FOCUS)) setFocus(true); } catch { /* Storage is blocked. */ }
  tool('focus').addEventListener('click', () => {
    toggle('settings', false);
    setFocus(true);
    say('फोकस मोड सुरु भयो।');
    exit.focus({preventScroll: true});
  });
  function leave() {
    setFocus(false);
    say('फोकस मोड बन्द भयो।');
    tool('settings').focus();
  }
  exit.addEventListener('click', leave);

  document.addEventListener('keydown', event => {
    if (!focused() || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (document.querySelector('.ra-panel:not([hidden])') || event.target.closest?.('input, select, textarea')) return;
    const arrow = {ArrowLeft: 'pv', ArrowRight: 'nx'}[event.key];
    if (arrow) document.querySelector(`.seqnav .${arrow}`)?.click();
  });
  // Capture: an open explanation closes first, without also leaving focus mode.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.isComposing || document.querySelector('.ra-panel:not([hidden])')) return;
    if (!closePanel() && focused()) leave();
  }, true);
} else {
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closePanel(); });
}
