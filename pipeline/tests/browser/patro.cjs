/* Verify the current calendar and the two stale-cache fallback paths. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const url = process.env.PATRO_TEST_URL || 'http://localhost:8262/patro/';
const root = path.resolve(__dirname, '../../..');
const content = path.join(root, 'horoscope/content');
// The site holds the committed months plus the days compute.mjs adds at build
// time (content/computed/); committed days win where the two overlap.
const monthFiles = folder => fs.existsSync(folder)
  ? fs.readdirSync(folder).filter(name => /^panchanga-.*\.json$/.test(name))
    .map(name => JSON.parse(fs.readFileSync(path.join(folder, name))).days)
  : [];
const days = Object.assign({}, ...monthFiles(path.join(content, 'computed')), ...monthFiles(content));
// A year of the national patro wins over both: its names, and its festivals.
const printed = {};
const national = path.join(content, 'national');
for (const name of fs.existsSync(national) ? fs.readdirSync(national) : []) Object.assign(printed, JSON.parse(fs.readFileSync(path.join(national, name))).days);
for (const [iso, row] of Object.entries(printed)) {
  days[iso] = {...days[iso]};
  for (const key of ['tithi', 'nakshatra', 'yoga', 'karana', 'moon_rashi']) days[iso][key] = {name: row[key][0]};
}
const today = new Date(Date.now() + 20700000).toISOString().slice(0, 10);
const nextDay = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
const expired = new Date(Date.parse(Object.keys(days).sort().at(-1)) + 86400000).toISOString().slice(0, 10);

const shown = page => page.$eval('.pt-date time', n => n.dateTime);

(async () => {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  async function test(name, date, fn) {
    const context = await browser.createIncognitoBrowserContext();
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      if (date) await page.evaluateOnNewDocument(iso => { Date.now = () => Date.parse(iso + 'T12:00:00+05:45'); }, date);
      await page.goto(url, { waitUntil: 'networkidle0' });
      await fn(page);
      assert.deepEqual(errors, []);
      console.log('PASS:', name);
    } finally { await context.close(); }
  }
  try {
    assert.ok(days[today], 'the calendar must cover today');
    await test('today displays the correct Nepali date and its panchanga', null, async page => {
      assert.equal(await shown(page), today);
      const [month, gate] = days[today].bs_str.split(' ');
      const words = `${month} ${gate.replace(/^०/, '')}, ${days[today].bs.slice(0, 4)}`;
      assert.ok((await page.$eval('.pt-bs', n => n.textContent)).startsWith(words), words);
      assert.ok((await page.$eval('.pt-bs', n => n.textContent)).includes(days[today].vara));
      const cells = await page.$$eval('.pt-panch b', nodes => nodes.map(n => n.textContent));
      assert.deepEqual(cells.slice(0, 5), ['tithi', 'nakshatra', 'yoga', 'karana', 'moon_rashi'].map(key => days[today][key].name));
      assert.equal(await page.$$eval('.zt', nodes => nodes.length), 12);
      if (await page.$('#patro-stale')) assert.equal(await page.$eval('#patro-stale', n => getComputedStyle(n).display), 'none');
      // A राशि opens in place and the page does not move.
      await page.$eval('.zt', n => n.scrollIntoView({block: 'center', behavior: 'instant'}));
      const before = await page.evaluate(() => scrollY);
      await page.click('.zt');
      assert.equal(await page.$eval('.zt', n => n.getAttribute('aria-pressed')), 'true');
      assert.equal(await page.$eval('.pt-card', n => getComputedStyle(n).display), 'block');
      assert.equal(await page.evaluate(() => scrollY), before);
      if (process.env.PATRO_SCREENSHOT) await page.screenshot({ path: process.env.PATRO_SCREENSHOT, fullPage: true });
    });
    await test('the whole year is there: every day, its weekday, its tithi and one mark for today', null, async page => {
      const year = days[today].bs.slice(0, 4);
      const wanted = Object.keys(days).filter(iso => days[iso].bs.startsWith(year)).sort();
      assert.ok(wanted.length >= 365, 'the data covers the whole year');
      const cells = await page.$$eval('.pt-year td a', links => links.map(a => ({
        iso: a.getAttribute('href').slice(0, 10), column: a.parentElement.cellIndex, gate: a.querySelector('b').textContent,
        ad: Number(a.querySelector('i').textContent), text: a.textContent, on: a.getAttribute('aria-current')})));
      assert.deepEqual(cells.map(c => c.iso), wanted);
      for (const c of cells) {
        const day = new Date(c.iso + 'T00:00:00Z');
        assert.equal(c.column, day.getUTCDay(), c.iso);
        assert.equal(c.ad, day.getUTCDate(), c.iso);
        assert.equal(c.gate, days[c.iso].bs.slice(-2).replace(/^०/, ''), c.iso);
        assert.ok(c.text.includes(days[c.iso].tithi.name.split(' ')[1]), c.iso);
      }
      assert.deepEqual(cells.filter(c => c.on).map(c => c.iso), [today]);
      assert.equal(await page.$$eval('.pt-year table', t => t.length), 12);
      // What the print sets in heavy type stands below its month, and the day of each festival carries the dot.
      const heavy = wanted.filter(iso => (printed[iso] || {parva: []}).parva.some(([text, main]) => main && text !== 'चन्द्रोदय'));
      const below = await page.$$eval('.pt-year .pt-leaflet', n => n.map(l => [...l.querySelectorAll('.pt-feasts,.pt-fasts')].map(e => e.textContent).join(' ')));
      const feasts = await page.$$eval('.pt-year .pt-feasts a', links => links.map(a => [a.getAttribute('href').slice(0, 10), a.textContent, a.closest('.pt-leaflet').id]));
      const dotted = await page.$$eval('.pt-year td.f a', links => links.map(a => a.getAttribute('href').slice(0, 10)));
      assert.deepEqual(feasts.map(f => f[0]), dotted);
      const month = iso => Number(days[iso].bs.split('-')[1].replace(/./g, d => '०१२३४५६७८९'.indexOf(d)));
      for (const iso of heavy)
        for (const [text, main] of printed[iso].parva) if (main && text !== 'चन्द्रोदय') assert.ok(below[month(iso) - 1].includes(text), text);
      for (const [iso, text, id] of feasts) assert.equal(id, 'm' + month(iso), text);
      if (printed[today]) assert.match(await page.$eval('.pt-all .pt-hint', n => n.textContent), /राष्ट्रिय पञ्चाङ्ग/);
      for (const width of [320, 360, 768, 1280]) {
        await page.setViewport({width, height: 800});
        const wide = await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth,
          [...document.querySelectorAll('.pt-month a')].filter(a => a.scrollWidth > a.clientWidth + 1).length]);
        assert.deepEqual(wide, [0, 0], `nothing runs over at ${width}px`);
      }
    });
    await test('the page of the year marks today and a day leads to its own page', null, async page => {
      const number = days[today].bs.slice(0, 4).replace(/./g, d => '०१२३४५६७८९'.indexOf(d));
      await page.goto(new URL(number + '/', url).href, {waitUntil: 'networkidle0'});
      assert.deepEqual(await page.$$eval('[aria-current=date]', n => n.map(a => a.getAttribute('href'))), [`../${today}/`]);
      await Promise.all([page.waitForNavigation(), page.click(`a[href="../${nextDay}/"]`)]);
      assert.equal(await shown(page), nextDay);
      await Promise.all([page.waitForNavigation(), page.click('.seqnav .pv')]);
      assert.equal(await shown(page), today);
    });
    assert.ok(days[nextDay], 'tomorrow must be available for the stale-cache redirect');
    await test('a cached page redirects to the current dated calendar', nextDay, async page => {
      await page.waitForFunction(iso => location.pathname.endsWith('/' + iso + '/'), {}, nextDay);
      assert.equal(await shown(page), nextDay);
    });
    await test('exhausted calendar coverage displays a clear stale notice', expired, async page => {
      assert.equal(await page.$eval('#patro-stale', n => getComputedStyle(n).display), 'block');
      assert.match(await page.$eval('#patro-stale', n => n.textContent), /पुरानो/);
      assert.notEqual(await shown(page), expired);
    });
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
