/* The birth chart: the form, the chart in its place, a pair, and what stays in the browser. */
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const url = new URL('kundali/', process.env.ARCHIVE_TEST_URL || 'http://localhost:8262/').href;

(async () => {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  async function test(name, width, fn) {
    const context = await browser.createIncognitoBrowserContext();
    const page = await context.newPage(), errors = [], sent = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (['error', 'warning'].includes(message.type())) errors.push(message.text()); });
    page.on('request', request => sent.push(request.method() + ' ' + request.url()));
    try {
      await page.setViewport({ width, height: 800 });
      await page.goto(url, { waitUntil: 'networkidle0' });
      await page.waitForSelector('#kundali.ready');
      await fn(page, sent);
      assert.deepEqual(errors, []);
      console.log('PASS:', name);
    } finally { await context.close(); }
  }
  async function person(page, i, [name, date, time, place]) {
    await page.type(`#k${i}-name`, name);
    await page.type(`#k${i}-date`, date);
    await page.type(`#k${i}-tm`, time);
    await page.type(`#k${i}-place`, place);
  }
  const one = ['आशा', '2055/4/15', '7:30', 'काठमाडौं'], two = ['रोहन', '2052/9/3', '18:10', 'पोखरा'];
  const visible = (page, selector) => page.$eval(selector, n => n.getClientRects().length > 0);
  try {
    await test('चिना has its own place in the menu', 1280, async page => {
      assert.equal(await page.$eval('header nav [aria-current=page]', n => n.textContent), 'चिना');
      assert.equal(await page.$$eval('.k-empty text:not(.n)', n => n.length), 12);
    });
    for (const width of [360, 1280]) await test(`the chart takes the place of the form at ${width}px`, width, async (page, sent) => {
      await person(page, 0, one);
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
    await test('a pair gets three tabs and the matching', 360, async page => {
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
    await test('a missing date is asked for beside the form, and nothing folds', 360, async page => {
      await page.click('.k-submit');
      assert.equal(await page.$eval('.k-err', n => n.textContent), 'जन्म मिति लेख्नुहोस्।');
      assert.equal(await visible(page, '#k-form'), true);
      await page.click('[name=notime]');
      assert.equal(await visible(page, '#k0-tm'), false);
      await page.click('[name=custom]');
      assert.equal(await visible(page, '#k0-place'), false);
      assert.equal(await visible(page, '[name=lat]'), true);
    });
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
