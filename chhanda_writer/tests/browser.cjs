/* Run against a built, served site. Set CHHANDA_TEST_URL to test the live route. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const puppeteer = require('puppeteer');
const url = process.env.CHHANDA_TEST_URL || 'http://localhost:8263/kavita-lekhan/';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let browser, count = 0;
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'chhanda-browser-'));

async function test(name, fn, configure) {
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
    console.log(`PASS ${++count}: ${name}`);
  } finally { await context.close(); }
}
async function write(page, text) {
  await page.focus('#poem');
  await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
  await page.keyboard.sendCharacter(text); await pause(250);
}
const text = page => page.$eval('#poem', node => node.value);
const status = page => page.$eval('#analysis-status', node => node.dataset.status);

(async () => {
  const { CLASSICAL_METRES: METRES } = await import('../../assets/chhanda/metres.js');
  browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  await test('the initial surface is one writer with a toggle and metre dropdown', async page => {
    assert.equal(await page.$eval('h1', node => node.textContent), 'छन्दमा कविता लेखन');
    assert.equal(await page.title(), 'छन्दमा कविता लेखन — नेपाली अभिलेख');
    assert.equal(new URL(page.url()).pathname, '/kavita-lekhan/');
    assert.equal(await page.$eval('link[rel=canonical]', n => n.href), 'https://www.nepaliarchives.org/kavita-lekhan/');
    assert.equal(await page.$eval('header nav a.on', n => n.textContent), 'कविता लेखन');
    assert.equal(await page.$$eval('textarea', nodes => nodes.length), 1);
    assert.equal(await page.$$eval('#metre-select option', nodes => nodes.length), require('../../assets/chhanda/catalogue.json').metres.length + 1);
    assert.equal(await page.$$eval('#roman', nodes => nodes.length), 0);
    assert.equal(await page.$eval('#example-dialog', node => node.open), false);
    for (const id of ['analysis-panel', 'word-panel', 'help-panel']) assert.equal(await page.$eval('#' + id, node => node.open), false);
    await page.select('#metre-select', 'shardul');
    assert.equal(await page.$eval('#example-dialog', node => node.open), false);
    await page.screenshot({ path: path.join(temporary, 'writer-empty.png'), fullPage: true });
  });
  await test('identification is optional, local, reversible and follows the latest draft', async page => {
    const totaka = 'सुनको भव भो सुनको जलले ।\nसुन तार बजाउँछ कल्कलले ॥';
    const shardul = 'चिम्ली लोचन दीर्घकाल तपमा खोलेर वासन्तिका ।\nनाच्दी सुन्दर तालले पवनमा देखी फुलेकी लता ॥';
    await write(page, totaka);
    assert.equal(await page.$eval('#identify-panel', el => el.open), false);
    assert.equal(await page.evaluate(() => performance.getEntriesByType('resource')
      .some(r => r.name.includes('/identify'))), false);
    const preset = await page.$eval('#metre-select', el => el.value);
    await page.click('#identify-panel > summary');
    await page.waitForSelector('#identify-results > [data-metre=totaka]');
    assert.equal(await page.$eval('#metre-select', el => el.value), preset);
    await page.click('#identify-results > [data-metre=totaka] button:last-child');
    assert.equal(await page.$eval('#metre-select', el => el.value), 'totaka');
    assert.equal(await text(page), totaka);
    await page.click('#undo');
    assert.equal(await page.$eval('#metre-select', el => el.value), preset);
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
  await test('folk and matra evidence preserves the source and shows the division', async page => {
    const entries = await page.evaluate(async () => (await (await fetch('writer-data.json')).json()).metres);
    const divisions = {jhyaure:'५+५+६', sawai:'४+४+४+२', arya:'१२+१८ / १२+१५', vir:'१६+१५', sar:'१६+१२'};
    await page.click('#identify-panel > summary');
    for (const {id,example} of entries.filter(m => divisions[m.id])) {
      const draft = example + '\n' + example;
      await write(page,draft);
      const selector = '#identify-results > [data-metre="' + id + '"]';
      await page.waitForSelector(selector);
      assert((await page.$eval(selector, el => el.textContent)).includes(divisions[id]),id);
      await page.click(selector + ' .ch-locate');
      assert.equal(await text(page),draft);
      const selected = await page.$eval('#poem', el => el.value.slice(el.selectionStart,el.selectionEnd));
      assert(selected && draft.includes(selected));
    }
  });
  await test('a failed detector leaves the draft and writer intact and can be retried', async page => {
    const draft = 'सुन तार बजाउँछ कल्कलले ॥';
    await write(page, draft);
    await page.click('#identify-panel > summary');
    await page.waitForFunction(() => document.querySelector('#identify-status').textContent.includes('खुल्न सकेन'));
    assert.equal(await text(page), draft);
    await page.click('#identify-panel > summary');
    await page.waitForFunction(() => !document.querySelector('#identify-panel').open);
    await page.click('#identify-panel > summary');
    await page.waitForSelector('#identify-results > [data-metre=totaka]');
    assert.equal(await text(page), draft);
  }, page => page.evaluateOnNewDocument(() => {
    const Worker = window.Worker;
    window.Worker = function (...args) {
      window.Worker = Worker;
      throw new Error('Worker unavailable');
    };
  }));
  await test('old bookmarks preserve drafts, metre presets, fragments and undo at the new URL', async (page, metricLocations) => {
    // Live hosting metrics may record these intentional bookmark destinations.
    for (const relative of ['../chhanda/?metre=malini&from=bookmark#poem', '?metre=malini&from=bookmark#poem', '?from=bookmark#poem', '../chhanda/']) {
      const location = new URL(relative, url);
      metricLocations.add(location.href);
      location.hash = ''; metricLocations.add(location.href);
    }
    const draft = 'मेरो सुरक्षित कविता';
    await write(page, draft);
    await page.select('#metre-select', 'vasanta');
    await page.click('#analysis-panel > summary');
    await page.click('#final-flexible');
    await page.goto(new URL('../chhanda/?metre=malini&from=bookmark#poem', url).href, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(new URL(page.url()).pathname, '/kavita-lekhan/');
    assert.equal(new URL(page.url()).hash, '#poem');
    assert.equal(new URL(page.url()).search, '?from=bookmark');
    assert.equal(await text(page), draft);
    assert.equal(await page.$eval('#metre-select', n => n.value), 'malini');
    assert.equal(await page.$eval('#final-flexible', n => n.checked), false);
    await page.click('#undo');
    assert.equal(await page.$eval('#metre-select', n => n.value), 'vasanta');
    assert.equal(await text(page), draft);
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await text(page), draft);
    assert.equal(await page.$eval('#metre-select', n => n.value), 'vasanta');
    await page.goto(new URL('../chhanda/', url).href, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(new URL(page.url()).pathname, '/kavita-lekhan/');
    assert.equal(await text(page), draft);
  });
  await test('the old URL has a working redirect when JavaScript is disabled', async page => {
    await page.setJavaScriptEnabled(false);
    await page.goto(new URL('../chhanda/', url).href, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => location.pathname === '/kavita-lekhan/');
    assert.equal(await page.$eval('h1', n => n.textContent), 'छन्दमा कविता लेखन');
    assert.ok(await page.$('#poem'));
  });
  await test('examples open only when requested and closing them preserves writing', async page => {
    await write(page, 'आफ्नो कविता');
    await page.select('#metre-select', 'vasanta');
    assert.equal(await text(page), 'आफ्नो कविता');
    assert.equal(await page.$eval('#example-dialog', n => n.open), false);
    await page.click('#example-open'); assert.equal(await page.$eval('#example-dialog', n => n.open), true);
    await page.click('#example-close'); assert.equal(await text(page), 'आफ्नो कविता');
  });
  await test('a new draft detects Roman typing and keeps Devanagari input unchanged', async page => {
    assert.equal(await page.$eval('#roman-mode', n => n.dataset.selection), 'automatic');
    await page.type('#poem', 'mero naam ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो नाम ');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), true);
    await page.keyboard.sendCharacter('कविता '); await pause(200);
    assert.equal(await text(page), 'मेरो नाम कविता ');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), false);
    await page.keyboard.type('ho ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो नाम कविता हो ');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), true);
  });
  await test('a manual mode choice overrides detection and survives reload', async page => {
    await page.type('#poem', 'hello'); await pause(200);
    assert.equal(await page.$eval('#roman-mode', n => n.checked), true);
    await page.click('#roman-mode');
    assert.equal(await text(page), 'hello');
    await page.type('#poem', ' world '); await pause(200);
    assert.equal(await text(page), 'hello world ');
    assert.equal(await page.$eval('#roman-mode', n => n.dataset.selection), 'manual');
    await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await text(page), 'hello world ');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), false);
    assert.equal(await page.$eval('#roman-mode', n => n.dataset.selection), 'manual');
    await page.focus('#poem'); await page.keyboard.press('End'); await page.keyboard.type('mero '); await pause(200);
    assert.equal(await text(page), 'hello world mero ');
  });
  const isRules = request => new URL(request.url()).pathname.endsWith('/type/rules.json');
  async function holdRules(page) {
    await page.setRequestInterception(true);
    page.on('request', request => { if (!isRules(request)) return request.continue(); });
  }
  await test('automatic detection waits for word completion while typing rules load', async page => {
    const pending = page.waitForRequest(isRules);
    await page.type('#poem', 'mero');
    const rules = await pending;
    assert.equal(await text(page), 'mero');
    await rules.continue(); await page.waitForSelector('#chhanda-tool[data-typing-ready=true]'); await pause(100);
    assert.equal(await text(page), 'mero');
    await page.keyboard.type(' '); await pause(200);
    assert.equal(await text(page), 'मेरो ');
  }, holdRules);
  await test('pasted mixed scripts convert without losing the Nepali text', async page => {
    await write(page, 'mero नाम ho कविता ');
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो नाम हो कविता ');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), false);
    assert.equal(await page.$eval('#roman-mode', n => n.dataset.selection), 'automatic');
  });
  await test('soft problem underlines preserve writing and clear after correction or during composition', async page => {
    const good = 'नटी मेनका छम्छमाउन् अगाडि';
    const bad = good.replace('नटी', 'नाटी');
    await write(page, bad);
    await page.waitForSelector('.ch-problem-underline');
    const before = await page.$eval('#poem', n => [n.selectionStart, n.selectionEnd, n.value]);
    assert.equal(await page.$eval('.ch-problem-underline', n => n.dataset.start), '0');
    assert.equal(await page.$eval('.ch-problem-underline', n => n.dataset.end), '2');
    assert.equal(await page.$eval('#poem-underlines', n => getComputedStyle(n).pointerEvents), 'none');
    assert.equal(await page.$eval('#analysis-panel', n => n.open), false);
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
  await test('underlines follow wrapping and textarea scrolling on a narrow screen', async page => {
    await page.setViewport({ width: 390, height: 844 });
    const bad = 'नाटी मेनका छम्छमाउन् अगाडि मनको कविता सुन्दर हिमालको सम्झनामा';
    const poem = Array(8).fill(bad).join('\n');
    await write(page, poem);
    await page.$eval('#poem', n => {
      n.style.height = n.style.minHeight = n.style.maxHeight = '190px';
      n.scrollTop = 0; n.dispatchEvent(new Event('scroll'));
    });
    await page.waitForSelector('.ch-problem-underline[data-start="0"]'); await pause(100);
    assert.ok(await page.$eval('#poem-measure', n => n.scrollHeight > 8 * parseFloat(getComputedStyle(n).lineHeight)), 'long lines must actually wrap');
    const firstTop = await page.$eval('.ch-problem-underline[data-start="0"]', n => parseFloat(n.style.top));
    await page.$eval('#poem', n => { n.scrollTop = 20; n.dispatchEvent(new Event('scroll')); });
    await pause(100);
    const movedTop = await page.$eval('.ch-problem-underline[data-start="0"]', n => parseFloat(n.style.top));
    assert.ok(Math.abs(firstTop - movedTop - 20) < 1, 'underlines must scroll with the text');
    assert.equal(await text(page), poem);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await pause(300);
    await page.screenshot({ path: path.join(temporary, 'soft-underlines-mobile.png'), fullPage: true });
  });
  await test('word suggestions preview and insert a valid next word', async page => {
    await page.click('#word-panel > summary');
    await write(page, 'नटी ');
    assert.equal(await status(page), 'partial');
    await page.type('#word-prefix', 'मे');
    await page.waitForFunction(() => [...document.querySelectorAll('#word-choices button')].some(b => b.textContent === 'मेनका'));
    await page.evaluate(() => [...document.querySelectorAll('#word-choices button')].find(b => b.textContent === 'मेनका').click());
    assert.equal(await text(page), 'नटी ');
    assert.equal(await page.$eval('#preview-line', node => node.textContent), 'नटी मेनका');
    await page.click('#insert-word'); assert.equal(await text(page), 'नटी मेनका');
    assert.equal(await status(page), 'partial');
  });
  await test('all ten source examples are analysed and mixed tails are labelled correctly', async page => {
    for (const { id, example } of METRES) {
      const before = await text(page);
      await page.select('#metre-select', id);
      assert.equal(await text(page), before, 'choosing a metre must preserve the draft');
      assert.equal(await page.$eval('#example-dialog', node => node.open), false);
      await page.click('#example-open');
      await page.click('#use-example'); await pause(150);
      assert.equal(await status(page), 'match');
      assert.equal(await page.$$eval('.ch-pada[data-status=match]', nodes => nodes.length), (await page.$eval('#example-text', n => n.textContent)).split('\n').length);
      if (id === 'shikharini') {
        assert.match(await page.$eval('#metre-ganas', n => n.textContent), /लघु र गुरु/);
        assert.equal(await page.$eval('#metre-pattern > span:last-child', n => n.textContent), 'ल ग');
      }
    }
    await page.screenshot({ path: path.join(temporary, 'desktop.png'), fullPage: true });
  });
  await test('final-syllable licence is visible and optional', async page => {
    await write(page, 'नटी मेनका छम्छमाउन् अगाडि');
    assert.equal(await status(page), 'match');
    assert.match(await page.$eval('#analysis-status', n => n.textContent), /पदान्त/);
    await page.click('#analysis-panel > summary');
    await page.click('#final-flexible'); assert.equal(await status(page), 'mismatch');
  });
  await test('pronunciation controls preserve poem text and survive edits and undo', async page => {
    await write(page, 'मन');
    await page.click('#analysis-panel > summary');
    await page.evaluate(() => { document.querySelector('#reading-panel').open = true; });
    await page.select('#reading-choices select', 'drop');
    assert.equal(await text(page), 'मन');
    assert.match(await page.$eval('#counts', n => n.textContent), /^१ \/ १२/);
    await page.focus('#poem'); await page.keyboard.press('End'); await page.keyboard.sendCharacter(' वन'); await pause(250);
    assert.equal(await page.$eval('#reading-choices select', n => n.value), 'drop');
    await page.click('#undo'); assert.equal(await text(page), 'मन');
    await page.click('#redo'); assert.equal(await text(page), 'मन वन');
    await write(page, 'मनको वन');
    assert.equal(await page.$eval('#reading-choices select', n => n.value), 'keep');
  });
  await test('copy, recovery, TXT and project export preserve exact text', async page => {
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
  await test('keyboard composition preserves input and defers analysis', async page => {
    await write(page, 'नटी');
    await page.$eval('#poem', node => {
      node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      node.value = 'नटी मेनका'; node.setSelectionRange(node.value.length, node.value.length);
      node.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    });
    await pause(100); assert.match(await page.$eval('#counts', n => n.textContent), /^२ \/ १२/);
    await page.$eval('#poem', node => node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    await pause(250); assert.match(await page.$eval('#counts', n => n.textContent), /^५ \/ १२/);
    await page.click('#undo'); assert.equal(await text(page), 'नटी');
  });
  await test('clipboard fallback keeps the text captured when copy was pressed', async page => {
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
  await test('only Roman writing loads the full dictionaries and spelling predictor', async page => {
    await write(page, 'कविता');
    assert.equal(typingAssets.size, 0);
    await page.click('#roman-mode');
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true][data-spelling=ready]');
    assert.deepEqual([...typingAssets].sort(), ['lexicon-extra.json', 'lexicon-full.json', 'spelling.json']);
    await write(page, 'abhilekhalaya ');
    assert.equal(await text(page), 'अभिलेखालय ');
    await write(page, 'maile dherai kaam gare. kaam gare.');
    assert.equal(await text(page), 'मैले धेरै काम गरेँ। काम गरे।');
  }, page => {
    page.on('request', request => {
      const match = new URL(request.url()).pathname.match(/\/type\/(lexicon-full|lexicon-extra|spelling)\.json$/);
      if (match) typingAssets.add(match[1] + '.json');
    });
  });
  await test('both editors rank and commit the same Roman suggestions with English preservation off', async page => {
    const input = 'maile dherai kaam gare. hami ghar janchhau';
    const version = await page.$eval('script[data-type-v]', node => node.dataset.typeV);
    await page.click('#roman-mode');
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true][data-spelling=ready]');
    await write(page, input);
    await page.waitForSelector('#roman-choices button');
    const choices = await page.$$eval('#roman-choices button', buttons => buttons.map(b => b.textContent));
    assert.equal(choices[0], 'जान्छौँ');
    await page.keyboard.press('Space');
    const committed = await text(page);
    assert.equal(committed, 'मैले धेरै काम गरेँ। हामी घर जान्छौँ ');

    await page.goto(new URL('../type/', page.url()).href, {waitUntil: 'networkidle0'});
    await page.waitForSelector('#type-tool[data-spelling=ready]');
    assert.equal(await page.$eval('script[data-v]', node => node.dataset.v), version);
    if (await page.$eval('#engmode', node => node.checked)) await page.click('#engmode');
    await page.focus('#inp');
    await page.keyboard.sendCharacter(input);
    assert.deepEqual(await page.$$eval('.tcand:not(.lit)', buttons => buttons.map(b => b.dataset.value)), choices);
    await page.keyboard.press('Space');
    assert.equal(await page.$eval('#out', node => node.value), committed);
  });
  await test('inline choices and Copy use the subject before a selected word', async page => {
    await write(page, 'हामी घर आउने\nतिमी घर जाने');
    await page.click('#roman-mode');
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true][data-spelling=ready]');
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
  await test('missing spelling weights leave Roman poetry typing usable', async page => {
    await page.click('#roman-mode');
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true][data-spelling=unavailable]');
    await write(page, 'mero naam ');
    assert.equal(await text(page), 'मेरो नाम ');
  }, async page => {
    await page.setRequestInterception(true);
    page.on('request', request => request.url().includes('/type/spelling.json') ? request.abort() : request.continue());
  });
  await test('Roman writing stays in the main editor and pending words recover', async page => {
    await page.click('#roman-mode');
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true]');
    await page.type('#poem', 'kabita'); await page.waitForSelector('#roman-choices button');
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
  await test('inline Roman conversion replaces a selection and defers keyboard composition', async page => {
    await write(page, 'मेरो नाम हो');
    await page.click('#roman-mode'); await page.waitForSelector('#chhanda-tool[data-typing-ready=true]');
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
  await test('words typed while Roman rules load convert without losing boundaries', async page => {
    const pending = page.waitForRequest(isRules);
    await page.click('#roman-mode'); await page.type('#poem', 'mero naam ');
    const rules = await pending;
    assert.equal(await text(page), 'mero naam ');
    await rules.continue();
    await page.waitForFunction(() => document.querySelector('#poem').value === 'मेरो नाम ');
  }, holdRules);
  await test('the first release draft migrates its pending word into the main writer', async page => {
    assert.equal(await text(page), 'कविता mero');
    assert.equal(await page.$eval('#metre-select', n => n.value), 'vasanta');
    assert.equal(await page.$eval('#roman-mode', n => n.checked), true);
    await page.waitForSelector('#chhanda-tool[data-typing-ready=true]');
    await page.focus('#poem'); await page.keyboard.press('End'); await page.keyboard.type(' '); await pause(200);
    assert.equal(await text(page), 'कविता मेरो ');
  }, page => page.evaluateOnNewDocument(() => {
    localStorage.setItem('nepaliarchives:chhanda:draft:v1', JSON.stringify({ version: 1, text: 'कविता ', pending: 'mero', metre: 'vasanta', overrides: {}, finalFlexible: false }));
  }));
  await test('storage failure leaves writing, copying and recovery export available', async page => {
    await write(page, 'मेरो कविता'); await page.click('#copy');
    assert.equal(await page.evaluate(() => window.copied), 'मेरो कविता');
    assert.match(await page.$eval('#draft-status', n => n.textContent), /सुरक्षित भएन/);
  }, page => page.evaluateOnNewDocument(() => { Storage.prototype.setItem = () => { throw Error('Storage denied'); }; }));
  await test('shared typing data failure still permits bundled suggestions and direct writing', async page => {
    await write(page, 'नटी '); await page.click('#word-panel > summary'); await page.waitForSelector('#word-choices button');
    await page.click('#roman-mode'); await page.waitForSelector('#roman-retry:not([hidden])');
    assert.equal(await text(page), 'नटी ');
  }, async page => {
    await page.setRequestInterception(true);
    page.on('request', request => request.url().includes('/type/') ? request.abort() : request.continue());
  });
  await test('failed analysis dependencies retry without losing early input', async page => {
    await page.waitForSelector('#boot-retry:not([hidden])');
    await page.type('#poem', 'कविता');
    page.removeAllListeners('request'); await page.setRequestInterception(false);
    await page.click('#boot-retry'); await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await text(page), 'कविता');
  }, async page => {
    await page.setRequestInterception(true);
    page.on('request', request => /\/kavita-lekhan\/(?:engine|inline)\.js/.test(request.url()) ? request.abort() : request.continue());
  });
  await test('mobile layout, dark theme and line wrapping preserve pada boundaries', async page => {
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await write(page, 'चिम्ली लोचन दीर्घकाल तपमा खोलेर वासन्तिका ।\nनाच्दी सुन्दर तालले पवनमा देखी फुलेकी लता ॥');
    await page.select('#metre-select', 'shardul');
    assert.equal(await page.$$eval('.ch-pada', n => n.length), 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: path.join(temporary, 'mobile-dark.png'), fullPage: true });
    await page.setViewport({ width: 390, height: 400, isMobile: true, hasTouch: true });
    await page.focus('#poem');
    await page.waitForFunction(() => document.body.classList.contains('ch-keyboard'));
    assert.ok(await page.$eval('#poem', n => n.getBoundingClientRect().height < 180));
    assert.match(await page.$eval('#editor-live-status', n => n.textContent), /मिल्यो/);
  });
  console.log(`${count} browser scenarios passed. Screenshots: ${temporary}`);
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
});
