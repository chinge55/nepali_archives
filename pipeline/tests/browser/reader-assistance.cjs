// Run against a build made with --reader-assistance. Uses the existing Puppeteer harness.
const assert = require('node:assert/strict');
const path = require('node:path');
const puppeteer = require('puppeteer');
const base = process.env.ARCHIVE_TEST_URL || 'http://127.0.0.1:8262/';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const browser = await puppeteer.launch({headless: 'new', args: ['--no-sandbox']});
  try {
    const page = await browser.newPage();
    await browser.defaultBrowserContext().overridePermissions(new URL(base).origin, ['clipboard-read', 'clipboard-write']);
    const errors = [];
    const providerLoads = [];
    page.on('request', req => {
      if (req.url().endsWith('/reader-assistance/service.js')) providerLoads.push(req.url());
    });
    page.on('pageerror', e => errors.push(e.message));
    const visit = (work, suffix = '') => page.goto(base + 'authors/devkota/' + work + '/' + suffix);
    const waitState = state => page.waitForSelector('.ra-panel:not([hidden])[data-state="' + state + '"]');
    const read = () => page.$eval('.ra-answer', el => el.textContent);
    const tap = selector => page.$eval(selector, el => el.click());
    const fit = () => page.evaluate(() => {
      const r = document.querySelector('.ra-panel').getBoundingClientRect();
      return r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
        document.documentElement.scrollWidth <= innerWidth;
    });
    async function select(text) {
      await page.evaluate(value => {
        const walker = document.createTreeWalker(document.querySelector('.work'), NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode()) && !node.data.includes(value)) {}
        const r = new Range();
        const start = node.data.indexOf(value);
        r.setStart(node, start);
        r.setEnd(node, start + value.length);
        node.parentElement.scrollIntoView({block: 'center', behavior: 'instant'});
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
      }, text);
      await page.waitForSelector('.ra-selection', {visible: true});
    }
    const shot = name => process.env.READER_SCREENSHOTS &&
      page.screenshot({path: path.join(process.env.READER_SCREENSHOTS, name + '.png')});
    const spinner = () => page.$eval('.ra-answer', e => getComputedStyle(e, '::before').animationName);
    async function checkSticky() {
      await page.evaluate(() => document.fonts.ready);
      const [first, second] = await page.$$eval('.ra-margin', els =>
        els.slice(0, 2).map(e => e.getBoundingClientRect().top + scrollY));
      const boundary = await page.evaluate(() => visualViewport.height / 3);
      const rectsAt = async y => page.evaluate(async top => {
        scrollTo({top, behavior:'instant'});
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return [...document.querySelectorAll('.ra-passage')].slice(0, 2).map(b => b.getBoundingClientRect().top);
      }, y);
      const before = Math.floor(second - boundary - 50);
      const originalTop = Math.max(6, first - before);
      assert.ok(Math.abs((await rectsAt(before))[0] - originalTop) < 2, 'button remains available before handoff');
      const [moving] = await rectsAt(second - boundary - 22);
      assert.ok(moving < originalTop && moving > -44, 'previous button slides upward');
      const [old, next] = await rectsAt(Math.ceil(second - boundary));
      assert.ok(old + 44 <= 1, 'previous button is entirely offscreen at the upper third');
      assert.ok(Math.abs(next - boundary) < 2, 'next button remains beside its passage');
      assert.ok(Math.abs((await rectsAt(before))[0] - originalTop) < 2, 'scrolling back restores the earlier button');
      await page.$eval('.ra-margin', e => e.scrollIntoView({block:'center', behavior:'instant'}));
    }

    await page.setViewport({width: 1280, height: 800});
    await visit('yatri');
    const wholeControl = await page.$eval('article > .tools > .ra-whole', button => ({
      label: button.textContent, height: button.getBoundingClientRect().height,
    }));
    assert.equal(wholeControl.label, 'पूरै कविताको व्याख्या');
    assert.ok(wholeControl.height >= 44);
    assert.equal(await page.$('.ra-panel:not([hidden])'), null);
    assert.equal(await page.$$eval('.ra-passage', a => a.length), 7);
    const geometry = await page.$eval('.ra-passage', b => {
      const icon = b.querySelector('svg');
      return [b.getBoundingClientRect().right <= b.closest('.stanza').getBoundingClientRect().left,
        icon.clientWidth, icon.clientHeight, icon.getAttribute('stroke-width')];
    });
    assert.deepEqual(geometry, [true, 32, 32, '2']);
    await checkSticky();
    await page.hover('.ra-passage');
    await delay(200);
    assert.equal(await page.$eval('.ra-passage', b => getComputedStyle(b.closest('.stanza')).backgroundColor ===
      getComputedStyle(document.querySelectorAll('.ra-passage')[1].closest('.stanza')).backgroundColor), false);
    await page.mouse.move(0, 0);
    await select('देवपुरीमा');
    assert.equal(await page.$eval('.ra-selection', b => b.textContent), 'अर्थ हेर्नुहोस्');
    await page.keyboard.down('Control');
    await page.keyboard.press('c');
    await page.keyboard.up('Control');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'देवपुरीमा');
    assert.deepEqual(providerLoads, []);
    const pos = await page.evaluate(() => scrollY);
    await page.click('.ra-selection');
    await waitState('loading');
    assert.equal(await spinner(), 'ra-spin');
    await waitState('success');
    assert.equal(await spinner(), 'none');
    assert.match(await read(), /देवताहरूको नगर/);
    assert.ok(await page.evaluate(() => CSS.highlights.get('reader-selection').size === 1));
    assert.ok(await fit());
    await shot('desktop-selection');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => scrollY), pos);
    assert.equal(await page.$('.ra-panel:not([hidden])'), null);

    await select('मानिसहरूका काँध चढी');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'ra-selection');
    await page.keyboard.press('Enter');
    await waitState('success');
    assert.match(await read(), /बोकेर/);
    await page.click('.ra-panel header button');
    await page.click('.ra-passage');
    await waitState('success');
    await page.click('[data-type="interpretation"]');
    await waitState('success');
    assert.match(await read(), /श्रम/);
    assert.deepEqual(await page.$$eval('.ra-type', buttons => buttons.map(b => b.textContent)), ['सरल अर्थ', 'भावार्थ']);
    await page.click('h1');
    assert.equal(await page.$('.ra-panel:not([hidden])'), null);

    for (const width of [768, 390, 320]) {
      await page.setViewport({width, height: 740, isMobile: true, hasTouch: true});
      await visit('kala_r_jiban');
      await checkSticky();
      const startHistory = await page.evaluate(() => history.length);
      const first = await page.$('.ra-passage');
      await first.tap();
      const sheetPosition = await page.evaluate(() => scrollY);
      await waitState('success');
      assert.match(await read(), /कल्पना/);
      assert.ok(await fit());
      assert.ok(await page.$eval('.ra-panel', e => Math.abs(e.getBoundingClientRect().bottom - innerHeight) < 2));
      await page.tap('[data-type="interpretation"]');
      await waitState('success');
      if (width === 390) await shot('phone-prose');
      assert.equal(await page.evaluate(() => history.length), startHistory + 1);
      await page.goBack();
      await page.waitForSelector('.ra-panel', {hidden:true});
      assert.match(page.url(), /kala_r_jiban\/$/);
      assert.equal(await page.evaluate(() => scrollY), sheetPosition);
      // Headless Linux has no Android/iOS selection handles. Exercise the
      // native Selection API and activate the resulting action with a touch.
      await select('इन्द्रियगोचर');
      assert.equal(await page.evaluate(() => getSelection().toString()), 'इन्द्रियगोचर');
      await page.tap('.ra-selection');
      await waitState('success');
      assert.match(await read(), /इन्द्रियले/);
      assert.ok(await fit());
      await page.tap('.ra-panel header button');
      await visit('pramithas/1');
      await page.tap('.ra-whole');
      await waitState('success');
      assert.match(await read(), /महाकाव्य/);
      assert.ok(await fit());
      await visit('pramithas');
      await page.tap('.ra-whole');
      await waitState('success');
      assert.match(await read(), /महाकाव्य/);
    }
    for (const failure of ['error', 'unavailable', 'limit']) {
      await visit('yatri', '?readerMock=' + failure);
      await tap('.ra-whole');
      await waitState(failure);
      assert.equal(await spinner(), 'none');
      await tap('.ra-retry');
      await waitState('loading');
      await waitState(failure);
      await page.keyboard.press('Escape');
    }
    await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
    await visit('yatri');
    await tap('.ra-whole');
    await waitState('loading');
    assert.equal(await spinner(), 'none');
    await page.keyboard.press('Escape');
    await page.emulateMediaFeatures([]);

    // Use a deliberately slow provider that ignores aborts to check stale responses.
    await page.setRequestInterception(true);
    const slowProviderFixture = req => {
      if (!req.url().endsWith('/reader-assistance/service.js')) return req.continue();
      return req.respond({contentType:'application/javascript', body:`
        window.calls = [];
        export async function explain(request) {
          window.calls.push(request);
          const slow = request.type === 'simple' && request.operation !== 'phrase_meaning';
          await new Promise(r => setTimeout(r, slow ? 500 : 20));
          return {text:request.selectedText || request.type};
        }`});
    };
    page.on('request', slowProviderFixture);
    await page.setCacheEnabled(false);
    async function nextRequest(trigger) {
      const count = await page.evaluate(() => window.calls.length);
      await trigger();
      // A touch can return before the click and the async provider call have run.
      await page.waitForFunction(n => window.calls.length > n, {}, count);
      return page.evaluate(n => window.calls[n], count);
    }
    await visit('pramithas/1');
    assert.deepEqual(await page.evaluate(() => window.calls || []), []);
    await tap('.ra-passage');
    await tap('.ra-passage');
    await page.waitForSelector('[data-type="interpretation"]', {visible: true});
    await tap('[data-type="interpretation"]');
    await tap('[data-type="interpretation"]');
    await delay(650);
    assert.equal(await read(), 'interpretation');
    const calls = await page.evaluate(() => window.calls);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].operation, 'stanza_explanation');
    assert.equal(calls[0].passageId, '1/p1');
    assert.ok(calls[0].context.after);
    const wholeRequest = await nextRequest(() => tap('.ra-whole'));
    assert.equal(wholeRequest.operation, 'work_analysis');
    assert.equal(wholeRequest.workId, 'devkota/pramithas');
    assert.equal(wholeRequest.passageId, null);
    assert.equal(wholeRequest.sectionId, null);
    await select('सौदामिनीसरि');
    const wordRequest = await nextRequest(() => page.tap('.ra-selection'));
    assert.equal(wordRequest.operation, 'word_meaning');
    assert.equal(wordRequest.selectedText, 'सौदामिनीसरि');
    assert.equal(wordRequest.sectionId, '1');
    await select('यूनानी शारदे');
    const phraseRequest = await nextRequest(() => page.tap('.ra-selection'));
    assert.equal(phraseRequest.operation, 'phrase_meaning');
    assert.ok(phraseRequest.passageText.includes('महावीरको'));
    await delay(650);
    assert.equal(await read(), 'यूनानी शारदे');
    await tap('.ra-whole');
    await page.keyboard.press('Escape');
    await delay(550);
    assert.equal(await page.$('.ra-panel:not([hidden])'), null);

    await visit('yatri');
    // A transient widget error must leave the challenge mounted for its automatic retry.
    page.off('request', slowProviderFixture);
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.hostname !== 'challenges.cloudflare.com') return request.continue();
      const callback = url.searchParams.get('onload');
      return request.respond({status: 200, contentType: 'application/javascript', body: `
        window.turnstile = {
          render(box, options) {
            setTimeout(() => {
              options['error-callback']('300030');
              if (box.isConnected) options.callback('verified-after-retry');
            }, 0);
            return 'fixture';
          },
          remove() {}
        };
        window[${JSON.stringify(callback)}]();
      `});
    });
    const proof = await page.evaluate(async () => {
      const {verification} = await import('/reader-assistance/verification.js');
      const status = document.createElement('p');
      document.body.append(status);
      try { return await verification('public-test', status, new AbortController().signal); }
      finally { status.remove(); }
    });
    assert.equal(proof, 'verified-after-retry');
    const before = await page.$$eval('.work > .stanza', els => els.map(el => [el.textContent, el.clientHeight, el.clientWidth]));
    await page.setJavaScriptEnabled(false);
    await page.reload({waitUntil: 'networkidle0'});   // the font sets the heights
    assert.deepEqual(await page.$$eval('.work > .stanza', els => els.map(el => [el.textContent, el.clientHeight, el.clientWidth])), before);
    assert.equal(await page.$('.ra-whole, .ra-passage, .ra-panel'), null);
    assert.deepEqual(errors, []);
    console.log('PASS: desktop selection and keyboard, tablet/phone touch selection, passage and work scopes, modes, geometry, mock failures, stale responses, duplicates, no-JS text and layout');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
