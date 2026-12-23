/* One chapter for adults inside a long work that is otherwise open (`adults_chapters`).

ARCHIVE_TEST_URL=http://127.0.0.1:8262/ node pipeline/tests/browser/age-chapter.cjs [folder for pictures]
Pictures show the literary text blacked out. */
const puppeteer = require('puppeteer');
const assert = require('assert');
const fs = require('fs'), path = require('path');
const root = process.env.ARCHIVE_TEST_URL || 'http://127.0.0.1:8262/', shots = process.argv[2];
const authors = path.join(__dirname, '../../../archives/authors');

(async () => {
  const works = fs.readdirSync(authors).flatMap(author => fs.readdirSync(path.join(authors, author))
    .map(work => path.join(author, work)))
    .filter(work => fs.existsSync(path.join(authors, work, 'metadata.json'))
      && JSON.parse(fs.readFileSync(path.join(authors, work, 'metadata.json'))).adults_chapters);
  if (!works.length) { console.log('no work with a chapter for adults'); return; }
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const base = root + 'authors/' + works[0] + '/';
  const contents = await (await fetch(base)).text();
  assert.ok(!/class="age|age\.js|१८ वर्ष|\.pdf|\.epub|text\.txt/.test(contents), 'the contents page says nothing and offers no file');
  const routes = [...contents.matchAll(/<li><a href="(\d+)\/"/g)].map(match => match[1]);
  const closed = [];
  for (const route of routes) if ((await (await fetch(base + route + '/')).text()).includes('data-sealed')) closed.push(route);
  assert.strictEqual(closed.length, 1);
  const url = base + closed[0] + '/';

  const state = page => page.evaluate(() => {
    const seen = q => { const e = document.querySelector(q); return Boolean(e && e.offsetParent); };
    return { ask: seen('.age-ask'), no: seen('.age-no'), bar: seen('.age-bar'), after: seen('.after-age'),
      sealed: document.querySelector('.after-age').textContent.trim().length,
      open: [...document.querySelectorAll('.work > .stanza')].map(p => p.textContent.length).reduce((a, b) => a + b, 0),
      top: Math.round(document.querySelector('.age').getBoundingClientRect().top + scrollY), screen: innerHeight,
      buttons: document.querySelectorAll('.after-age button').length,
      wide: document.documentElement.scrollWidth - innerWidth };
  });
  const shot = async (page, name) => {
    if (!shots) return;
    await page.evaluate(() => {
      document.querySelectorAll('.work .stanza').forEach(p => { p.textContent = '█ '.repeat(Math.min(90, p.textContent.length / 4)); });
      document.querySelector('.age').scrollIntoView({ behavior: 'instant', block: 'center' });
    });
    await page.screenshot({ path: `${shots}/${name}.png` });
  };
  const settle = page => page.waitForFunction(() => !/खुल्दै/.test(document.querySelector('.age-trouble').textContent));

  for (const [name, width, height, scheme] of [['wide', 1200, 900, 'light'], ['phone', 390, 844, 'light'], ['dark', 390, 844, 'dark'], ['small', 320, 640, 'light']]) {
    const context = await browser.createIncognitoBrowserContext(), page = await context.newPage(), asked = [];
    page.on('request', request => { if (request.url().endsWith('.bin')) asked.push(request.url()); });
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    await page.goto(url, { waitUntil: 'networkidle0' });
    let now = await state(page);
    assert.deepStrictEqual([now.ask, now.no, now.bar, now.after, now.sealed], [true, false, false, false, 0], name + ': closed at first');
    assert.ok(now.open > 1000, name + ': the other chapters stand open');
    assert.ok(now.top > now.screen, name + ': nobody sees the question before coming to the chapter');
    assert.strictEqual(now.wide, 0, name + ': no sideways scrolling');
    assert.strictEqual(asked.length, 0, name + ': nothing fetched before the answer');
    await shot(page, name + '-chapter-ask');
    await page.reload({ waitUntil: 'networkidle0' });

    await page.click('[data-age=no]');
    now = await state(page);
    assert.deepStrictEqual([now.ask, now.no, now.after, now.sealed, asked.length], [false, true, false, 0, 0], name + ': under 18');
    await page.click('.age-no a');
    const next = await page.evaluate(() => document.querySelector('#age-next').nextElementSibling.getBoundingClientRect().top);
    assert.ok(next >= 0 && next < height, name + ': the link leads on to the next chapter');
    await shot(page, name + '-chapter-no');

    const other = await context.newPage();
    await other.setViewport({ width, height });
    await other.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    await other.goto(url, { waitUntil: 'networkidle0' });
    await other.click('[data-age=yes]');
    await settle(other);
    now = await state(other);
    assert.deepStrictEqual([now.ask, now.bar, now.after], [false, true, true], name + ': open after consent');
    assert.ok(now.sealed > 1000, name + ': the chapter has come');
    assert.strictEqual(now.buttons, 0, name + ': the chapter cannot be sent out for an explanation');
    assert.strictEqual(now.wide, 0, name + ': no sideways scrolling when open');
    if (await other.$('.ra-whole')) {
      // Text of the open part can be sent for an explanation, text of the chapter cannot.
      const offered = async selector => {
        await other.evaluate(q => {
          getSelection().removeAllRanges();
          const range = document.createRange();
          range.selectNodeContents([...document.querySelectorAll(q)].find(p => p.textContent.length > 60));
          getSelection().addRange(range);
        }, selector);
        await new Promise(done => setTimeout(done, 1200));
        return other.evaluate(() => { const e = document.querySelector('.ra-selection'); return Boolean(e && !e.hidden); });
      };
      assert.strictEqual(await offered('.work > .stanza'), true, name + ': explanation of open text');
      assert.strictEqual(await offered('.after-age .stanza'), false, name + ': no explanation of the chapter');
      await other.evaluate(() => getSelection().removeAllRanges());
    }
    await shot(other, name + '-chapter-open');
    await other.click('[data-age=close]');
    now = await state(other);
    assert.deepStrictEqual([now.ask, now.after, now.sealed], [true, false, 0], name + ': closed again');
    await context.close();
  }
  await browser.close();
  console.log('chapter for adults: all checks passed');
})().catch(error => { console.error(error); process.exit(1); });
