import {devanagari, onChange, removeWork, savedWorks, saveWork} from './store.js';
import {offlineCopies, removeOffline, saveOffline, supported} from './offline.js';

const list = document.querySelector('#saved-works');
const empty = document.querySelector('#saved-empty');
const status = document.querySelector('#saved-status');
const root = new URL('../../', import.meta.url);
const downloads = new Map();
const say = text => { status.textContent = text; };

function action(text, title, run) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.setAttribute('aria-label', `${title}: ${text}`);
  button.addEventListener('click', run);
  return button;
}

function row(work, copy) {
  const item = document.createElement('li');
  item.dataset.path = work.path;
  const link = document.createElement('a');
  link.className = 'row-link';
  link.href = new URL(work.path, root);
  link.textContent = work.title;
  const author = document.createElement('span');
  author.className = 'work-intro';
  author.textContent = work.author || '';
  link.append(author);

  const actions = document.createElement('div');
  actions.className = 'rt-row';
  const state = document.createElement('span');
  state.className = 'rt-state';
  const pending = downloads.get(work.path);
  state.textContent = pending ? pending.text
    : copy ? `अफलाइन उपलब्ध · ${devanagari(Math.max(1, Math.round(copy.bytes / 1024)))} KB` : '';
  actions.append(state);
  if (pending) actions.append(action('डाउनलोड रोक्नुहोस्', work.title, () => pending.controller.abort()));
  else if (copy) actions.append(action('अफलाइन प्रति हटाउनुहोस्', work.title, async () => {
    await removeOffline(work.path);
    say(`“${work.title}” को अफलाइन प्रति हटाइयो।`);
    await render(work.path);
  }));
  else if (supported) actions.append(action('अफलाइन राख्नुहोस्', work.title, () => keep(work)));
  const remove = action('सूचीबाट हटाउनुहोस्', work.title, async () => {
    const next = item.nextElementSibling || item.previousElementSibling;
    downloads.get(work.path)?.controller.abort();
    if (!removeWork(work.path)) { say('सूची बदल्न सकिएन।'); return; }
    await removeOffline(work.path);
    say(`“${work.title}” सूचीबाट हटाइयो।`);
    await render(next?.dataset.path || '');
  });
  actions.append(remove);
  item.append(link, actions);
  return item;
}

async function keep(work) {
  const pending = {controller: new AbortController(), text: 'डाउनलोड हुँदैछ…'};
  const {signal} = pending.controller;
  downloads.set(work.path, pending);
  say(`“${work.title}” डाउनलोड हुँदैछ…`);
  await render(work.path);
  try {
    await saveOffline(work, {signal, progress: (done, total) => {
      if (total === 1) return;
      pending.text = `डाउनलोड हुँदैछ… ${devanagari(done)}/${devanagari(total)}`;
      const state = list.querySelector(`[data-path="${work.path}"] .rt-state`);
      if (state) state.textContent = pending.text;
    }});
    say(`“${work.title}” अफलाइन उपलब्ध भयो।`);
  } catch {
    if (!signal.aborted) say('अफलाइन राख्न सकिएन। इन्टरनेट र उपकरणको खाली ठाउँ जाँचेर फेरि प्रयास गर्नुहोस्।');
    else if (savedWorks().some(item => item.path === work.path)) say('डाउनलोड रोकियो।');
  }
  downloads.delete(work.path);
  await render();
}

let turn = 0;
/** Redraw; focusPath keeps the keyboard at a row whose button was replaced. */
async function render(focusPath) {
  const current = ++turn;
  let copies = [];
  try { copies = await offlineCopies(); } catch { /* The list works without offline storage. */ }
  if (current !== turn) return;
  let works = savedWorks();
  // A copy always stays reachable, even if the list itself was cleared.
  for (const copy of copies) if (!works.some(work => work.path === copy.path)) {
    saveWork(copy);
    works = [...works, copy];
  }
  const active = document.activeElement.closest?.('#saved-works li')?.dataset.path;
  list.replaceChildren(...works.map(work => row(work, copies.find(copy => copy.path === work.path))));
  empty.hidden = works.length > 0;
  const target = focusPath ?? active;
  if (target === undefined) return;
  const buttons = list.querySelector(`[data-path="${target}"] button`);
  (buttons || document.querySelector('main h1')).focus({preventScroll: Boolean(buttons)});
}

onChange(() => render());
render();
