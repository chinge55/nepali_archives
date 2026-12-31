// Reload and Back must show the same works again on the longest lists, and only a
// resting mouse may prepare pages the reader has not opened. Rows are over 60 px tall; a shift of
// some 15 px at each return can come from the web font arriving.
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const base = process.env.ARCHIVE_TEST_URL || 'http://127.0.0.1:8262/';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const browser = await puppeteer.launch({headless: 'new', args: ['--no-sandbox', '--disable-features=BackForwardCache']});
  try {
    const cases = [[320, 640, true], [390, 844, true], [1280, 800, false]].flatMap(size =>
      ['authors/devkota/', 'genres/kavita/', 'authors/devkota/#nibandha'].map(route => [...size, route]));
    await Promise.all(cases.map(async ([width, height, touch, route]) => {
      const context = await browser.createIncognitoBrowserContext(), page = await context.newPage();
      const place = index => page.evaluate(index => Math.round(
        document.querySelectorAll('main .group a[href]')[index].getBoundingClientRect().top), index);
      await (await page.createCDPSession()).send('Page.setPrerenderingAllowed', {isAllowed: false});
      await page.setViewport({width, height, isMobile: touch, hasTouch: touch});
      const [path, jump] = route.split('#');
      const response = await page.goto(new URL(path, base).href, {waitUntil: 'load'});
      assert.ok(response.ok(), route);
      await page.waitForFunction(() => !document.documentElement.classList.contains('quick'));
      if (jump) await page.$eval(`a[href="#${jump}"]`, link => link.click());
      else await page.evaluate(() => scrollTo({top: document.body.scrollHeight * .6, behavior: 'instant'}));
      await pause(1500);
      const index = await page.evaluate(() => [...document.querySelectorAll('main .group a[href]')]
        .findIndex(link => link.getBoundingClientRect().top > 60));
      assert.ok(index > 0, `${route} at ${width}: the list did not scroll`);
      let before = await place(index);
      await page.reload({waitUntil: 'load'}); await pause(1000);
      assert.ok(Math.abs(await place(index) - before) < 30, `${route} at ${width}: reload moved the list`);
      before = await place(index);   // judge each return by itself
      await Promise.all([page.waitForNavigation(), page.evaluate(index =>
        document.querySelectorAll('main .group a[href]')[index].click(), index)]);
      await page.goBack({waitUntil: 'load'}); await pause(1000);
      assert.ok(Math.abs(await place(index) - before) < 30, `${route} at ${width}: Back moved the list`);
      await context.close();
    }));
    for (const [name, viewport, route, selector, prepared] of [
      ['phone', {width: 390, height: 844, isMobile: true, hasTouch: true}, 'authors/devkota/', 'ul.works a[href]', false],
      ['mouse on a search link', {width: 1280, height: 800}, 'stats/', 'a[href*="?q="]', false],
      ['mouse on a work', {width: 1280, height: 800}, 'authors/devkota/', 'ul.works a[href]', true],
    ]) {
      const page = await browser.newPage(), cdp = await page.createCDPSession(), attempts = [];
      await page.setViewport(viewport);
      // A test machine may have no mouse, so answer that one question for this reader.
      const mouse = !viewport.hasTouch;
      await page.evaluateOnNewDocument(mouse => {
        const ask = window.matchMedia.bind(window);
        window.matchMedia = query => query.includes('hover:hover') ? {matches: mouse} : ask(query);
      }, mouse);
      await cdp.send('Preload.enable');
      cdp.on('Preload.prerenderStatusUpdated', event => attempts.push(event));
      await page.goto(new URL(route, base).href, {waitUntil: 'networkidle0'});
      await page.$eval(selector, link => link.scrollIntoView({block: 'center', behavior: 'instant'}));
      if (!mouse) await pause(1500); else { await page.hover(selector); await pause(900); }
      const rules = await page.$$eval('script[type=speculationrules]', scripts => scripts.length);
      assert.equal(attempts.length > 0, prepared, `${name}: ${attempts.length} prepared`);
      assert.equal(rules, mouse ? 1 : 0, name);
      await page.close();
    }
    // The logo moves only while the mouse is on it: nothing moves above a poem that is being read.
    const page = await browser.newPage();
    await page.goto(new URL('about.html', base).href, {waitUntil: 'load'});
    await page.evaluate(() => { window.moves = 0; new MutationObserver(list => { window.moves += list.length; })
      .observe(document.querySelector('.brand-mark'), {attributes: true, attributeFilter: ['style']}); });
    await page.hover('.brand'); await page.waitForFunction(() => window.moves > 5);
    await page.mouse.move(600, 500); await pause(200);
    const moved = await page.evaluate(() => window.moves); await pause(2500);
    assert.equal(await page.evaluate(() => window.moves), moved, 'the logo went on moving after the mouse had left');
    console.log('list return, page preparation and the resting logo passed');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
