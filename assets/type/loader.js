// Search and both editors use the same versioned assets. Only the typing page
// needs the English list. The poetry writer passes the core vocabulary it may already have.
// Everybody gets the same in two phases: about 110 KB to begin with, then 1.6 MB behind the writing.
const params = new URL(import.meta.url).searchParams;
function asset(file, retryable = false) {
  const url = new URL(file, import.meta.url);
  url.searchParams.set('v', params.get('v') || '');
  if (retryable) url.searchParams.set('attempt', params.get('attempt') || '0');
  return url.href;
}

async function text(name, priority = 'auto') {
  const response = await fetch(asset(name + '.json'), {priority});
  if (!response.ok) throw new Error('Could not load ' + name);
  return response.text();
}
const json = async name => JSON.parse(await text(name));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

// Unpacking a big list holds a slow phone for most of a second: it waits until the writer rests.
let typed = -Infinity;
addEventListener('input', () => { typed = performance.now(); }, true);
async function rest() { while (performance.now() - typed < 700) await pause(150); }

// Optional assets resolve independently. A missing model must not disable
// rules or dictionaries, and late dictionaries must not rewrite the draft.
function install(promise, apply) {
  return promise.then(apply).then(() => true, () => false);
}

export async function loadTypingEngine({core, english = false} = {}) {
  const [{createEngine, romanize}, rules, autocorrect] = await Promise.all([
    import(asset('engine.js', true)), json('rules'), json('autocorrect').catch(() => ({})),
  ]);
  const engine = createEngine(rules, autocorrect), moment = pause(800);
  engine.setEnglishFirst(english);

  // First what typing needs to begin, with the line to itself.
  const assets = {core: install(core || json('lexicon-core'), engine.setLexicon)};
  const begun = Promise.race([assets.core, pause(10000)]);

  // Then the rest, one after another, the smaller first: each is of use as soon as it is there.
  // A reader who has told the browser to save data keeps the common words.
  const saving = !!navigator.connection?.saveData;
  let turn = begun, early = true;
  moment.then(() => { early = false; });
  const later = (name, apply, always = false) => turn = turn.then(() => (always || !saving) && install(text(name, 'low').then(async list => {
    if (!early) await rest();
    return JSON.parse(list);
  }), apply));
  if (english) assets.english = later('english', engine.setEnglish, true);   // small, and part of what that page offers
  assets.spelling = later('spelling', async data => {
    const {createSpeller} = await import(asset('spelling.js'));
    engine.setSpeller(createSpeller(data), data.sentence);
  });
  assets.supplement = later('lexicon-extra', engine.setSupplement);
  assets.full = later('lexicon-full', engine.setLexicon);

  // Typing begins with the common words. Where everything is there within a moment, a paste made
  // during startup gets the same context as later typing.
  await begun;
  await Promise.race([Promise.all(Object.values(assets)), moment]);
  return {engine, romanize, rules, assets};
}
