/* Run after build_site. Set SITE_DIR to a --draft-profiles build to check drafts;
   profile checks are skipped when the build shows no Devkota profile. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer');
const site = path.resolve(process.env.SITE_DIR || path.join(__dirname, '../../../site'));
const shots = process.env.PROFILE_SCREENSHOTS;
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};
const server = http.createServer((request, response) => {
  let file = path.join(site, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (file.endsWith(path.sep)) file = path.join(file, 'index.html');
  if (!file.startsWith(site) || !fs.existsSync(file)) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'});
  fs.createReadStream(file).pipe(response);
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await puppeteer.launch({headless: 'new', args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const shot = async name => { if (shots) { fs.mkdirSync(shots, {recursive: true}); await page.screenshot({path: path.join(shots, name + '.png'), fullPage: name.endsWith('-full')}); } };
    const type = value => page.$eval('#q', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); }, value);
    const shown = selector => page.$$eval(selector, els => els.filter(el => el.checkVisibility()).length);
    const fits = async name => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ': horizontal overflow');

    await page.setViewport({width: 1100, height: 900});
    await page.goto(base + 'authors/', {waitUntil: 'load'});
    const total = await shown('li[data-names]');
    for (const query of ['देवकोटा', 'devkota', 'LAXMI dev']) {
      await type(query);
      assert.equal(await shown('li[data-names]'), 1, query);
      assert.equal(await shown('.author-section'), 1, query + ': empty groups stay hidden');
    }
    await type('guragani'); // accents in the Roman name are optional
    assert.equal(await shown('li[data-names]'), 1);
    await type('zzzz');
    assert.equal(await shown('li[data-names]'), 0);
    assert.ok(await page.$eval('#author-hint', el => el.textContent.length > 0));
    await type('');
    assert.equal(await shown('li[data-names]'), total);
    await shot('directory');

    await page.setJavaScriptEnabled(false);
    await page.goto(base + 'authors/', {waitUntil: 'load'});
    assert.equal(await page.$$eval('li[data-names]', els => els.length), total);
    assert.equal(await page.$eval('#author-filter', el => el.hidden), true);
    await page.setJavaScriptEnabled(true);

    await page.goto(base + 'authors/devkota/', {waitUntil: 'load'});
    const works = await shown('ul.works li');
    await type('muna madan');
    await page.waitForFunction(count => [...document.querySelectorAll('ul.works li')].filter(el => el.checkVisibility()).length < count, {}, works);
    assert.ok(await shown('ul.works li') > 0, 'scoped title search still works');

    const hasProfile = Boolean(await page.$('.writer-bio'));
    for (const [name, width] of [['desktop', 1100], ['tablet', 768], ['phone', 360], ['landscape', 740]]) {
      await page.setViewport({width, height: name === 'landscape' ? 360 : 800});
      for (const theme of ['light', 'dark']) {
        await page.goto(base + 'authors/devkota/', {waitUntil: 'load'});
        await page.evaluate(t => document.documentElement.setAttribute('data-theme', t), theme);
        await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})))); // theme fade
        await fits(`${name} ${theme}`);
        await shot(`devkota-${name}-${theme}`);
        if (hasProfile && theme === 'light') {
          await page.$eval('#books', el => el.scrollIntoView({behavior: 'instant'}));
          await shot(`devkota-${name}-books`);
          await page.$eval('#sources', el => el.scrollIntoView({behavior: 'instant'}));
          await shot(`devkota-${name}-sources`);
        }
      }
      await page.goto(base + 'authors/', {waitUntil: 'load'});
      await fits(name + ' directory');
      await shot(`directory-${name}`);
    }
    if (hasProfile) {
      await page.goto(base + 'authors/devkota/', {waitUntil: 'load'});
      assert.ok(await page.$eval('.portrait', el => el.complete && el.naturalWidth > 0 && el.alt.length > 0));
      const order = await page.$$eval('.writer-bio', els => els.map(el => el.lang || 'ne'));
      assert.deepEqual(order, ['ne', 'en'], 'English follows Nepali');
      const broken = await page.$$eval('main a[href^="#"]', els => els.map(el => el.getAttribute('href')).filter(href => !document.querySelector(href)));
      assert.deepEqual(broken, []);
    }
    const writers = await (async () => {
      await page.goto(base + 'authors/', {waitUntil: 'load'});
      return page.$$eval('ul.works a.row-link', els => els.map(el => el.href));
    })();
    for (const url of writers) {
      await page.setViewport({width: 740, height: 360});
      await page.goto(url, {waitUntil: 'load'});
      await fits(url + ' landscape');
      await page.setViewport({width: 360, height: 800});
      await fits(url);
      const covers = await page.$$eval('#books .book', cards => cards.map(card => {
        const box = card.querySelector('.book-cover').getBoundingClientRect();
        return Math.round(box.height / box.width * 20) / 20;
      }));
      assert.ok(covers.every(ratio => ratio === 1.5), 'every cover uses the same frame on ' + url);
      const images = await page.$$eval('img.book-cover', async els => {
        for (const el of els) {
          el.scrollIntoView({behavior: 'instant'});
          if (!el.complete) await new Promise(done => { el.onload = el.onerror = done; });
        }
        return els.filter(el => !el.naturalWidth || !el.alt || el.loading !== 'lazy').length;
      });
      assert.equal(images, 0, 'covers load lazily, with alt text, on ' + url);
      const small = await page.$$eval('.book-link, .famous-list h3 a', els => els.filter(el => el.getBoundingClientRect().height < 32).length);
      assert.equal(small, 0, 'reading links are easy to tap on ' + url);
      const outside = await page.$$eval('main a[href]', els => els.map(el => el.href).filter(href => new URL(href).origin !== location.origin));
      assert.deepEqual(outside, [], 'profile pages keep readers on the site');
      const unseen = await page.$$eval('.portrait', els => els.filter(el => !el.complete || !el.naturalWidth).length);
      assert.equal(unseen, 0, 'portrait loads on ' + url);
      await shot('writer-' + url.split('/').at(-2));
    }
    assert.deepEqual(errors, []);
    console.log(`author profiles: passed (${total} writers${hasProfile ? ', Devkota profile shown' : ', no published profile'})`);
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
