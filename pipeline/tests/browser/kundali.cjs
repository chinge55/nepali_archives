/* The birth chart: the form, the chart in its place, a pair, and what stays in the browser. */
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const url = new URL('kundali/', process.env.ARCHIVE_TEST_URL || 'http://localhost:8262/').href;

(async () => {
  // The scenarios run side by side, each in a browser of its own: pages of one browser wait for each other.
  const waiting = [], test = (...scenario) => waiting.push(scenario);
  async function run(name, width, fn) {
    const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
    const page = await browser.newPage(), errors = [], sent = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
    page.on('request', request => sent.push(request.method() + ' ' + request.url()));
    try {
      page.setDefaultTimeout(10000);
      await page.setViewport({ width, height: 800 });
      await page.goto(url, { waitUntil: 'networkidle0' });
      await page.waitForSelector('#kundali.ready');
      await fn(page, sent, errors);
      assert.deepEqual(errors, []);
      console.log('PASS:', name);
    } catch (error) { error.message = `${name}: ${error.message}`; throw error;
    } finally { await browser.close(); }
  }
  async function person(page, i, [name, date, time, place]) {
    await page.type(`#k${i}-name`, name);
    await page.type(`#k${i}-date`, date);
    await page.type(`#k${i}-tm`, time);
    await page.type(`#k${i}-place`, place);
  }
  const one = ['आशा', '2055/4/15', '7:30', 'काठमाडौं'], two = ['रोहन', '2052/9/3', '18:10', 'पोखरा'];
  const visible = (page, selector) => page.$eval(selector, n => n.getClientRects().length > 0);
  test('चिना has its own place in the menu', 1280, async page => {
    assert.equal(await page.$eval('header nav [aria-current=page]', n => n.textContent), 'चिना');
    assert.equal(await page.$$eval('.k-empty text:not(.n)', n => n.length), 12);
  });
  for (const width of [360, 1280]) test(`the chart takes the place of the form at ${width}px`, width, async (page, sent) => {
    assert.ok(!sent.some(request => /astronomy|engine\/(?:kundali|areas|sky|angas)|padhna/.test(request)), 'the form opens without the engine');
    await person(page, 0, one);
    await page.waitForNetworkIdle({ idleTime: 300 }); // the engine came when the form was touched
    assert.equal(sent.filter(request => request.includes('astronomy')).length > 0, true);
    const asked = sent.length;
    await page.click('.k-submit');
    assert.equal(await visible(page, '#k-form'), false);
    const top = await page.$eval('.k-given', n => n.getBoundingClientRect().top);
    assert.ok(top >= 0 && top < 700, `the result begins in view (${top})`);
    assert.equal(await page.$eval('.k-given p', n => n.textContent), 'आशा श्रावण १५, २०५५, बिहान ७:३०, काठमाडौं');
    const text = await page.$eval('.k-scroll-text', n => n.textContent.replace(/\s+/g, ' '));
    for (const word of ['स्वाती नक्षत्र', 'सिंह लग्न', 'तुला']) assert.ok(text.includes(word), word);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click('.k-area summary');
    assert.ok(await page.$eval('.k-area', n => n.open));
    assert.equal(sent.length, asked, 'working out the chart asks the network for nothing');
    assert.ok(!sent.some(request => /2055|1998|%E0%A4%86%E0%A4%B6/.test(request)), 'birth details never leave in an address');
    // Back to the details, everything still filled in.
    await page.click('.k-edit');
    assert.equal(await visible(page, '#k-result'), false);
    assert.equal(await page.$eval('#k0-date', n => n.value), '2055/4/15');
  });
  for (const width of [360, 1280]) test(`the chart can be asked how it is read at ${width}px`, width, async page => {
    await person(page, 0, one);
    await page.click('.k-submit');
    const said = () => page.$$eval('.k-help:not([hidden])', n => n.map(p => p.textContent.replace(/\s+/g, ' ')).join('|'));
    const middle = selector => page.$eval(selector, n => {
      const box = n.getBoundingClientRect();
      scrollTo({ top: scrollY + box.top + box.height / 2 - innerHeight / 2, behavior: 'instant' });
      return scrollY;
    });
    const still = async (top, what) => assert.ok(Math.abs(await page.evaluate(() => scrollY) - top) <= 1, `${what} leaves the page where it is`);
    assert.equal(await said(), '', 'nothing is explained before somebody asks');
    // Every house answers with its own sign, and the page and the pressed house stay in sight.
    const signs = ['सिंह', 'कन्या', 'तुला', 'वृश्चिक', 'धनु', 'मकर', 'कुम्भ', 'मीन', 'मेष', 'वृष', 'मिथुन', 'कर्कट'];
    const top = await middle('#k-result .k-chart');
    for (let h = 1; h <= 12; h++) {
      const [x, y] = await page.$eval(`.k-h[data-h="${h}"]`, n => {
        const box = n.getBoundingClientRect();
        return [box.x + box.width / 2, box.y + box.height / 2];
      });
      // The foot of the chart may lie under the help for another house: a reader closes that first.
      if (await page.evaluate((x, y) => Boolean(document.elementFromPoint(x, y).closest('.k-help')), x, y)) await page.keyboard.press('Escape');
      await page.mouse.click(x, y);
      await page.waitForSelector(`.k-h.on[data-h="${h}"]`);
      const text = await said();
      assert.ok(text.includes(`${signs[h - 1]} राशि`), `house ${h}: ${text}`);
      assert.ok(await page.evaluate((x, y) => Boolean(document.elementFromPoint(x, y).closest('.k-h.on')), x, y), `house ${h} is not hidden by its own help`);
      await still(top, `house ${h}`);
    }
    assert.match(await said(), /सूर्य: आत्मबल/, 'the last house pressed holds the Sun');
    await page.keyboard.press('Escape');
    assert.equal(await said(), '');
    // Step by step, to the running dasha.
    const guide = await middle('.k-howto .k-guide');
    await page.click('.k-howto .k-guide');
    await page.waitForSelector('.k-chart.numbered');
    for (let i = 0; i < 5; i++) await page.click('.k-guide.next');
    assert.match(await said(), /दशा.*६ \/ ६/);
    assert.equal(await page.$('.k-guide.next'), null);
    assert.equal(await page.$('.k-chart.numbered'), null, 'the numbers of the houses belong to the first step');
    await still(guide, 'the guide');
    await page.click('.k-help-close');
    // Every marked word has its meaning.
    const words = await page.$$eval('.k-word', n => n.map(w => w.dataset.word));
    assert.ok(words.length >= 13, `${words.length} words`);
    for (const word of words) {
      await page.$eval(`[data-word="${word}"]`, n => n.click());
      await page.waitForSelector(`[data-word="${word}"][aria-expanded=true]`);
      assert.ok((await said()).length > 40, word);
    }
    await page.$eval(`[data-word="${words.at(-1)}"]`, n => n.click());
    assert.equal(await said(), '', 'a second press closes it');
    // By keyboard the chart is one stop, and the arrows go round it.
    await page.$eval('.k-h[tabindex="0"]', n => n.focus());
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Enter');
    assert.match(await said(), /दोस्रो घर/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  test('without a birth time the houses are read from the Moon', 360, async page => {
    await page.type('#k0-date', one[1]);
    await page.click('[name=notime]');
    await page.type('#k0-place', one[3]);
    await page.click('.k-submit');
    await page.$eval('.k-h[data-h="1"]', n => n.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await page.waitForSelector('.k-h.on');
    const text = await page.$eval('.k-pair>.k-help', n => n.textContent);
    assert.ok(text.includes('चन्द्र राशिलाई पहिलो घर मानिएको छ') && text.includes('तुला राशि'), text);
  });
  test('help that cannot be fetched says so, and comes at the next press', 360, async (page, sent, errors) => {
    await page.setRequestInterception(true);
    let away = true;
    page.on('request', request => (away && request.url().includes('/padhna.js') ? request.abort() : request.continue()));
    await person(page, 0, one);
    await page.click('.k-submit');
    const press = () => page.$eval('.k-h[data-h="4"]', n => n.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    await press();
    await page.waitForFunction(() => /ल्याउन सकिएन/.test(document.querySelector('.k-pair>.k-help').textContent));
    away = false;
    await press();
    await page.waitForFunction(() => /चौथो घर/.test(document.querySelector('.k-pair>.k-help').textContent));
    errors.splice(0, errors.length, ...errors.filter(e => !/Failed to load resource/.test(e)));
  });
  test('on a slow line the button waits for the engine, and writes one chart', 360, async page => {
    let held;
    await page.setRequestInterception(true);
    page.on('request', request => (!held && request.url().includes('astronomy') ? held = request : request.continue()));
    await person(page, 0, one);
    await page.click('.k-submit');
    await page.click('.k-submit');
    assert.match(await page.$eval('.k-submit', n => n.textContent), /लेखिँदै/);
    assert.equal(await visible(page, '#k-form'), true);
    await held.continue();
    await page.waitForSelector('#k-result:not([hidden]) .k-chart');
    assert.equal(await page.$$eval('.k-given p span', n => n.length), 1);
    await page.click('.k-edit');
    assert.equal(await page.$eval('.k-submit', n => n.textContent), 'चिना लेख्नुहोस्');
  });
  test('an engine that cannot be fetched is told, and the next press brings it', 360, async (page, sent, errors) => {
    await page.setRequestInterception(true);
    let away = true;
    page.on('request', request => (away && request.url().includes('/engine/') ? request.abort() : request.continue()));
    await person(page, 0, one);
    await page.click('.k-submit');
    await page.waitForFunction(() => /ल्याउन सकिएन/.test(document.querySelector('.k-err').textContent));
    assert.equal(await page.$eval('#k0-date', n => n.value), '2055/4/15', 'nothing typed is lost');
    away = false;
    await page.click('.k-submit');
    await page.waitForSelector('#k-result:not([hidden]) .k-chart');
    errors.splice(0, errors.length, ...errors.filter(e => !/Failed to load resource/.test(e)));
  });
  test('details kept from an earlier visit are written at once', 360, async page => {
    await person(page, 0, one);
    await page.click('.k-submit');
    await page.waitForSelector('#k-result:not([hidden]) .k-chart');
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('.k-submit');
    await page.waitForSelector('#k-result:not([hidden]) .k-chart');
    assert.match(await page.$eval('.k-given p', n => n.textContent), /^आशा श्रावण १५, २०५५/);
  });
  test('a pair gets three tabs and the matching', 360, async page => {
    await person(page, 0, one);
    await page.click('.k-ptab.pair');
    await person(page, 1, two);
    await page.click('.k-submit');
    assert.deepEqual(await page.$$eval('.k-rtab', n => n.map(t => t.textContent)), ['आशाको चिना', 'रोहनको चिना', 'गुण मिलन']);
    await page.click('.k-rtab[data-i=m]');
    assert.match(await page.$eval('.k-big', n => n.textContent), /छत्तीस गुणमध्ये [०-९]+ मिल्छन्/);
    assert.equal(await page.$$eval('.k-given p span', n => n.length), 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  test('a missing date is asked for beside the form, and nothing folds', 360, async page => {
    await page.click('.k-submit');
    assert.equal(await page.$eval('.k-err', n => n.textContent), 'जन्म मिति लेख्नुहोस्।');
    assert.equal(await visible(page, '#k-form'), true);
    await page.click('[name=notime]');
    assert.equal(await visible(page, '#k0-tm'), false);
    assert.equal(await visible(page, '#k0-off'), false, 'the clock is asked for only when it is in doubt');
  });
  const workers = Number(process.env.WORKERS) || Math.min(4, require('node:os').cpus().length);
  await Promise.all(Array.from({ length: workers }, async () => { while (waiting.length) await run(...waiting.shift()); }));
})().catch(error => { console.error(error); process.exitCode = 1; });
