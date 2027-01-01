/* Run against a built, served site. Set CHHANDA_TEST_URL to test the live route. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const puppeteer = require('puppeteer');
const url = process.env.CHHANDA_TEST_URL || 'http://localhost:8263/kavita-lekhan/';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
// Each worker has a browser of its own: pages of one browser wait for each other when one is in the background.
const WORKERS = Number(process.env.WORKERS || Math.min(5, os.cpus().length)), scenarios = [], failed = [];
let count = 0;
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'chhanda-browser-'));

// ONLY='cursor|words' runs the scenarios whose names match.
const test = (...scenario) => { if (new RegExp(process.env.ONLY || '').test(scenario[0])) scenarios.push(scenario); };
async function run(browser, name, fn, configure) {
  const context = await browser.createIncognitoBrowserContext();
  const page = await context.newPage(), errors = [], draftRequests = [];
  const metricLocations = new Set([url]);
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.method() !== 'GET' || request.postData()) draftRequests.push({ url: request.url(), method: request.method(), body: request.postData() || '' });
  });
  await page.evaluateOnNewDocument(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => { window.copied = text; } } });
    URL.createObjectURL = blob => { window.lastDownload = blob; return 'blob:chhanda-test'; };
    URL.revokeObjectURL = () => {};
    HTMLAnchorElement.prototype.click = function () { window.downloadName = this.download; };
  });
  const began = Date.now();
  try {
    if (configure) await configure(page);
    await page.goto(url, { waitUntil: 'networkidle0' });
    if (!name.startsWith('failed analysis')) await page.waitForSelector('#chhanda-tool[data-ready=true]');
    await fn(page, metricLocations);
    assert.deepEqual(errors, [], 'uncaught browser errors');
    for (const request of draftRequests) {
      // Identify the host's own metrics separately from editor/API requests.
      assert.equal(new URL(request.url).pathname, '/cdn-cgi/rum', 'unexpected outbound request');
      assert.equal(new URL(request.url).origin, new URL(url).origin);
      assert.equal(request.method, 'POST');
      // The browser protocol omits some unload-beacon bodies during reload.
      if (!request.body) continue;
      const metrics = JSON.parse(request.body);
      assert.ok(!['text', 'poem', 'draft', 'pending', 'input'].some(key => key in metrics), 'editor data in host beacon');
      if (metrics.location) assert.ok(metricLocations.has(metrics.location), 'draft must not enter the page URL');
      assert.doesNotMatch(request.body, /[\u0900-\u097f]|%e0%a[45]|\\u09[0-7][0-9a-f]/i, 'draft text must not leave the browser');
    }
    console.log(`PASS ${++count}: ${name} (${((Date.now() - began) / 1000).toFixed(1)} s)`);
  } finally { await context.close(); }
}
async function write(page, text) {
  await page.focus('#poem');
  await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
  await page.keyboard.sendCharacter(text); await pause(250);
}
// Word suggestions may still come in above a control: press it when it has stood in one place for a while.
const still = (page, selector) => page.waitForFunction(selector => {
  const { top } = document.querySelector(selector).getBoundingClientRect(), now = performance.now(), last = window.stood;
  if (!last || last.top !== top) window.stood = { top, since: now };
  return last?.top === top && now - last.since > 400;
}, { polling: 50 }, selector);
const text = page => page.$eval('#poem', node => node.value);
const status = page => page.$eval('#beat', node => node.dataset.status);
const say = page => page.$eval('#say', node => node.textContent);
const metre = page => page.$eval('#chhanda-tool', node => node.dataset.metre);
const marks = (page, selector) => page.$$eval(selector, nodes => nodes.length);
// As a writer does it: the field, then the row.
async function choose(page, id) {
  await page.click('#metre');
  await page.waitForSelector(`#metres [data-metre=${id}]`);
  await page.$eval(`#metres [data-metre=${id}]`, node => node.click());
  await pause(60);
}
// Roman typing arrives with the first Roman letter.
async function roman(page, spelling = '') {
  await write(page, 'a ');
  await page.waitForSelector('#chhanda-tool[data-typing-ready=true]' + spelling);
  await write(page, ' ');
}
const ready = page => page.waitForSelector('#chhanda-tool[data-ready=true]');

(async () => {
  const { CLASSICAL_METRES: METRES } = await import('../../assets/chhanda/metres.js');
  test('the page opens as an empty free sheet and asks for nothing it does not need', async page => {
    assert.equal(await page.$eval('h1', node => node.textContent), 'कविता लेखन');
    assert.equal(await page.title(), 'कविता लेखन — नेपाली अभिलेख');
    assert.equal(new URL(page.url()).pathname, '/kavita-lekhan/');
    assert.equal(await page.$eval('link[rel=canonical]', n => n.href), 'https://www.nepaliarchives.org/kavita-lekhan/');
    assert.equal(await page.$eval('header nav a.on', n => n.textContent), 'कविता लेखन');
    assert.equal(await marks(page, 'textarea'), 1);
    assert.equal(await metre(page), 'muktachhanda');
    assert.equal(await page.$eval('#free', n => n.getAttribute('aria-pressed')), 'true');
    for (const id of ['pulse', 'look', 'identify', 'guide', 'metres', 'guide-open', 'roman-choices']) assert.equal(await page.$eval('#' + id, node => node.hidden), true, id);
    const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map(r => new URL(r.name).pathname));
    assert.deepEqual(loaded.filter(name => /\/type\/|identify|writer-data|guides|catalogue/.test(name)), []);
    // The modules named in the head are the modules that run: nothing is fetched twice.
    for (const name of new Set(loaded.filter(n => n.includes('/kavita-lekhan/')))) assert.equal(loaded.filter(n => n === name).length, 1, name);
    await page.screenshot({ path: path.join(temporary, 'writer-empty.png'), fullPage: true });
  });
  test('free writing is never counted, marked or judged', async page => {
    await write(page, 'पुर्नेको जूनलाई किन पर्खेको ?\nभेट्ने उनैलाई हो क्यारे,\nनाटी');
    assert.equal(await marks(page, '#poem-underlines *'), 0);
    assert.equal(await page.$eval('#pulse', n => n.hidden), true);
    await choose(page, 'bhujanga');
    assert.equal(await page.$eval('#pulse', n => n.hidden), false);
    await page.waitForSelector('.ch-problem-underline');
    await page.click('#free'); await pause(80);
    assert.equal(await marks(page, '#poem-underlines *'), 0);
    assert.equal(await page.$eval('#pulse', n => n.hidden), true);
    assert.match(await text(page), /नाटी$/);
  });
  test('a metre is found in the sheet by name, spelling, number, beat or line', async page => {
    const total = require('../../assets/chhanda/catalogue.json').metres.length + 1;
    const rows = () => page.$$eval('#metres [role=option]', nodes => nodes.map(n => n.dataset.metre));
    await page.click('#metre');
    assert.equal((await rows()).length, total);
    assert.equal((await rows()).at(-1), 'muktachhanda');
    // The list scrolls inside itself, and part of a row shows that there is more.
    const box = await page.$eval('.ch-rows', n => ({ seen: n.clientHeight, all: n.scrollHeight, row: n.children[0].offsetHeight }));
    assert.ok(box.all > box.seen * 5, 'the list must scroll'); assert.ok(box.seen % box.row > box.row * .25, 'a cut row must show');
    const shapes = await page.$$eval('#metres [role=option]', nodes => nodes.map(n => [n.dataset.metre, n.querySelector('.ch-shape').textContent]));
    for (const [id, shape] of shapes) assert.match(shape, id === 'muktachhanda' ? /^$/ : /^[ऽ। ]{8,}$|^[०-९+ ]+ (अक्षर|मात्रा)$/, id);
    assert.equal(Object.fromEntries(shapes).shardul.replaceAll(' ', ''), 'ऽऽऽ।।ऽ।ऽ।।।ऽऽऽ।ऽऽ।ऽ');
    for (const [query, first] of [['shardul', 'shardul'], ['sardool', 'shardul'], ['शिख', 'shikharini'], ['basanta', 'vasanta'], ['19', 'shardul'], ['१९', 'shardul'],
      ['indrabajra', 'upajati'], ['ऽऽऽ।।ऽ।', 'shardul'], ['jhyaure', 'jhyaure'], ['swatantra', 'muktachhanda']]) {
      await page.$eval('#metre', n => { n.value = ''; }); await page.type('#metre', query);
      assert.equal((await rows())[0], first, query);
    }
    await page.$eval('#metre', n => { n.value = ''; }); await page.type('#metre', 'qqqzz');
    assert.deepEqual(await rows(), []);
    assert.match(await page.$eval('#metres', n => n.textContent), /भेटिएन/);
    await page.keyboard.press('Escape');
    assert.equal(await page.$eval('#metres', n => n.hidden), true);
    assert.equal(await metre(page), 'muktachhanda');
    assert.equal(await page.$eval('#metre', n => n.value), '');
    // The keyboard alone is enough, and it moves the list, not the page.
    await page.click('#metre');
    for (let i = 0; i < 9; i++) await page.keyboard.press('ArrowDown');
    const at = await page.$eval('.ch-rows .at', n => ({ id: n.dataset.metre, shown: n.offsetTop >= n.parentNode.scrollTop && n.offsetTop + n.offsetHeight <= n.parentNode.scrollTop + n.parentNode.clientHeight + 1 }));
    assert.equal(at.shown, true);
    assert.equal(await page.evaluate(() => scrollY), 0);
    await page.keyboard.press('Enter');
    assert.equal(await metre(page), at.id);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'poem');
    await page.click('#metre'); await page.keyboard.type('malini'); await page.keyboard.press('Enter');
    assert.equal(await metre(page), 'malini');
    assert.equal(await page.$eval('#metre', n => n.value), 'मालिनी');
    assert.match(await page.$eval('#poem', n => n.placeholder), /— /);
    // An emptied field means: no metre.
    await page.click('#metre'); await page.keyboard.press('Backspace'); await page.keyboard.press('Enter');
    assert.equal(await metre(page), 'muktachhanda');
  });
  // Every way out of the search leads to the very place where the writer was, in sight, and writing goes on there.
  const ways = {
    'a row': async page => { await page.keyboard.type('malini'); await pause(80); await (await page.$('#metres [role=option]')).click(); },
    Enter: async page => { await page.keyboard.type('malini'); await page.keyboard.press('Enter'); },
    Escape: page => page.keyboard.press('Escape'),
    Tab: page => page.keyboard.press('Tab'),
    'Tab after a name': async page => { await page.keyboard.type('mal'); await page.keyboard.press('Tab'); },
    'a press beside the list': async page => { const { x, y } = await page.$eval('.ch-top', n => { const r = n.getBoundingClientRect(); return { x: r.left + 3, y: r.top + 5 }; }); await page.mouse.click(x, y); },
  };
  for (const [place, lines] of [['in a line', 1], ['on a blank line', 3]]) test(`the cursor comes back from the search ${place}`, async page => {
    await page.setViewport({ width: 1000, height: 700 });
    await write(page, Array(7).fill('मेरो मन आज\nगाउँछ गीत\nसानो घर').join('\n\n'));
    for (let i = 0; i < lines; i++) await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Home');
    const place = () => page.$eval('#poem', n => ({ active: document.activeElement.id, start: n.selectionStart, end: n.selectionEnd, open: !document.querySelector('#metres').hidden }));
    const left = await place();
    assert.equal((await text(page))[left.start] === '\n', lines === 3);
    for (const [way, go] of Object.entries(ways)) {
      await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
      await page.click('#metre'); await pause(80); await go(page); await pause(120);
      assert.deepEqual(await place(), left, way);
      // No line of this text is wrapped, so its place follows from its number.
      const seen = await page.evaluate(() => {
        const n = document.querySelector('#poem'), style = getComputedStyle(n), high = parseFloat(style.lineHeight);
        const top = n.getBoundingClientRect().top + parseFloat(style.paddingTop) + (n.value.slice(0, n.selectionStart).split('\n').length - 1) * high;
        return { top, bottom: top + high, foot: document.querySelector('.ch-foot').getBoundingClientRect().top, scroll: scrollY };
      });
      assert.ok(seen.top >= 0 && seen.bottom <= seen.foot + 1, `${way}: ${JSON.stringify(seen)}`);
    }
    await page.keyboard.sendCharacter('झ'); await pause(120);
    assert.equal((await text(page))[left.start], 'झ');
  });
  test('a new line is in sight above the beat before its first letter', async page => {
    await page.setViewport({ width: 1000, height: 600 });
    await choose(page, 'malini');
    await write(page, Array(5).fill('मेरो मन आज\nगाउँछ गीत').join('\n'));
    for (const key of ['Enter', 'Enter', 'ArrowUp', 'Enter']) {
      await page.keyboard.press(key); await pause(150);
      const seen = await page.evaluate(() => {
        const n = document.querySelector('#poem'), style = getComputedStyle(n), high = parseFloat(style.lineHeight);
        return { bottom: n.getBoundingClientRect().top + parseFloat(style.paddingTop) + n.value.slice(0, n.selectionStart).split('\n').length * high,
          foot: document.querySelector('.ch-foot').getBoundingClientRect().top };
      });
      assert.ok(seen.bottom <= seen.foot + 1, `${key}: ${JSON.stringify(seen)}`);
    }
  });
  test('words that arrive during the search leave the cursor where it is', async page => {
    await page.click('#poem'); await page.keyboard.type('mero mann aja\ngauncha git');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
    await page.click('#metre'); await page.keyboard.type('mal');
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true]'); await pause(150);
    assert.deepEqual(await page.evaluate(() => [document.activeElement.id, document.querySelector('#metre').value]), ['metre', 'mal']);
    await page.keyboard.press('Tab'); await page.keyboard.sendCharacter('झ'); await pause(120);
    assert.match(await text(page), /^मेरो मन .*\n\S+झ git$/);
  }, page => page.setRequestInterception(true).then(() => page.on('request', request =>
    setTimeout(() => request.continue().catch(() => {}), /\/type\//.test(request.url()) ? 1200 : 0))));
  test('the list first offers the metre that is heard in the written line', async page => {
    await write(page, 'म सात वर्षको थिएँ, अबोध बालकै थिएँ,');
    await page.click('#metre');
    await page.waitForFunction(() => document.querySelector('#metres [role=option]').dataset.metre === 'panchachamara');
    assert.match(await page.$eval('#metres p', n => n.textContent), /सुनिन्छ/);
    assert.equal(await metre(page), 'muktachhanda');
    await page.click('#metres [role=option]');
    assert.equal(await metre(page), 'panchachamara');
    assert.equal(await status(page), 'match');
  });
  test('the beat fills as the line is written and one sentence says what comes next', async page => {
    await choose(page, 'bhujanga');
    assert.equal(await page.$$eval('#beat i', n => n.map(i => i.textContent).join('')), '।ऽऽ'.repeat(4));
    assert.equal(await say(page), '१२ अक्षर। पहिलो लघु।');
    await page.focus('#poem'); await page.keyboard.sendCharacter('नटी मेनका'); await pause(150);
    assert.equal(await say(page), 'अझै ७ अक्षर, अब गुरु।');
    assert.equal(await marks(page, '#beat .in'), 5);
    await write(page, 'नदीको किनारामा बसेको');
    // A line in progress: only the first departure is named, nothing is underlined yet.
    assert.equal(await say(page), '“मा” गुरु छ, यहाँ लघु आउँथ्यो।');
    assert.equal(await marks(page, '#beat .off'), 1);
    assert.equal(await marks(page, '#poem-underlines *'), 0);
    await write(page, 'नटी मेनका छम्छमाऊन् अगाडि');
    await page.waitForSelector('.ch-end:not(.off)');
    assert.match(await say(page), /^पाउ पूरा भयो।/);
    // The closing mark ends the line, not the word about it; a new line begins a new beat.
    await page.keyboard.sendCharacter(' ।'); await pause(150);
    assert.match(await say(page), /^पाउ पूरा भयो।/); assert.equal(await status(page), 'match');
    await page.keyboard.press('Enter'); await pause(150);
    assert.equal(await say(page), '१२ अक्षर। पहिलो लघु।'); assert.equal(await marks(page, '.ch-end:not(.off)'), 1);
  });
  test('identification is optional, local, reversible and follows the latest draft', async page => {
    const totaka = 'सुनको भव भो सुनको जलले ।\nसुन तार बजाउँछ कल्कलले ॥';
    const shardul = 'चिम्ली लोचन दीर्घकाल तपमा खोलेर वासन्तिका ।\nनाच्दी सुन्दर तालले पवनमा देखी फुलेकी लता ॥';
    await write(page, totaka);
    assert.equal(await page.$eval('#identify', el => el.hidden), true);
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
      .some(r => r.name.includes('/identify'))), false);
    const preset = await metre(page);
    await page.click('#identify-open');
    await page.waitForSelector('#identify-results [data-metre=totaka]');
    assert.equal(await metre(page), preset);
    assert.match(await page.$eval('#identify-status', el => el.textContent), /^तोटक/);
    await page.click('#identify-results > button');
    assert.equal(await metre(page), 'totaka');
    assert.equal(await text(page), totaka);
    await page.click('#undo');
    assert.equal(await metre(page), preset);
    assert.equal(await text(page), totaka);
    await write(page, shardul);
    const mixed = totaka + '\n\n' + shardul;
    await write(page, mixed);
    await page.waitForFunction(() => document.querySelector('#identify-status').textContent.includes('मिश्रित'));
    await page.setViewport({width:360, height:800});
    await page.evaluate(() => document.documentElement.setAttribute('data-theme','dark'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.click('.ch-stanza-list div button:nth-child(2)');
    assert.match(await page.$eval('#poem', el => el.value.slice(el.selectionStart, el.selectionEnd)), /^चिम्ली/);
    assert.equal(await text(page), mixed);
    await write(page, 'अझै');
    await page.waitForFunction(() => document.querySelector('#identify-status').textContent.includes('पर्याप्त'));
    assert.equal(await page.$('.ch-identification'), null);
    assert.equal(await text(page), 'अझै');
  });
  test('folk and matra evidence preserves the source and shows the division', async page => {
    const entries = await page.evaluate(async () => (await (await fetch('writer-data.json')).json()).metres);
    const divisions = {jhyaure:'५+५+६', sawai:'८+६', arya:'१२+१८ / १२+१५', vir:'१६+१५', sar:'१६+१२'};
    await page.click('#identify-open');
    for (const {id,example} of entries.filter(m => divisions[m.id])) {
      const draft = example + '\n' + example;
      await write(page,draft);
      const selector = '#identify-results > details > [data-metre="' + id + '"]';
      await page.waitForSelector(selector);
      assert((await page.$eval(selector, el => el.textContent)).includes(divisions[id]),id);
      await page.$eval(selector + ' .ch-locate', el => el.click());
      assert.equal(await text(page),draft);
      const selected = await page.$eval('#poem', el => el.value.slice(el.selectionStart,el.selectionEnd));
      assert(selected && draft.includes(selected));
    }
  });
  test('a failed detector leaves the draft and writer intact and can be retried', async page => {
    const draft = 'सुन तार बजाउँछ कल्कलले ॥';
    await write(page, draft);
    await page.click('#identify-open');
    await page.waitForFunction(() => document.querySelector('#identify-status').textContent.includes('खुल्न सकेन'));
    assert.equal(await text(page), draft);
    await page.click('#identify-open');
    assert.equal(await page.$eval('#identify', n => n.hidden), true);
    await page.click('#identify-open');
    await page.waitForSelector('#identify-results [data-metre=totaka]');
    assert.equal(await text(page), draft);
  }, page => page.evaluateOnNewDocument(() => {
    const Worker = window.Worker;
    window.Worker = function (...args) {
      window.Worker = Worker;
      throw new Error('Worker unavailable');
    };
  }));
  test('old bookmarks preserve drafts, metre presets, fragments and undo at the new URL', async (page, metricLocations) => {
    // Live hosting metrics may record these intentional bookmark destinations.
    for (const relative of ['../chhanda/?metre=malini&from=bookmark#poem', '?metre=malini&from=bookmark#poem', '?from=bookmark#poem', '../chhanda/']) {
      const location = new URL(relative, url);
      metricLocations.add(location.href);
      location.hash = ''; metricLocations.add(location.href);
    }
    const draft = 'मेरो सुरक्षित कविता';
    await write(page, draft);
    await choose(page, 'vasanta');
    await page.click('#look-open');
    await page.click('#final-flexible');
    await page.goto(new URL('../chhanda/?metre=malini&from=bookmark#poem', url).href, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(new URL(page.url()).pathname, '/kavita-lekhan/');
    assert.equal(new URL(page.url()).hash, '#poem');
    assert.equal(new URL(page.url()).search, '?from=bookmark');
    assert.equal(await text(page), draft);
    assert.equal(await metre(page), 'malini');
    assert.equal(await page.$eval('#final-flexible', n => n.checked), false);
    await page.click('#undo');
    assert.equal(await metre(page), 'vasanta');
    assert.equal(await text(page), draft);
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await text(page), draft);
    assert.equal(await metre(page), 'vasanta');
    await page.goto(new URL('../chhanda/', url).href, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(new URL(page.url()).pathname, '/kavita-lekhan/');
    assert.equal(await text(page), draft);
  });
  test('the old URL has a working redirect when JavaScript is disabled', async page => {
    await page.setJavaScriptEnabled(false);
    await page.goto(new URL('../chhanda/', url).href, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => location.pathname === '/kavita-lekhan/');
    assert.equal(await page.$eval('h1', n => n.textContent), 'कविता लेखन');
    assert.ok(await page.$('#poem'));
  });
  test('the guide and its example open only when requested, and trying it can be undone', async page => {
    await write(page, 'आफ्नो कविता');
    await choose(page, 'vasanta');
    assert.equal(await text(page), 'आफ्नो कविता');
    await page.click('#guide-open'); await page.waitForSelector('#use-example');
    assert.match(await page.$eval('#guide h2', n => n.textContent), /वसन्ततिलका/);
    assert.match(await page.$eval('#guide a', n => n.href), /\/authors\//);
    assert.equal(await text(page), 'आफ्नो कविता');
    await page.click('#use-example'); assert.equal(await status(page), 'match');
    await page.click('#undo'); assert.equal(await text(page), 'आफ्नो कविता');
    await choose(page, 'malini');
    await page.waitForFunction(() => document.querySelector('#guide h2')?.textContent.includes('मालिनी'));
    await page.click('#free'); assert.equal(await page.$eval('#guide', n => n.hidden), true);
  });
  test('a stored draft survives writing that began before the page was ready', async page => {
    await write(page, 'पहिलेको मस्यौदा');
    let hold = true; const held = [];
    await page.setRequestInterception(true);
    page.on('request', request => hold && request.url().includes('/kavita-lekhan/metres.json') ? held.push(request) : request.continue());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.type('#poem', 'नयाँ');
    hold = false; for (const request of held) await request.continue();
    await ready(page);
    assert.equal(await text(page), 'नयाँ');
    assert.match(await page.$eval('#notice', n => n.textContent), /अघिल्लो मस्यौदा/);
    await page.click('#undo'); assert.equal(await text(page), 'पहिलेको मस्यौदा');
    await page.click('#redo'); assert.equal(await text(page), 'नयाँ');
  });
  // The switch stands on the page before the script that serves it, for seconds on a slow connection.
  async function beforeReady(page, act) {
    let hold = true; const held = [];
    await page.setRequestInterception(true);
    page.on('request', request => hold && request.url().includes('/kavita-lekhan/metres.json') ? held.push(request) : request.continue());
    await page.reload({ waitUntil: 'domcontentloaded' });
    await act();
    hold = false; for (const request of held) await request.continue();
    await ready(page); await pause(300);
  }
  const switched = page => page.$eval('#roman-mode', n => n.checked);
  test('Roman conversion switched off before the page was ready stays off', async page => {
    await beforeReady(page, async () => { await page.click('#roman-mode'); await page.type('#poem', 'hello world '); });
    assert.equal(await switched(page), false);
    await page.type('#poem', 'again '); await pause(300);
    assert.equal(await text(page), 'hello world again ');
    await page.reload({ waitUntil: 'networkidle0' }); await ready(page);
    assert.equal(await text(page), 'hello world again '); assert.equal(await switched(page), false);
    // Switched on again, it serves the words that come, not those that stand there.
    await page.click('#roman-mode'); await page.focus('#poem');
    await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
    await page.keyboard.type('mero ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'hello world again मेरो ');
  });
  test('a switch pressed before the page was ready counts for the stored draft too', async page => {
    await write(page, 'पहिलेको मस्यौदा '); assert.equal(await switched(page), true);
    await beforeReady(page, () => page.click('#roman-mode'));
    assert.equal(await text(page), 'पहिलेको मस्यौदा '); assert.equal(await switched(page), false);
    await page.focus('#poem'); await page.keyboard.type('hello '); await pause(300);
    assert.equal(await text(page), 'पहिलेको मस्यौदा hello ');
  });
  // The browser fills the sheet itself after Back, and in a tab that a phone had put away.
  test('Back brings the draft with its metre, and English words stay as they were', async page => {
    await choose(page, 'malini'); await page.click('#roman-mode');
    await write(page, 'hello वन ');
    await page.goto(new URL('../about.html', url).href, { waitUntil: 'load' });
    await page.goBack({ waitUntil: 'networkidle0' }); await ready(page); await pause(300);
    assert.equal(await text(page), 'hello वन ');
    assert.equal(await metre(page), 'malini');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), false);
  });
  test('a new draft detects Roman typing and keeps Devanagari input unchanged', async page => {
    assert.equal(await page.$eval('#roman-mode', n => n.checked), true);
    await page.type('#poem', 'mero naam ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो नाम ');
    await page.keyboard.sendCharacter('कविता '); await pause(200);
    assert.equal(await text(page), 'मेरो नाम कविता ');
    await page.keyboard.type('ho ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो नाम कविता हो ');
  });
  test('switching Roman conversion off keeps English words and survives reload', async page => {
    await page.type('#poem', 'hello'); await pause(200);
    assert.equal(await page.$eval('#roman-mode', n => n.checked), true);
    await page.click('#roman-mode');
    assert.equal(await text(page), 'hello');
    await page.type('#poem', ' world '); await pause(200);
    assert.equal(await text(page), 'hello world ');
    await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await text(page), 'hello world ');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), false);
    await page.focus('#poem'); await page.keyboard.press('End'); await page.keyboard.type('mero '); await pause(200);
    assert.equal(await text(page), 'hello world mero ');
  });
  const isRules = request => new URL(request.url()).pathname.endsWith('/type/rules.json');
  async function holdRules(page) {
    await page.setRequestInterception(true);
    page.on('request', request => { if (!isRules(request)) return request.continue(); });
  }
  test('automatic detection waits for word completion while typing rules load', async page => {
    const pending = page.waitForRequest(isRules);
    await page.type('#poem', 'mero');
    const rules = await pending;
    assert.equal(await text(page), 'mero');
    await rules.continue(); await page.waitForSelector('#chhanda-tool[data-typing-ready=true]'); await pause(100);
    assert.equal(await text(page), 'mero');
    await page.keyboard.type(' '); await pause(200);
    assert.equal(await text(page), 'मेरो ');
  }, holdRules);
  test('pasted mixed scripts convert without losing the Nepali text', async page => {
    await write(page, 'mero नाम ho कविता ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो नाम हो कविता ');
  });
  test('soft problem underlines preserve writing and clear after correction or during composition', async page => {
    await choose(page, 'bhujanga');
    const good = 'नटी मेनका छम्छमाउन् अगाडि';
    const bad = good.replace('नटी', 'नाटी');
    await write(page, bad);
    await page.waitForSelector('.ch-problem-underline');
    const before = await page.$eval('#poem', n => [n.selectionStart, n.selectionEnd, n.value]);
    assert.equal(await page.$eval('.ch-problem-underline', n => n.dataset.start), '0');
    assert.equal(await page.$eval('.ch-problem-underline', n => n.dataset.end), '2');
    assert.equal(await page.$eval('#poem-underlines', n => getComputedStyle(n).pointerEvents), 'none');
    assert.equal(await page.$eval('#look', n => n.hidden), true);
    assert.equal(await say(page), '“ना” गुरु छ, यहाँ लघु आउँथ्यो। बाँकी लय मिल्यो।');
    await pause(150);
    assert.deepEqual(await page.$eval('#poem', n => [n.selectionStart, n.selectionEnd, n.value]), before);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'poem');
    await page.screenshot({ path: path.join(temporary, 'soft-underlines.png'), fullPage: true });
    await page.$eval('#poem', n => n.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })));
    assert.equal(await page.$$('.ch-problem-underline').then(nodes => nodes.length), 0);
    await page.$eval('#poem', n => n.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    await page.waitForSelector('.ch-problem-underline');
    await write(page, good); assert.equal(await page.$$('.ch-problem-underline').then(nodes => nodes.length), 0);
    await write(page, 'नटी'); assert.equal(await page.$$('.ch-problem-underline').then(nodes => nodes.length), 0);
    await page.keyboard.press('Enter'); await page.waitForSelector('.ch-problem-underline');
    assert.equal(await text(page), 'नटी\n');
  });
  test('the sheet grows with a long poem and its marks stay on their lines on a narrow screen', async page => {
    await page.setViewport({ width: 390, height: 844 });
    await choose(page, 'bhujanga');
    const bad = 'नाटी मेनका छम्छमाउन् अगाडि मनको कविता सुन्दर हिमालको सम्झनामा';
    const poem = Array(12).fill(bad).join('\n');
    await write(page, poem);
    await page.waitForSelector('.ch-problem-underline[data-start="0"]'); await pause(100);
    assert.ok(await page.$eval('#poem', n => n.scrollHeight <= n.clientHeight + 1), 'the text must never scroll inside the sheet');
    const start = (bad.length + 1) * 11;
    const place = await page.evaluate(at => {
      const range = document.createRange(), node = document.querySelector('#poem-measure').firstChild;
      range.setStart(node, at); range.setEnd(node, at + 2);
      const line = range.getBoundingClientRect(), mark = document.querySelector(`.ch-problem-underline[data-start="${at}"]`).getBoundingClientRect();
      return { apart: Math.abs(line.left - mark.left) + Math.abs(line.bottom - 3 - mark.top), copy: document.querySelector('#poem-measure').offsetHeight - document.querySelector('#poem').offsetHeight,
        caret: line.bottom, foot: document.querySelector('.ch-foot').getBoundingClientRect().toJSON() };
    }, start);
    assert.ok(place.apart < 1, 'the mark must stand under its syllable'); assert.equal(place.copy, 0);
    assert.ok(place.caret <= place.foot.top, 'the line being written must not hide behind the beat: ' + JSON.stringify(place));
    assert.ok(place.foot.bottom <= 845 && place.foot.top > 600, 'the beat must stay in sight');
    assert.equal(await text(page), poem);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await pause(300);
    await page.screenshot({ path: path.join(temporary, 'long-poem-mobile.png'), fullPage: true });
  });
  test('fitting words continue a line or replace the word that departs', async page => {
    await choose(page, 'bhujanga');
    await write(page, 'नटी ');
    await page.click('#look-open');
    assert.equal(await status(page), 'partial');
    await page.type('#word-prefix', 'मे');
    const option = word => page.waitForFunction(w => [...document.querySelectorAll('#word-choices button')].find(b => b.textContent === w), {}, word);
    await (await option('मेनका')).click(); await pause(100);
    assert.equal(await text(page), 'नटी मेनका');
    await page.click('#undo'); assert.equal(await text(page), 'नटी ');
    // In Roman letters the same words are found.
    await page.$eval('#word-prefix', n => { n.value = ''; }); await page.type('#word-prefix', 'me'); await option('मेनका');
    assert.ok((await page.$$eval('#word-choices button', nodes => nodes.map(n => n.textContent))).every(word => word.startsWith('मे')));
    await page.$eval('#word-prefix', n => { n.value = ''; });
    await write(page, 'नाटी मेनका छम्छमाउन् अगाडि');
    await page.click('#scansion .off');
    assert.match(await page.$eval('#syllable-detail', n => n.textContent), /^“ना” गुरु: दीर्घ/);
    await page.waitForFunction(() => document.querySelector('.ch-words label').textContent === '“नाटी” को सट्टा');
    await page.waitForSelector('#word-choices button'); await page.click('#word-choices button'); await pause(150);
    assert.match(await text(page), /^\S+ मेनका छम्छमाउन् अगाडि$/);
    assert.equal(await status(page), 'match');
  });
  test('all ten source examples are analysed and choosing a metre preserves the draft', async page => {
    await write(page, 'मेरो पाठ');
    for (const { id } of METRES) {
      const before = await text(page);
      await choose(page, id);
      assert.equal(await text(page), before, 'choosing a metre must preserve the draft');
      if (await page.$eval('#guide', n => n.hidden)) await page.click('#guide-open');
      await page.waitForFunction(name => document.querySelector('#guide h2')?.textContent === name, {}, await page.$eval('#metre', n => n.value));
      const lines = await page.$eval('#guide blockquote', n => n.textContent.split('\n').length);
      await page.click('#use-example'); await pause(150);
      assert.equal(await status(page), 'match', id);
      assert.equal(await marks(page, '.ch-end:not(.off)'), lines, id);
      assert.equal(await marks(page, '.ch-problem-underline, .ch-end.off'), 0, id);
    }
    await page.screenshot({ path: path.join(temporary, 'desktop.png'), fullPage: true });
  });
  test('final-syllable licence is visible and optional', async page => {
    await choose(page, 'bhujanga');
    await write(page, 'नटी मेनका छम्छमाउन् अगाडि');
    assert.equal(await status(page), 'match');
    assert.match(await say(page), /अन्तिम लघु यहाँ गुरु मानिन्छ/);
    await page.click('#look-open');
    await page.click('#final-flexible'); assert.equal(await status(page), 'mismatch');
  });
  test('pronunciation controls preserve poem text and survive edits and undo', async page => {
    await choose(page, 'bhujanga');
    await write(page, 'मन');
    await page.click('#look-open');
    assert.match(await page.$eval('#reading-choices', n => n.textContent), /“मन” को अन्तिम अ नबोल्ने/);
    await still(page, '#reading-choices input'); await page.click('#reading-choices input');
    assert.equal(await text(page), 'मन');
    assert.equal(await marks(page, '#scansion button'), 1);
    await page.focus('#poem'); await page.keyboard.press('End'); await page.keyboard.sendCharacter(' वन'); await pause(250);
    assert.equal(await page.$eval('#reading-choices input', n => n.checked), true);
    await page.click('#undo'); assert.equal(await text(page), 'मन');
    await page.click('#redo'); assert.equal(await text(page), 'मन वन');
    await write(page, 'मनको वन');
    assert.equal(await page.$eval('#reading-choices input', n => n.checked), false);
  });
  test('copy, recovery, TXT and project export preserve exact text', async page => {
    const poem = 'नटी मेनका\n\nकविता <img src=x onerror="window.injected=1">';
    await write(page, poem); await page.click('#copy');
    assert.equal(await page.evaluate(() => window.copied), poem);
    assert.equal(await page.evaluate(() => window.injected), undefined);
    await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await text(page), poem);
    await page.click('.ch-file-menu > summary'); await page.click('#download-text');
    assert.equal(await page.evaluate(() => window.lastDownload.text()), poem);
    await page.click('#export-project');
    const project = JSON.parse(await page.evaluate(() => window.lastDownload.text()));
    assert.equal(project.text, poem); assert.equal(project.version, 2);
    await page.click('#clear'); assert.equal(await text(page), '');
    const file = path.join(temporary, 'draft.json'); fs.writeFileSync(file, JSON.stringify(project));
    await page.click('.ch-file-menu > summary');
    await (await page.$('#import-project')).uploadFile(file); await pause(250);
    assert.equal(await text(page), poem);
    fs.writeFileSync(file, '{"version":9,"text":"replace"}');
    await page.click('.ch-file-menu > summary');
    await (await page.$('#import-project')).uploadFile(file); await pause(250);
    assert.equal(await text(page), poem);
  });
  test('keyboard composition preserves input and defers analysis', async page => {
    await choose(page, 'bhujanga');
    await write(page, 'नटी');
    await page.$eval('#poem', node => {
      node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      node.value = 'नटी मेनका'; node.setSelectionRange(node.value.length, node.value.length);
      node.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    });
    await pause(100); assert.match(await say(page), /^अझै १० /);
    await page.$eval('#poem', node => node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    await pause(250); assert.match(await say(page), /^अझै ७ /);
    await page.click('#undo'); assert.equal(await text(page), 'नटी');
  });
  test('clipboard fallback keeps the text captured when copy was pressed', async page => {
    await write(page, 'नटी');
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => new Promise((_, reject) => { window.rejectCopy = reject; });
      document.execCommand = () => { window.copied = document.activeElement.value; return true; };
    });
    await page.click('#copy'); await write(page, 'मेनका');
    await page.evaluate(() => window.rejectCopy(Error('Denied')));
    await page.waitForFunction(() => window.copied !== undefined);
    assert.equal(await page.evaluate(() => window.copied), 'नटी');
    assert.equal(await text(page), 'मेनका');
  });
  const typingAssets = new Set();
  test('only Roman writing loads the full dictionaries and spelling predictor', async page => {
    await choose(page, 'bhujanga'); await write(page, 'कविता');
    assert.equal(typingAssets.size, 0);
    await roman(page, '[data-spelling=ready][data-words=all]');
    assert.deepEqual([...typingAssets].sort(), ['lexicon-core.json', 'lexicon-extra.json', 'lexicon-full.json', 'spelling.json']);
    await write(page, 'abhilekhalaya ');
    assert.equal(await text(page), 'अभिलेखालय ');
    await write(page, 'maile dherai kaam gare. kaam gare.');
    assert.equal(await text(page), 'मैले धेरै काम गरेँ। काम गरे।');
  }, page => {
    page.on('request', request => {
      const match = new URL(request.url()).pathname.match(/\/type\/(lexicon-core|lexicon-full|lexicon-extra|spelling)\.json$/);
      if (match) typingAssets.add(match[1] + '.json');
    });
  });
  test('both editors rank and commit the same Roman suggestions with English preservation off', async page => {
    const input = 'maile dherai kaam gare. hami ghar janchhau';
    const version = await page.$eval('script[data-type-v]', node => node.dataset.typeV);
    await roman(page, '[data-spelling=ready][data-words=all]');
    await write(page, input);
    await page.waitForSelector('#roman-choices button');
    const choices = await page.$$eval('#roman-choices button', buttons => buttons.map(b => b.textContent));
    assert.equal(choices[0], 'जान्छौँ');
    await page.keyboard.press('Space');
    const committed = await text(page);
    assert.equal(committed, 'मैले धेरै काम गरेँ। हामी घर जान्छौँ ');

    await page.goto(new URL('../type/', page.url()).href, {waitUntil: 'networkidle0'});
    await page.waitForSelector('#type-tool[data-spelling=ready][data-words=all]');
    assert.equal(await page.$eval('script[data-v]', node => node.dataset.v), version);
    if (await page.$eval('#engmode', node => node.checked)) await page.click('#engmode');
    await page.focus('#inp');
    await page.keyboard.sendCharacter(input);
    assert.deepEqual(await page.$$eval('.tcand:not(.lit)', buttons => buttons.map(b => b.dataset.value)), choices);
    await page.keyboard.press('Space');
    assert.equal(await page.$eval('#out', node => node.value), committed);
  });
  test('inline choices and Copy use the subject before a selected word', async page => {
    await roman(page, '[data-spelling=ready][data-words=all]');
    await write(page, 'हामी घर आउने\nतिमी घर जाने');
    await page.$eval('#poem', n => {
      n.focus(); n.setSelectionRange(n.value.indexOf('आउने'), n.value.indexOf('\n'));
      n.dispatchEvent(new Event('select'));
    });
    await page.keyboard.type('janchhau');
    await page.waitForFunction(() => document.querySelector('#roman-choices button')?.textContent === 'जान्छौँ');
    await page.click('#copy');
    await page.waitForFunction(() => window.copied !== undefined);
    assert.equal(await page.evaluate(() => window.copied), 'हामी घर जान्छौँ\nतिमी घर जाने');
    assert.equal(await text(page), 'हामी घर जान्छौँ\nतिमी घर जाने');
  });
  test('missing spelling weights leave Roman poetry typing usable', async page => {
    await roman(page, '[data-spelling=unavailable][data-words=all]');
    await write(page, 'mero naam ');
    assert.equal(await text(page), 'मेरो नाम ');
  }, async page => {
    await page.setRequestInterception(true);
    page.on('request', request => request.url().includes('/type/spelling.json') ? request.abort() : request.continue());
  });
  test('Roman writing stays in the main editor and pending words recover', async page => {
    await roman(page); await write(page, 'kabita'); await page.waitForSelector('#roman-choices button');
    await page.click('#roman-choices button'); assert.equal((await text(page)).trim(), 'कविता');
    await page.type('#poem', ' mero'); await pause(150);
    await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await text(page), 'कविता mero');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), true);
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true]');
    await page.focus('#poem'); await page.keyboard.press('End'); await page.keyboard.type(' '); await pause(200);
    assert.equal(await text(page), 'कविता मेरो ');
    await write(page, 'mero naam ho\n'); assert.equal(await text(page), 'मेरो नाम हो\n');
    await page.click('#roman-mode'); await write(page, 'mero'); assert.equal(await text(page), 'mero');
  });
  test('inline Roman conversion replaces a selection and defers keyboard composition', async page => {
    await roman(page); await write(page, 'मेरो नाम हो');
    await page.$eval('#poem', n => { n.focus(); n.setSelectionRange(5, 8); n.dispatchEvent(new Event('select')); });
    await page.keyboard.type('kabita '); await pause(200);
    assert.equal(await text(page), 'मेरो कविता  हो');
    await page.$eval('#poem', n => {
      n.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      n.value = 'mero '; n.setSelectionRange(5, 5);
      n.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    });
    await pause(100); assert.equal(await text(page), 'mero ');
    await page.$eval('#poem', n => n.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    await pause(200); assert.equal(await text(page), 'मेरो ');
  });
  test('words typed while Roman rules load convert without losing boundaries', async page => {
    const pending = page.waitForRequest(isRules);
    await page.type('#poem', 'mero naam ');
    const rules = await pending;
    assert.equal(await text(page), 'mero naam ');
    await rules.continue();
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो नाम ');
  }, holdRules);
  test('the first release draft migrates its pending word into the main writer', async page => {
    assert.equal(await text(page), 'कविता mero');
    assert.equal(await metre(page), 'vasanta');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), true);
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true]');
    await page.focus('#poem'); await page.keyboard.press('End'); await page.keyboard.type(' '); await pause(200);
    assert.equal(await text(page), 'कविता मेरो ');
  }, page => page.evaluateOnNewDocument(() => {
    localStorage.setItem('nepaliarchives:chhanda:draft:v1', JSON.stringify({ version: 1, text: 'कविता ', pending: 'mero', metre: 'vasanta', overrides: {}, finalFlexible: false }));
  }));
  test('Roman typing begins with the common words, and the rest follows one after another', async page => {
    const asked = [], held = []; let hold = true;
    await page.setRequestInterception(true);
    page.on('request', request => {
      const name = new URL(request.url()).pathname.split('/').at(-1), later = /^(spelling|lexicon-extra|lexicon-full)\.json$/.test(name);
      if (later || name === 'lexicon-core.json') asked.push(name);
      if (hold && later) held.push(request); else request.continue();
    });
    await page.type('#poem', 'mero ghar ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो घर ');
    assert.deepEqual(asked, ['lexicon-core.json', 'spelling.json'], 'one after another');
    await page.type('#poem', 'nepal ');
    assert.equal(await text(page), 'मेरो घर नेपाल ');
    hold = false; for (const request of held) await request.continue();
    await page.waitForSelector('#chhanda-tool[data-spelling=ready][data-words=all]');
    for (let i = 0; i < 50 && asked.length < 4; i++) await pause(100);
    assert.deepEqual(asked, ['lexicon-core.json', 'spelling.json', 'lexicon-extra.json', 'lexicon-full.json']);
    await pause(300);
    assert.equal(await text(page), 'मेरो घर नेपाल ', 'what stands in the draft stays as it is');
  });
  test('a reader who saves data keeps the common words', async page => {
    const asked = []; page.on('request', request => { if (request.url().includes('/type/')) asked.push(new URL(request.url()).pathname.split('/').at(-1)); });
    await page.type('#poem', 'mero ghar ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो घर ');
    await pause(300);
    assert.deepEqual(asked.filter(name => /full|extra|spelling/.test(name)), []);
    assert.ok(asked.includes('lexicon-core.json'));
  }, page => page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'connection', { configurable: true, value: { effectiveType: '4g', saveData: true } })));
  test('storage failure leaves writing, copying and recovery export available', async page => {
    await write(page, 'मेरो कविता'); await page.click('#copy');
    assert.equal(await page.evaluate(() => window.copied), 'मेरो कविता');
    assert.match(await page.$eval('#draft-status', n => n.textContent), /सुरक्षित भएन/);
  }, page => page.evaluateOnNewDocument(() => { Storage.prototype.setItem = () => { throw Error('Storage denied'); }; }));
  test('shared typing data failure still permits bundled suggestions and direct writing', async page => {
    await choose(page, 'bhujanga');
    await write(page, 'नटी '); await page.click('#look-open'); await page.waitForSelector('#word-choices button');
    await page.type('#poem', 'mero '); await page.waitForSelector('#roman-retry:not([hidden])');
    assert.equal(await text(page), 'नटी mero ');
  }, async page => {
    await page.setRequestInterception(true);
    page.on('request', request => request.url().includes('/type/') ? request.abort() : request.continue());
  });
  test('failed analysis dependencies retry without losing early input', async page => {
    await page.waitForSelector('#boot-retry:not([hidden])');
    await page.type('#poem', 'कविता');
    page.removeAllListeners('request'); await page.setRequestInterception(false);
    await page.click('#boot-retry'); await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await text(page), 'कविता');
  }, async page => {
    await page.setRequestInterception(true);
    page.on('request', request => /\/kavita-lekhan\/(?:engine|inline)\.js/.test(request.url()) ? request.abort() : request.continue());
  });
  test('mobile layout, dark theme and line wrapping preserve pada boundaries', async page => {
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await write(page, 'चिम्ली लोचन दीर्घकाल तपमा खोलेर वासन्तिका ।\nनाच्दी सुन्दर तालले पवनमा देखी फुलेकी लता ॥');
    await choose(page, 'shardul'); await pause(150);
    assert.equal(await marks(page, '.ch-end:not(.off)'), 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: path.join(temporary, 'mobile-dark.png'), fullPage: true });
    // The space a phone's keyboard leaves: the line being written and its beat are both in it.
    for (const width of [320, 390]) {
      await page.setViewport({ width, height: 400, isMobile: true, hasTouch: true });
      await page.focus('#poem'); await page.keyboard.press('End'); await page.keyboard.sendCharacter('\nनाच्दी'); await pause(250);
      const seen = await page.evaluate(() => {
        const range = document.createRange(), node = document.querySelector('#poem-measure').firstChild;
        range.setStart(node, node.length - 2); range.setEnd(node, node.length - 1);
        const beat = document.querySelector('#beat'), last = beat.lastElementChild.getBoundingClientRect();
        return { line: range.getBoundingClientRect().bottom, top: range.getBoundingClientRect().top, beat: beat.getBoundingClientRect().top, bottom: document.querySelector('.ch-foot').getBoundingClientRect().bottom, right: last.right, wide: document.documentElement.scrollWidth };
      });
      assert.ok(seen.top >= 0 && seen.line <= seen.beat && seen.bottom <= 401, JSON.stringify(seen));
      assert.ok(seen.right <= width && seen.wide <= width, 'nineteen syllables fit on one line');
    }
    // The list of metres, opened above a keyboard, is in sight with its field.
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await page.click('#metre'); await pause(200);
    const list = await page.evaluate(() => ({ field: document.querySelector('#metre').getBoundingClientRect().top, bottom: document.querySelector('#metres').getBoundingClientRect().bottom }));
    assert.ok(list.field >= 0 && list.bottom <= 401, JSON.stringify(list));
  });
  const total = scenarios.length;
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-features=BackForwardCache'] });
    try {
      while (scenarios.length) {
        const scenario = scenarios.shift();
        await run(browser, ...scenario).catch(error => { failed.push(scenario[0]); console.error(`FAIL: ${scenario[0]}\n`, error); });
      }
    } finally { await browser.close(); }
  }));
  if (failed.length) throw new Error(`${failed.length} of ${total} browser scenarios failed`);
  console.log(`${count} browser scenarios passed. Screenshots: ${temporary}`);
})().catch(error => { console.error(error); process.exitCode = 1; });
