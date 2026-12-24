/* Run after build_site + Pagefind, against a local preview. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const base = process.env.ARCHIVE_TEST_URL || 'http://127.0.0.1:8149/';
const capture = process.env.JOURNEY_SCREENSHOTS;
(async () => {
  const browser = await puppeteer.launch({headless: 'new', args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    const errors = [];
    // Puppeteer 21 loses a tab that switches to a prerendered page; follow links the ordinary way.
    await (await page.createCDPSession()).send('Page.setPrerenderingAllowed', {isAllowed: false});
    page.on('pageerror', error => errors.push(error.message));
    const visit = async route => {
      const response = await page.goto(new URL(route, base).href, {waitUntil: 'networkidle2'});
      assert.ok([200, 304].includes(response.status()), `${route}: ${response.status()}`);
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${route}: overflow`);
    };
    const follow = async selector => {
      await Promise.all([page.waitForNavigation({waitUntil: 'networkidle2'}), page.click(selector)]);
    };
    const shot = async name => {
      if (capture) {
        await page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
        fs.mkdirSync(capture, {recursive: true});
        await page.screenshot({path: path.join(capture, `journey-${name}.png`), fullPage: false});
      }
    };
    for (const width of [1440, 390, 320]) {
      await page.setViewport({width, height: 1000});
      await visit('');
      await page.evaluate(() => {localStorage.setItem('theme', 'light'); document.documentElement.dataset.theme = 'light';});
      assert.equal(await page.$('.reading-invitation'), null);
      const frame = await page.$eval('header.site', el => ({x: el.getBoundingClientRect().x, width: el.getBoundingClientRect().width}));
      await shot(`home-${width}`);
      await page.click('.library-link');
      assert.equal(await page.evaluate(() => location.hash), '#library');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'library');
      await page.waitForFunction(() => Math.abs(document.querySelector('#library').getBoundingClientRect().top) < 40);
      await shot(`library-${width}`);
      await page.evaluate(() => {history.replaceState(null, '', location.pathname); window.scrollTo({top: 0, behavior: 'instant'});});
      await page.type('#q', 'muna madan');
      await page.waitForSelector('#results a');
      if (width < 761) {
        assert.ok(await page.$eval('#results', el => el.getBoundingClientRect().top < innerHeight), 'Search results must follow controls on a phone');
      }
      await page.waitForFunction(() => !document.querySelector('#ft').textContent.includes('खोज्दै'));
      await shot(`search-${width}`);
      await page.$eval('#q', el => {el.value = ''; el.dispatchEvent(new Event('input', {bubbles: true}));});
      assert.notEqual(await page.$eval('.home-browse', el => getComputedStyle(el).display), 'none');
      await follow('.home-sec > header > a[href="authors/"]');
      // Everyone together: one line, the whole width, and a press on a face finds that person.
      await page.waitForFunction(() => [...document.querySelectorAll('.gathering img')].every(i => i.complete && i.naturalWidth));
      await page.waitForFunction(() => !document.documentElement.classList.contains('quick'));
      const picture = await page.evaluate(() => {
        const nav = document.querySelector('.gathering'), box = nav.getBoundingClientRect();
        nav.scrollIntoView({block: 'center', behavior: 'instant'});
        return {over: document.documentElement.scrollWidth - innerWidth, wide: box.width / document.querySelector('.page-head').getBoundingClientRect().width,
          names: nav.innerText.trim(), faces: [...nav.querySelectorAll('a')].map(a => {
            const {left, width, bottom, height} = a.querySelector('img').getBoundingClientRect();
            const face = document.elementFromPoint(left + width / 2, bottom - height * .5);
            return [face?.closest('a')?.hash, a.hash, Math.round(bottom)];
          })};
      });
      assert.ok(picture.faces.length > 10);
      assert.deepEqual(picture.faces.map(f => f[0]), picture.faces.map(f => f[1]));
      assert.equal(new Set(picture.faces.map(f => f[2])).size, 1, 'all stand on one line');
      assert.deepEqual([picture.over, picture.names], [0, '']);
      assert.ok(Math.abs(picture.wide - 1) < .01);
      await follow('#devkota h3 a[href="devkota/"]');
      await page.type('#q', 'yatri');
      await follow('a.row-link[href="yatri/"]');
      assert.ok(page.url().endsWith('/authors/devkota/yatri/'));
      assert.equal(await page.$eval('h1', el => el.textContent), 'यात्री');
      const readerFrame = await page.$eval('header.site', el => ({x: el.getBoundingClientRect().x, width: el.getBoundingClientRect().width}));
      assert.deepEqual(readerFrame, frame, 'Masthead must stay fixed across discovery and reading');
      await shot(`reader-${width}`);
      await follow('.return-to-author a');
      assert.ok(page.url().endsWith('/authors/devkota/'));
      assert.ok(await page.$('label[for=q]'));
      assert.ok(await page.$('.section-index a[href="#kavita"]'));
      await shot(`author-${width}`);
      assert.ok(await page.$('#kavita .book h3 a[href^="../../collections/"]'));
      await follow('.crumb a[href="../"]');
      assert.ok(page.url().endsWith('/authors/'));
      assert.ok(await page.$('#authors-heritage'));
      assert.ok(await page.$('#authors-contributions'));
      await visit('authors/devkota/pramithas/1/');
      await shot(`chapter-${width}`);
      await follow('.crumb a[href="../"]');
      assert.ok(await page.$('ol.toc a'));
    }
    await page.setViewport({width: 390, height: 1000});
    await visit('');
    await page.click('#themed');
    assert.equal(await page.$eval('html', el => el.dataset.theme), 'dark');
    await shot('home-dark');
    await visit('authors/devkota/yatri/');
    await shot('reader-dark');
    await page.goto(new URL('', base).href);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'skip-link');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'main-content');
    assert.deepEqual(errors, []);
    console.log('PASS: search-first home → authors → author → reader; chapter → contents; fixed masthead; 1440/390/320px; dark mode; keyboard navigation');
  } finally { await browser.close(); }
})().catch(error => {console.error(error); process.exitCode = 1;});
