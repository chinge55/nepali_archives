// Search and both editors use the same versioned assets. Only the typing page
// needs the English list. The poetry writer already loads the core vocabulary.
const params = new URL(import.meta.url).searchParams;
function asset(file, retryable = false) {
  const url = new URL(file, import.meta.url);
  url.searchParams.set('v', params.get('v') || '');
  if (retryable) url.searchParams.set('attempt', params.get('attempt') || '0');
  return url.href;
}

async function json(name) {
  const response = await fetch(asset(name + '.json'));
  if (!response.ok) throw new Error('Could not load ' + name);
  return response.json();
}

// Optional assets resolve independently. A missing model must not disable
// rules or dictionaries, and late dictionaries must not rewrite the draft.
function install(promise, apply) {
  return promise.then(value => { apply(value); return true; }).catch(() => false);
}

export async function loadTypingEngine({core, english = false} = {}) {
  const [{createEngine, romanize}, rules, autocorrect] = await Promise.all([
    import(asset('engine.js', true)), json('rules'), json('autocorrect').catch(() => ({})),
  ]);
  const engine = createEngine(rules, autocorrect);
  engine.setEnglishFirst(english);
  const assets = {
    core: install(core || json('lexicon-core'), engine.setLexicon),
    full: install(json('lexicon-full'), engine.setLexicon),
    supplement: install(json('lexicon-extra'), engine.setSupplement),
    spelling: install(Promise.all([import(asset('spelling.js')), json('spelling')]), ([module, data]) => {
      engine.setSpeller(module.createSpeller(data), data.sentence);
    }),
  };
  if (english) assets.english = install(json('english'), engine.setEnglish);

  // Give a paste made during startup the same context as later typing.
  // On a slow connection allow basic typing while the rest arrives.
  let timer;
  await Promise.race([Promise.all(Object.values(assets)),
    new Promise(resolve => { timer = setTimeout(resolve, 800); })]);
  clearTimeout(timer);
  return {engine, romanize, rules, assets};
}
