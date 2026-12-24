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
    for (const [width, from] of [[360, ''], [1280, ''], [360, today + '/'], [1280, today + '/']]) {
      await test(`the month turns in place at ${width}px on /patro/${from && 'day/'}`, null, async page => {
        await page.setViewport({width, height: 800});
        await page.goto(new URL(from, url).href, {waitUntil: 'networkidle0'});
        const address = page.url();
        const state = () => page.evaluate(() => ({title: document.querySelector('.pt-sheet caption').firstChild.textContent.trim(),
          span: document.querySelector('.pt-sheet caption span').textContent, tables: document.querySelectorAll('.pt-sheet table').length,
          days: [...document.querySelectorAll('.pt-sheet td a')].map(a => new URL(a.href).pathname.slice(-11, -1)),
          on: [...document.querySelectorAll('.pt-sheet [aria-current]')].map(a => new URL(a.href).pathname.slice(-11, -1)),
          pv: getComputedStyle(document.querySelector('.pt-turn .pv')).visibility, nx: getComputedStyle(document.querySelector('.pt-turn .nx')).visibility,
          now: getComputedStyle(document.querySelector('.pt-turn .now')).visibility, scroll: scrollY,
          boxes: ['.pv', '.nx'].map(s => { const r = document.querySelector('.pt-turn ' + s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }),
          note: (document.querySelector('.pt-sheet').lastElementChild.textContent.match(/राष्ट्रिय पञ्चाङ्ग/) || [''])[0],
          wide: document.documentElement.scrollWidth - innerWidth}));
        const press = async (selector, title) => {
          await page.click('.pt-turn ' + selector);
          await page.waitForFunction(t => document.querySelector('.pt-sheet caption').firstChild.textContent.trim() !== t, {timeout: 5000}, title);
          return state();
        };
        await page.$eval('.pt-turn', n => n.scrollIntoView({block: 'center', behavior: 'instant'}));
        const start = await state();
        assert.deepEqual(start.on, [today]);
        assert.ok(start.boxes.every(b => b[2] >= 44 && b[3] >= 44), 'large enough for a thumb');
        // Forward to the last month the calendar has, then back again to the first.
        let at = start, seen = [start];
        while (at.nx === 'visible') { at = await press('.nx', at.title); seen.push(at); }
        assert.ok(seen.length > 12, 'the calendar goes on through the next year');
        while (at.pv === 'visible') { const last = at; at = await press('.pv', at.title); if (last.days[0] <= start.days[0]) seen.unshift(at); }
        const all = seen.flatMap(s => s.days);
        assert.deepEqual(all, Object.keys(days).filter(iso => iso >= all[0] && iso <= all.at(-1)).sort(), 'every day once, in order');
        for (const s of seen) {
          assert.equal(s.tables, 1);
          assert.equal(s.wide, 0);
          assert.deepEqual(s.boxes, start.boxes, 'the buttons keep their place');
          assert.equal(s.scroll, start.scroll, 'the page stays where it was');
          assert.deepEqual(s.on, s.days.includes(today) ? [today] : []);
          assert.equal(s.title.split(' ').at(-1), days[s.days[0]].bs.slice(0, 4), s.title);
          assert.equal(Boolean(s.note), days[s.days[0]].bs.slice(0, 4) !== days[today].bs.slice(0, 4), 'a month of another year names its source');
          const [a, b] = [s.days[0].slice(0, 4), s.days.at(-1).slice(0, 4)].map(y => y.replace(/./g, d => '०१२३४५६७८९'[d]));
          assert.equal((s.span.match(/[०-९]{4}/g) || []).join(), a === b ? a : `${a},${b}`, s.title);
        }
        assert.equal(page.url(), address, 'the reader is still on the same page');
        // Back to today.
        if (from) await Promise.all([page.waitForNavigation(), page.click('.pt-turn .now')]);
        else {
          assert.equal(start.now, 'hidden');
          const back = await press('.now', at.title);
          assert.deepEqual([back.title, back.days, back.now], [start.title, start.days, 'hidden']);
        }
        assert.deepEqual((await state()).on, [today]);
        // A day of another month leads to its own page.
        const next = await press('.nx', start.title);
        await Promise.all([page.waitForNavigation(), page.click('.pt-sheet td a')]);
        assert.equal(await shown(page), next.days[0]);
      });
    }
    await test('the name of the month and its buttons never meet', null, async page => {
      await page.goto(new URL(today + '/', url).href, {waitUntil: 'networkidle0'});
      for (let turns = 0; turns < 12; turns++) {
        for (const width of [320, 360, 414, 576, 577, 768, 832, 833, 1000, 1152, 1153, 1440]) {
          await page.setViewport({width, height: 900});
          const [gap, cut] = await page.evaluate(() => {
            const caption = document.querySelector('.pt-sheet caption'), range = document.createRange();
            const right = node => { range.selectNodeContents(node); return Math.max(...[...range.getClientRects()].map(r => r.right)); };
            return [document.querySelector('.pt-turn').getBoundingClientRect().left - Math.max(right(caption.firstChild), right(caption.querySelector('span'))),
              [...document.querySelectorAll('.pt-turn a')].some(a => a.scrollWidth > a.clientWidth)];
          });
          assert.ok(gap >= 6 && !cut, `${await page.$eval('.pt-sheet caption', n => n.textContent)} at ${width}px: ${gap}`);
        }
        const title = await page.$eval('.pt-sheet caption', n => n.firstChild.textContent);
        await page.click('.pt-turn .nx');
        await page.waitForFunction(t => document.querySelector('.pt-sheet caption').firstChild.textContent !== t, {timeout: 5000}, title);
      }
    });
    await test('without scripts the buttons lead to the month in its year', null, async page => {
      await page.setJavaScriptEnabled(false);
      await page.goto(url, {waitUntil: 'networkidle0'});
      await Promise.all([page.waitForNavigation(), page.click('.pt-turn .nx')]);
      assert.match(page.url(), /\/patro\/\d{4}\/#m\d+$/);
      assert.ok(await page.$(new URL(page.url()).hash));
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
