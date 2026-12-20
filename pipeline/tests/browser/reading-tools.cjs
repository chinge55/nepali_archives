/* Run after build_site. Serves site/ itself, because offline reading is tested by
   stopping the server rather than by simulating a lost connection. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer');
const site = path.resolve(process.env.SITE_DIR || path.join(__dirname, '../../../site'));
const shots = process.env.READING_SCREENSHOTS;
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};
const work = 'authors/devkota/yatri/', long = 'authors/devkota/pramithas/';

let hang = false, port = 0, server;
const start = () => new Promise(resolve => {
  server = http.createServer((request, response) => {
    if (hang) return;
    let file = path.join(site, decodeURIComponent(new URL(request.url, 'http://x').pathname));
    if (file.endsWith(path.sep)) file = path.join(file, 'index.html');
    if (!file.startsWith(site) || !fs.existsSync(file)) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store'});
    fs.createReadStream(file).pipe(response);
  }).listen(port, '127.0.0.1', () => { port = server.address().port; resolve(); });
});
const stop = () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });

(async () => {
  await start();
  const base = `http://127.0.0.1:${port}/`;
  const browser = await puppeteer.launch({headless: 'new', args: ['--no-sandbox']});
  try {
    const context = browser.defaultBrowserContext();
    await context.overridePermissions(new URL(base).origin, ['clipboard-read', 'clipboard-write']);
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const visit = route => page.goto(base + route, {waitUntil: 'load'});
    const tool = name => `.reading-tools [data-tool="${name}"]`;
    const label = name => page.$eval(tool(name), el => el.textContent);
    const says = text => page.waitForFunction(value => document.querySelector('.rt-status').textContent.includes(value), {timeout: 30000}, text);
    const visible = selector => page.$eval(selector, el => el.checkVisibility());
    const focus = () => page.evaluate(() => document.activeElement.dataset.tool || document.activeElement.tagName);
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive: true}); await page.screenshot({path: path.join(shots, name + '.png')}); } };
    const fits = async name => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': horizontal overflow');

    // Reading list: save, persist, reopen, remove.
    await page.setViewport({width: 1100, height: 900});
    await page.evaluateOnNewDocument(() => { if (!localStorage.getItem('theme')) localStorage.setItem('theme', 'light'); });
    await visit('reading-list/');
    await page.waitForFunction(() => !document.querySelector('#saved-empty').hidden);
    await visit(work);
    assert.equal(await page.evaluate(() => navigator.serviceWorker.controller), null, 'No worker before a reader asks for one');
    await shot('reader');
    await page.click(tool('save'));
    await says('सूचीमा राखियो');
    await visit(work);
    assert.equal(await label('save'), 'सूचीबाट हटाउनुहोस्');
    await visit(long + '1/');
    await page.click(tool('save'));
    await visit(long);
    assert.equal(await label('save'), 'सूचीबाट हटाउनुहोस्', 'Sections and contents share one entry');
    assert.equal(await page.$(tool('settings')), null);
    await page.click('.rt-list');
    await page.waitForSelector('#saved-works li');
    assert.deepEqual(await page.$$eval('#saved-works li', els => els.map(el => el.dataset.path)), [long, work]);
    await shot('list');
    await page.focus(`[data-path="${long}"] button:last-child`);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('#saved-works li').length === 1);
    assert.equal(await page.evaluate(() => document.activeElement.closest('li')?.dataset.path), work, 'Keyboard focus moves to the next work');
    await Promise.all([page.waitForNavigation(), page.click('#saved-works .row-link')]);
    assert.equal(page.url(), base + work);
    await page.evaluate(() => localStorage.setItem('reading-list', '{"broken"'));
    await visit(work);
    assert.equal(await label('save'), 'सूचीमा राख्नुहोस्', 'Damaged storage is an empty list');
    await page.evaluate(() => localStorage.setItem('reading-list', '[{"path":"javascript:alert(1)","title":"x"},null]'));
    await visit('reading-list/');
    await page.waitForFunction(() => !document.querySelector('#saved-empty').hidden);

    // Citation: clipboard, older command, then manual copying.
    await visit(work);
    await page.bringToFront();
    await page.click(tool('cite'));
    await says('प्रतिलिपि भयो');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /^देवकोटा, लक्ष्मीप्रसाद\. “यात्री\.” नेपाली अभिलेख, https:\/\/www\.nepaliarchives\.org\/authors\/devkota\/yatri\/\. स्रोत: .+ पहुँच मिति: [०-९]+ \S+ [०-९]{4}\.$/);
    await shot('citation');
    await page.keyboard.press('Escape');
    assert.equal(await visible('#rt-citation'), false);
    assert.equal(await focus(), 'cite');
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {value: undefined, configurable: true});
      const original = document.execCommand.bind(document);
      document.execCommand = name => { window.usedCommand = name; return original(name); };
    });
    await page.click(tool('cite'));
    await says('प्रतिलिपि भयो');
    assert.equal(await page.evaluate(() => window.usedCommand), 'copy');
    await page.evaluate(() => { document.execCommand = () => false; });
    await page.click(tool('cite'));
    await says('Ctrl/⌘+C');
    assert.ok(await page.evaluate(() => { const el = document.activeElement; return el.id === 'rt-citation-text' && el.selectionEnd === el.value.length; }));

    // Text settings: defaults match the original styles, changes persist, limits hold.
    await visit(long + '1/');
    const metrics = () => page.$eval('.work', el => { const s = getComputedStyle(el); return [parseFloat(s.fontSize), parseFloat(s.lineHeight) / parseFloat(s.fontSize)]; });
    const [size, spacing] = await metrics();
    assert.ok(Math.abs(size - 1.22 * 19) < .01 && Math.abs(spacing - 2.05) < .01, 'Default text is unchanged');
    await page.focus(tool('settings'));
    await page.keyboard.press('Enter');
    const larger = '[data-adjust="size"][data-by="1"]';
    await page.focus(larger);
    for (let i = 0; i < 8; i++) await page.keyboard.press('Enter');
    assert.equal(await page.$eval(larger, el => el.getAttribute('aria-disabled')), 'true');
    assert.ok(await page.$eval(larger, el => el === document.activeElement), 'Focus stays at the limit');
    await page.click('[data-adjust="spacing"][data-by="1"]');
    await shot('settings');
    await visit(work);
    const changed = await metrics();
    assert.ok(Math.abs(changed[0] - size * 1.75) < .01 && Math.abs(changed[1] - spacing * 1.15) < .01, 'Settings follow the reader');
    for (const width of [390, 320]) {
      await page.setViewport({width, height: 800});
      await page.evaluate(() => { if (document.querySelector('#rt-settings').hidden) document.querySelector('[data-tool=settings]').click(); });
      await fits(`Largest text at ${width}`);
      assert.equal(new Set(await page.$$eval('.rt-setting:first-child > *', els => els.map(el => Math.round(el.getBoundingClientRect().top + el.offsetHeight / 2)))).size <= 2, true, 'Size controls stay on one row');
      await shot(`largest-${width}`);
    }
    await page.setViewport({width: 1100, height: 900});
    await page.click(tool('reset'));
    assert.deepEqual(await metrics(), [size, spacing]);

    // Focus mode: keyboard only, through chapters, and always a way out.
    await visit(long + '1/');
    await page.focus(tool('settings'));
    await page.keyboard.press('Enter');
    await page.focus(tool('focus'));
    await page.keyboard.press('Enter');
    assert.equal(await focus(), 'focus-exit');
    for (const hidden of ['header.site', 'footer.site', '.crumb', tool('save')]) assert.equal(await visible(hidden), false, hidden);
    for (const shown of ['.work', 'h1', '.seqnav', tool('focus-exit'), tool('settings')]) assert.equal(await visible(shown), true, shown);
    await page.evaluate(() => scrollTo({top: 1500, behavior: 'instant'}));
    assert.ok(await page.$eval(tool('focus-exit'), el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom < 80; }), 'Exit stays in view');
    await shot('focus');
    await Promise.all([page.waitForNavigation(), page.keyboard.press('ArrowRight')]);
    assert.equal(page.url(), base + long + '2/');
    await page.waitForSelector('[data-reading-focus]');
    await page.keyboard.press('Escape');
    assert.equal(await visible('header.site'), true);
    assert.equal(await focus(), 'settings');
    await page.keyboard.press('ArrowRight');
    assert.equal(page.url(), base + long + '2/', 'Arrow keys act only in focus mode');

    // Offline: download everything, stop the server, read, then remove.
    await page.evaluate(() => localStorage.clear());
    await visit(long + '2/');
    await page.click(tool('offline'));
    await says('अफलाइन उपलब्ध');
    await page.evaluate(() => document.querySelector('.reading-tools').scrollIntoView({behavior: 'instant'}));
    await shot('offline-ready');
    await visit('reading-list/');
    await page.waitForFunction(() => document.querySelector('.rt-state')?.textContent.includes('अफलाइन उपलब्ध'));
    const chapters = await page.evaluate(async url => [...new DOMParser().parseFromString(await (await fetch(url)).text(), 'text/html').querySelectorAll('ol.toc a')].map(a => a.getAttribute('href')), base + long);
    await stop();
    await page.setCacheEnabled(false);
    await visit('reading-list/');
    await page.waitForSelector('#saved-works li');
    await shot('list-offline');
    await Promise.all([page.waitForNavigation(), page.click('#saved-works .row-link')]);
    assert.equal(await page.$$eval('ol.toc a', els => els.length), chapters.length);
    for (const chapter of [chapters[0], chapters.at(-1) + '?pagefind-highlight=x']) {
      await visit(long + chapter);
      assert.ok(await page.$eval('.work', el => el.textContent.trim().length > 100), chapter);
      assert.ok(await page.evaluate(() => getComputedStyle(document.querySelector('.archive-page')).getPropertyValue('--frame-width')), 'Styles load offline');
      await page.waitForFunction(() => document.querySelector('[data-tool=offline]').hasAttribute('data-on'));
    }
    await shot('chapter-offline');
    const missing = await visit(work);
    assert.equal(missing.status(), 503);
    assert.ok(await page.$('a[href="/reading-list/"]'), 'Unsaved pages explain themselves');

    // A connection that never answers must also fall back to the saved copy.
    await start();
    await page.waitForFunction(async url => (await fetch(url)).ok, {polling: 500}, base + 'favicon.png');
    await new Promise(resolve => setTimeout(resolve, 31000)); // Let the worker try the network again.
    hang = true;
    const began = Date.now();
    // Unsaved extras (explanations) may stay pending, so wait for the page itself, not its load event.
    const opening = visit(long + '1/').catch(() => {});
    await page.waitForFunction(route => location.pathname === route && document.querySelector('.work')?.checkVisibility()
      && document.querySelector('[data-tool=offline]').hasAttribute('data-on'), {}, '/' + long + '1/');
    assert.ok(Date.now() - began < 12000, 'Slow networks fall back once, not per file');
    hang = false;
    await stop(); await opening; await start();

    // A failed download leaves no partial copy; removing the last copy removes the worker.
    await visit(work);
    server.removeAllListeners('request');
    server.on('request', (request, response) => { response.writeHead(500); response.end(); });
    await page.click(tool('offline'));
    await says('राख्न सकिएन');
    assert.equal(await page.evaluate(path => caches.has('reading-offline:' + path), work), false);
    await stop(); await start();
    await visit(long);
    await page.waitForFunction(() => document.querySelector('[data-tool=offline]').hasAttribute('data-on'));
    await page.click(tool('save'));
    await says('दुवैबाट हटाइयो');
    assert.deepEqual(await page.evaluate(() => caches.keys()), []);
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);

    for (const width of [390, 320]) {
      await page.setViewport({width, height: 800});
      for (const route of [work, long, long + '1/', 'reading-list/']) { await visit(route); await fits(`${route} at ${width}`); }
      await visit(work);
      await shot(`reader-${width}`);
    }
    await page.evaluate(() => localStorage.setItem('theme', 'dark'));
    await page.setViewport({width: 1100, height: 900});
    await visit(work);
    await shot('reader-dark');
    assert.deepEqual(errors, []);
    console.log('PASS: reading list, citation fallbacks, text settings, focus mode, offline and slow-network reading, 1100/390/320px');
  } finally { await browser.close(); server.close(); server.closeAllConnections(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
