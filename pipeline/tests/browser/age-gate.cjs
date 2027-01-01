/* The question before a work for adults: no text before the answer, and none again after it is taken back.

ARCHIVE_TEST_URL=http://127.0.0.1:8262/ node pipeline/tests/browser/age-gate.cjs [folder for pictures]
Pictures show the literary text blacked out. */
const puppeteer = require('puppeteer');
const assert = require('assert');
const fs = require('fs'), path = require('path');
const root = process.env.ARCHIVE_TEST_URL || 'http://127.0.0.1:8262/', shots = process.argv[2];

(async () => {
  const authors = path.join(__dirname, '../../../archives/authors');
  const works = fs.readdirSync(authors).flatMap(author => fs.readdirSync(path.join(authors, author))
    .map(work => ({ p: `authors/${author}/${work}/`, meta: path.join(authors, author, work, 'metadata.json') })))
    .filter(work => fs.existsSync(work.meta) && JSON.parse(fs.readFileSync(work.meta)).adults_only);
  if (!works.length) { console.log('no works for adults'); return; }
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const base = root + works[0].p;
  const state = page => page.evaluate(() => {
    const seen = q => { const e = document.querySelector(q); return Boolean(e && e.offsetParent); };
    return { ask: seen('.age-ask'), no: seen('.age-no'), bar: seen('.age-bar'), after: seen('.after-age'),
      words: (document.querySelector('.work')?.textContent.trim().split(/\s+/) || []).filter(Boolean).length,
      wide: document.documentElement.scrollWidth - innerWidth };
  });
  const shot = async (page, name) => {
    if (!shots) return;
    await page.evaluate(() => document.querySelectorAll('.work p').forEach(p => { p.textContent = '█ '.repeat(Math.min(90, p.textContent.length / 4)); }));
    await page.screenshot({ path: `${shots}/${name}.png` });
  };
  const settle = page => page.waitForFunction(() => !/खुल्दै/.test(document.querySelector('.age-trouble').textContent));
  const open = async (page, path) => { await page.goto(base + path, { waitUntil: 'networkidle0' }); return state(page); };

  // Four screens side by side, each in a browser of its own.
  const screens = [['wide', 1200, 900, 'light'], ['phone', 390, 844, 'light'], ['dark', 390, 844, 'dark'], ['small', 320, 640, 'light']];
  await Promise.all(screens.map(async ([name, width, height, scheme]) => {
    const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
    const context = await browser.createIncognitoBrowserContext(), page = await context.newPage(), asked = [];
    page.on('request', request => { if (request.url().endsWith('.bin')) asked.push(request.url()); });
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    const chapter = (await page.goto(base + '1/', { waitUntil: 'networkidle0' })).status() === 200 ? '1/' : '';

    let now = await open(page, chapter);
    assert.deepStrictEqual([now.ask, now.no, now.bar, now.after, now.words], [true, false, false, false, 0], name + ': question first');
    assert.strictEqual(now.wide, 0, name + ': no sideways scrolling');
    assert.strictEqual(asked.length, 0, name + ': the text is not even fetched before the answer');
    await shot(page, name + '-ask');

    await page.click('[data-age=no]');
    now = await state(page);
    assert.deepStrictEqual([now.ask, now.no, now.after, now.words], [false, true, false, 0], name + ': under 18');
    await shot(page, name + '-no');
    now = await open(page, chapter);
    assert.deepStrictEqual([now.ask, now.no, now.words], [false, true, 0], name + ': the answer holds after a reload');
    // The links are tried by the reader's own browser.
    for (const link of await page.$$eval('.age-no a', all => all.map(a => a.href))) assert.strictEqual(await page.evaluate(async url => (await fetch(url)).status, link), 200, link);
    assert.strictEqual(asked.length, 0, name + ': nothing fetched for a reader under 18');

    const other = await context.newPage();
    await other.setViewport({ width, height });
    await other.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    assert.strictEqual((await open(other, chapter)).ask, true, name + ': a new tab asks again');
    await other.click('[data-age=yes]');
    await settle(other);
    now = await state(other);
    assert.deepStrictEqual([now.ask, now.bar, now.after], [false, true, true], name + ': open after consent');
    assert.ok(now.words > 100, name + ': the text has come');
    await shot(other, name + '-open');
    if (chapter) {
      assert.strictEqual((await open(other, '2/')).words > 100, true, name + ': the next chapter does not ask again');
      assert.strictEqual((await open(other, '')).bar, true, name + ': nor do the contents');
      await open(other, chapter);
    }
    await other.click('[data-age=close]');
    now = await state(other);
    assert.deepStrictEqual([now.ask, now.after, now.words], [true, false, 0], name + ': closed again');
    await browser.close();
  }));
  // Without scripts, and when the text cannot come, the page stays closed and says why.
  const page = await browser.newPage();
  await page.setJavaScriptEnabled(false);
  await page.goto(base + '1/');
  await page.setJavaScriptEnabled(true);
  assert.ok(!(await page.content()).includes('data-pagefind-body'));
  await page.setRequestInterception(true);
  page.on('request', request => request.url().endsWith('.bin') ? request.abort() : request.continue());
  await page.goto(base + '1/', { waitUntil: 'networkidle0' });
  await page.click('[data-age=yes]');
  await settle(page);
  const now = await state(page);
  assert.deepStrictEqual([now.ask, now.after], [true, false]);
  assert.match(await page.$eval('.age-trouble', e => e.textContent), /इन्टरनेट/);
  await browser.close();
  console.log('age gate: all checks passed');
})().catch(error => { console.error(error); process.exit(1); });
