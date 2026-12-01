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

    await page.setViewport({width: 1280, height: 800});
    await visit('yatri');
    const wholeControl = await page.$eval('article .page-heading > .ra-whole', button => ({
      label: button.textContent, height: button.getBoundingClientRect().height,
    }));
    assert.equal(wholeControl.label, 'पूरै कविताको व्याख्या');
    assert.ok(wholeControl.height >= 44);
    assert.equal(await page.$('.ra-panel:not([hidden])'), null);
    assert.equal(await page.$$eval('.ra-passage', a => a.length), 7);
    await select('देवपुरीमा');
    await page.keyboard.down('Control');
    await page.keyboard.press('c');
    await page.keyboard.up('Control');
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), 'देवपुरीमा');
    assert.deepEqual(providerLoads, []);
    const pos = await page.evaluate(() => scrollY);
    await page.click('.ra-selection');
    await waitState('loading');
    await waitState('success');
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
    await page.click('[data-type="vocabulary"]');
    await waitState('success');
    assert.match(await read(), /देवपुरी/);
    await page.click('.byline');
    assert.equal(await page.$('.ra-panel:not([hidden])'), null);

    for (const width of [768, 390, 320]) {
      await page.setViewport({width, height: 740, isMobile: true, hasTouch: true});
      await visit('kala_r_jiban');
      const first = await page.$('.ra-passage');
      await first.tap();
      await waitState('success');
      assert.match(await read(), /कल्पना/);
      assert.ok(await fit());
      await page.tap('[data-type="interpretation"]');
      await waitState('success');
      if (width === 390) await shot('phone-prose');
      await page.tap('.ra-panel header button');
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
      await tap('.ra-retry');
      await waitState('loading');
      await waitState(failure);
      await page.keyboard.press('Escape');
    }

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
    await visit('pramithas/1');
    assert.deepEqual(await page.evaluate(() => window.calls || []), []);
    await tap('.ra-passage');
    await tap('.ra-passage');
    await tap('[data-type="interpretation"]');
    await tap('[data-type="interpretation"]');
    await delay(650);
    assert.equal(await read(), 'interpretation');
    let calls = await page.evaluate(() => window.calls);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].operation, 'stanza_explanation');
    assert.equal(calls[0].passageId, '1/p1');
    assert.ok(calls[0].context.after);
    await tap('.ra-whole');
    calls = await page.evaluate(() => window.calls);
    assert.equal(calls.at(-1).operation, 'work_analysis');
    assert.equal(calls.at(-1).workId, 'devkota/pramithas');
    assert.equal(calls.at(-1).passageId, null);
    assert.equal(calls.at(-1).sectionId, null);
    await select('सौदामिनीसरि');
    await page.tap('.ra-selection');
    calls = await page.evaluate(() => window.calls);
    assert.equal(calls.at(-1).operation, 'word_meaning');
    assert.equal(calls.at(-1).selectedText, 'सौदामिनीसरि');
    assert.equal(calls.at(-1).sectionId, '1');
    await select('यूनानी शारदे');
    await page.tap('.ra-selection');
    calls = await page.evaluate(() => window.calls);
    assert.equal(calls.at(-1).operation, 'phrase_meaning');
    assert.ok(calls.at(-1).passageText.includes('महावीरको'));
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
    await page.reload();
    assert.deepEqual(await page.$$eval('.work > .stanza', els => els.map(el => [el.textContent, el.clientHeight, el.clientWidth])), before);
    assert.equal(await page.$('.ra-whole, .ra-passage, .ra-panel'), null);
    assert.deepEqual(errors, []);
    console.log('PASS: desktop selection and keyboard, tablet/phone touch selection, passage and work scopes, modes, geometry, mock failures, stale responses, duplicates, no-JS text and layout');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
