/* The birthplace on /kundali/: typed places at home and abroad, coordinates, the map, the clock, and what is fetched. */
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const url = new URL('kundali/', process.env.ARCHIVE_TEST_URL || 'http://localhost:8262/').href;

(async () => {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  async function test(name, width, height, fn, { broken = false } = {}) {
    const context = await browser.createIncognitoBrowserContext();
    const page = await context.newPage(), errors = [], sent = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
    page.on('request', request => sent.push(request.url()));
    try {
      await page.setViewport({ width, height, hasTouch: width < 700, isMobile: width < 700 });
      await page.goto(url, { waitUntil: 'networkidle0' });
      await page.waitForSelector('#kundali.ready');
      await fn(page, sent);
      if (!broken) assert.deepEqual(errors, []);
      assert.ok(sent.every(address => new URL(address).origin === new URL(url).origin), 'nothing is asked of another site');
      console.log('PASS:', name);
    } finally { await context.close(); }
  }
  const text = (page, selector) => page.$eval(selector, n => n.textContent.replace(/\s+/g, ' ').trim());
  const until = (page, selector, part) => page.waitForFunction((s, p) => document.querySelector(s)?.textContent.includes(p), { timeout: 8000 }, selector, part);
  const place = async (page, value) => {
    await page.$eval('#k0-place', n => { n.value = ''; });
    await page.type('#k0-place', value);
  };
  const born = async (page, date = '1988/7/10', time = '10:00') => { await page.type('#k0-date', date); await page.type('#k0-tm', time); };
  const mapFiles = sent => sent.filter(address => /naksa|thau/.test(address));
  const middle = page => page.$eval('.k-land canvas', n => { const r = n.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  async function drag(page, dx, dy) {
    const [x, y] = await middle(page);
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 4 }); await page.mouse.up();
  }
  try {
    await test('a place in Nepal needs nothing of the map', 360, 740, async (page, sent) => {
      await born(page, '2055/4/15', '7:30');
      await place(page, 'पोखरा');
      assert.match(await text(page, '.k-placehint'), /^कास्की, २८\.२१° उ\., ८३\.९९° पू\.$/);
      await new Promise(done => setTimeout(done, 700));
      await page.click('#k-form .k-submit');
      assert.match(await text(page, '.k-given'), /पोखरा/);
      assert.deepEqual(mapFiles(sent), []);
    });
    await test('a city abroad brings its own clock of that day', 360, 740, async page => {
      await born(page);
      await place(page, 'Seoul');
      await until(page, '.k-placehint', 'गर्मीमा');
      assert.equal(await page.$eval('#k0-place', n => n.value), 'दक्षिण कोरिया, सियोल');
      assert.match(await text(page, '.k-placehint'), /नेपालभन्दा ४ घण्टा १५ मिनेट अगाडि थियो \(गर्मीमा अघि सारिएको घडी\)/);
      // Another day, another clock: the summer time of 1988 was over by November.
      await page.$eval('#k0-date', n => { n.value = ''; });
      await page.type('#k0-date', '1988/11/10');
      assert.match(await text(page, '.k-placehint'), /नेपालभन्दा ३ घण्टा १५ मिनेट अगाडि थियो।/);
      // Someone who knows better may say so.
      await page.click('.k-setclock');
      await page.type('#k0-off', '८');
      assert.match(await text(page, '.k-placehint'), /नेपालभन्दा २ घण्टा १५ मिनेट अगाडि/);
      await page.click('#k-form .k-submit');
      assert.match(await text(page, '.k-scroll-text'), /सियोलमा जन्म भयो/);
      // The next visit finds the same place and clock.
      await page.reload({ waitUntil: 'networkidle0' });
      await page.waitForSelector('#kundali.ready');
      assert.equal(await page.$eval('#k0-off', n => n.value), '८');
      assert.match(await text(page, '.k-placehint'), /नेपालभन्दा २ घण्टा १५ मिनेट अगाडि/);
      await place(page, 'काठमाडौं');
      assert.equal(await page.$eval('.k-clock', n => n.hidden), true);
      assert.match(await text(page, '.k-placehint'), /^काठमाडौं, २७/);
    });
    await test('coordinates are understood however they are copied', 1280, 860, async page => {
      await born(page);
      for (const [typed, expected] of [
        ['28.4923, 83.5531', /म्याग्दी जिल्ला/], ['२८.४९२३, ८३.५५३१', /म्याग्दी जिल्ला/], [`28°29'32.3"N 83°33'11.2"E`, /म्याग्दी जिल्ला/],
        ['https://www.google.com/maps/@28.4923,83.5531,12z', /म्याग्दी जिल्ला/], ['27.9881, 86.9250', /सोलुखुम्बु जिल्ला/],
        ['30.40, 80.68', /दार्चुला जिल्ला/], ['-33.87, 151.21', /अस्ट्रेलिया, .*Sydney/], ['40.71 N, 74.00 W', /संयुक्त राज्य अमेरिका, .*New York/]]) {
        await place(page, typed);
        await page.waitForFunction(was => document.querySelector('#k0-place').value !== was, { timeout: 8000 }, typed);
        assert.match(await page.$eval('#k0-place', n => n.value), expected, typed);
      }
    });
    await test('the top of a mountain is a birthplace too', 360, 740, async page => {
      await place(page, '27.9881, 86.9250');
      await page.waitForFunction(() => /जिल्ला/.test(document.querySelector('#k0-place').value), { timeout: 8000 });
      await page.click('.k-mapbtn');
      await until(page, '.k-near', 'नजिकको ठाउँ: सगरमाथा।');
      assert.match(await text(page, '.k-where'), /^सोलुखुम्बु जिल्ला/);
    });
    await test('a country offers its map; an unknown word offers the map', 360, 740, async page => {
      await place(page, 'कोरिया');
      await page.waitForSelector('.k-openmap');
      assert.deepEqual((await page.$$eval('.k-openmap', n => n.map(b => b.textContent))).sort(), ['उत्तर कोरिया', 'दक्षिण कोरिया']);
      await page.click('.k-openmap[data-cc=KR]');
      await until(page, '.k-where', 'नक्सा सारेर');
      assert.equal(await page.$eval('.k-map select', n => n.value), 'KR');
      await page.click('.k-map-close');
      await place(page, 'xyzxyz');
      await until(page, '.k-placehint', 'सूचीमा भेटिएन');
      await born(page);
      await page.click('#k-form .k-submit');
      assert.match(await text(page, '.k-err'), /पिन राख्नुहोस्/);
    });
    for (const [width, height] of [[360, 740], [740, 360], [1280, 860]]) await test(`the map: Nepal, a village, a neighbour, at ${width}×${height}`, width, height, async (page, sent) => {
      await born(page, '2055/4/15', '7:30');
      const scroll = await page.evaluate(() => { document.querySelector('.k-mapbtn').scrollIntoView({ block: 'center', behavior: 'instant' }); return scrollY; });
      await page.click('.k-mapbtn');
      await until(page, '.k-where', 'नक्सा सारेर');
      assert.equal(await page.$eval('.k-map .k-submit', n => n.disabled), true, 'nothing is chosen before the map has moved');
      assert.deepEqual(mapFiles(sent).filter(address => /\/NP\//.test(address)), [], 'villages wait until the map is near');
      const land = await page.$eval('.k-land', n => { const r = n.getBoundingClientRect(); return [r.width, r.height]; });
      assert.ok(land[0] >= Math.min(width * .5, 600) && land[1] >= Math.min(height * .5, 400), `room for the map: ${land}`);
      assert.ok(await page.$eval('.k-map', n => n.scrollWidth <= n.clientWidth && n.scrollHeight <= n.clientHeight + 1));
      for (let i = 0; i < 5; i++) await page.click('.k-zoom button');
      await drag(page, 40, 30);
      await page.waitForFunction(() => /जिल्ला/.test(document.querySelector('.k-where').textContent) && /नजिकको ठाउँ/.test(document.querySelector('.k-near').textContent), { timeout: 8000 });
      const shown = await text(page, '.k-where');
      // Arrow keys move it too; a second person's finger is not needed to come nearer.
      await page.focus('.k-land canvas');
      for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp');
      await page.keyboard.press('+');
      await page.waitForFunction(was => document.querySelector('.k-where').textContent !== was, {}, shown);
      await page.type('.k-map input', 'हाम्रो गाउँ');
      await page.click('.k-map .k-submit');
      await page.waitForFunction(() => !document.querySelector('.k-map').open);
      assert.equal(await page.$eval('#k0-place', n => n.value), 'हाम्रो गाउँ');
      assert.equal(await page.evaluate(() => scrollY), scroll, 'the page stays where it was');
      await page.click('#k-form .k-submit');
      assert.match(await text(page, '.k-scroll-text'), /हाम्रो गाउँमा जन्म भयो/);
    });
    await test('across the border the pin takes the neighbour and its clock', 1280, 860, async page => {
      await born(page, '1995/1/10');
      await page.click('.k-mapbtn');
      await until(page, '.k-where', 'नक्सा सारेर');
      await drag(page, 250, -250); // the pin comes to rest in the plains of India
      await until(page, '.k-where', 'भारत');
      assert.match(await text(page, '.k-near'), /नेपालभन्दा १५ मिनेट पछाडि थियो/);
      await page.click('.k-map .k-submit');
      await page.waitForFunction(() => !document.querySelector('.k-map').open);
      assert.match(await page.$eval('#k0-place', n => n.value), /^भारत, /);
    });
    await test('two fingers bring the map nearer', 360, 740, async page => {
      await page.click('.k-mapbtn');
      await until(page, '.k-where', 'नक्सा सारेर');
      const [x, y] = await middle(page), client = await page.target().createCDPSession();
      const touch = (type, gap) => client.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x - gap, y, id: 0 }, { x: x + gap, y, id: 1 }] });
      await touch('touchStart', 20);
      for (const gap of [40, 70, 100, 140]) await touch('touchMove', gap);
      await touch('touchEnd');
      await until(page, '.k-where', 'जिल्ला');
    });
    await test('what an earlier visit kept outside the list is still there', 360, 740, async page => {
      await page.evaluate(() => localStorage.setItem('kundali-form-v2', JSON.stringify({ pair: false, state: [{ name: '', date: '2050/1/1', tm: '6:10', notime: false,
        place: '', custom: true, placename: 'Delhi', lat: '28.6', lon: '77.2', off: '5.5', cal: 'bs', ampm: 'am' }] })));
      await page.reload({ waitUntil: 'networkidle0' });
      await page.waitForSelector('#kundali.ready');
      assert.equal(await page.$eval('#k0-place', n => n.value), 'Delhi');
      assert.equal(await page.$eval('#k0-off', n => n.value), '5.5');
      await page.click('#k-form .k-submit');
      assert.match(await text(page, '.k-scroll-text'), /Delhi मा जन्म भयो/);
    });
    await test('without the map the page says so and still works', 360, 740, async page => {
      await page.setRequestInterception(true);
      page.on('request', request => (/naksa-/.test(request.url()) ? request.abort() : request.continue()));
      await born(page, '2055/4/15', '7:30');
      await page.click('.k-mapbtn');
      await until(page, '.k-placehint', 'नक्सा आउन सकेन');
      await place(page, 'पोखरा');
      await page.click('#k-form .k-submit');
      assert.match(await text(page, '.k-given'), /पोखरा/);
    }, { broken: true });
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
