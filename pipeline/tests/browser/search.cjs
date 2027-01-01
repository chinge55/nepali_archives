/* Integration regressions against the generated site and real Pagefind index.
 * Serve site/, install puppeteer, then run:
 * SEARCH_TEST_URL=http://localhost:8262/ node pipeline/tests/browser/search.cjs
 * Optional SEARCH_SCREENSHOTS writes desktop/mobile previews to that directory.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const base = process.env.SEARCH_TEST_URL || 'http://localhost:8262/';
const pause = ms => new Promise(r => setTimeout(r, ms));
let browser, count = 0;
async function input(p, value) {
  await p.$eval('#q', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); }, value);
}
async function settled(p) {
  await p.waitForFunction(() => {
    const ft = document.querySelector('#ft');
    return ft.textContent && !ft.textContent.includes('खोज्दै');
  }, {timeout:30000});
}
async function search(p, value) { await input(p, value); await settled(p); }
async function first(p) { return p.$eval('.ftlink', el => new URL(el.href).pathname); }
async function test(name, run, configure, route = '') {
  const context = await (browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext());
  const p = await context.newPage(), errors = [];
  // Puppeteer 21 loses a tab that switches to a prerendered page; follow links the ordinary way.
  await (await p.createCDPSession()).send('Page.setPrerenderingAllowed', {isAllowed: false});
  p.on('pageerror', e => errors.push(e.message));
  try {
    if (configure) await configure(p);
    await p.goto(new URL(route, base).href, {waitUntil:'domcontentloaded'});
    await run(p);
    assert.deepEqual(errors, [], 'uncaught browser errors');
    console.log(`PASS ${++count}: ${name}`);
  } finally { await context.close(); }
}
const muna = '/authors/devkota/munamadan/';
(async () => {
  browser = await puppeteer.launch({headless:'new', args:['--no-sandbox']});
  await test('Roman, Nepali, mixed-script and alternate-spelling passages across authors', async p => {
    const examples = [
      ['saag ra sisnu', muna], ['sag ra sisnu', muna], ['साग र सिस्नु', muna],
      ['saag र sisnu', muna], ['  SAAG   RA   SISNU  ', muna], ['"saag ra sisnu"', muna],
      ['manis thulo dilale huncha', muna], ['मानिस ठूलो दिलले हुन्छ', muna],
      ['kun mandirma janchhau yatri', '/authors/devkota/yatri/'],
      ['कुन मन्दिरमा जान्छौ यात्री', '/authors/devkota/yatri/'],
      ['jarur sathi ma pagal', '/authors/devkota/pagal/'],
      ['म शब्दलाई देख्दछु', '/authors/devkota/pagal/'],
      ['बालक बबुरो द्विज शुकनामा', '/authors/lekhnath_paudyal/pijarako_suga/'],
      ['balak baburo dwij shukanama', '/authors/lekhnath_paudyal/pijarako_suga/'],
    ];
    for (const [query, expected] of examples) {
      await search(p, query); assert.equal(await first(p), expected, query);
      assert.ok(await p.$eval('.ftlink .ex mark', el => el.textContent.length > 2), query);
    }
    await search(p, 'muna madan');
    assert.equal(await p.$eval('#results a', el => new URL(el.href).pathname), muna);
  });
  await test('literal phrases and excerpts preserve vowel signs', async p => {
    await search(p, '"साग र सिस्नु"');
    assert.equal(await first(p), muna);
    assert.equal(await p.$eval('.ftlink mark', el => el.textContent), 'साग र सिस्नु');
    assert.equal(await p.$$eval('.ftlink', es => es.length), 1);
    await search(p, '"साग र सुस्नु"');
    assert.equal(await p.$$eval('.ftlink', es => es.length), 0);
    await search(p, '"साग र सिस्नु 123456789"');
    assert.equal(await p.$$eval('.ftlink', es => es.length), 0, 'numbers must not be dropped');
    await search(p, 'saag qwertyuiopasdf sisnu');
    assert.equal(await p.$$eval('.ftlink', es => es.length), 0, 'unknown words must not be dropped');
  });
  await test('passage link highlights the whole quote and scrolls there', async p => {
    await search(p, 'saag ra sisnu');
    await Promise.all([p.waitForNavigation(), p.click('.ftlink')]);
    await p.waitForSelector('mark.pagefind-highlight');
    await p.waitForFunction(() => {
      const y = document.querySelector('mark.pagefind-highlight').getBoundingClientRect().top;
      return y > 0 && y < innerHeight;
    });
    const mark = await p.$eval('mark.pagefind-highlight', el => ({text:el.textContent, y:el.getBoundingClientRect().top}));
    assert.equal(mark.text, 'साग र सिस्नु');
    assert.ok(mark.y > 0 && mark.y < 600, JSON.stringify(mark));
  });
  await test('phrase crossing verse lines stays searchable and highlights both lines', async p => {
    await search(p, '"जरूर साथी म पागल यस्तै छ मेरो हाल"');
    assert.equal(await first(p), '/authors/devkota/pagal/');
    await Promise.all([p.waitForNavigation(), p.click('.ftlink')]);
    await p.waitForSelector('mark.pagefind-highlight');
    const text = await p.$$eval('mark.pagefind-highlight', es => es.map(e => e.textContent).join(' '));
    assert.ok(text.includes('जरूर साथी म पागल'), text);
    assert.ok(text.includes('यस्तै छ मेरो हाल'), text);
  });
  await test('clearing before debounce does not resurrect results', async p => {
    await input(p, 'saag ra sisnu'); await input(p, ''); await pause(500);
    assert.equal(await p.$eval('#ft', el => el.textContent), '');
    assert.equal(await p.$eval('#results', el => el.textContent), '');
  });
  const spelled = '/authors/motiram_bhatta/yi_sanai_umeradekhi/', large = [];
  const watch = p => p.on('request', r => { if (r.url().includes('/pagefind/')) large.push(r.url()); });
  await test('a line is found in another spelling, without the large index', async p => {
    for (const line of ['इ सानै उमेर् देखि मन् हर्न लागे', 'यी सानै उमेरदेखि मन हर्न लागे', 'यि सानै उमेर्\u200cदेखि मन् हर्न लागे']) {
      await search(p, line);
      assert.equal(await first(p), spelled, line);
      assert.equal(await p.$eval('.ftlink mark', el => el.textContent), 'यि सानै उमेर्\u200cदेखि मन् हर्न लागे', 'the print is quoted as it stands');
      assert.equal(await p.$eval('#ft', el => el.textContent.includes('भेटिएन')), false);
    }
    await p.waitForSelector('#results a');
    assert.equal(await p.$eval('#results a', el => new URL(el.href).pathname), spelled, 'its first words are its title');
    assert.deepEqual(large, []);
  }, watch);
  await test('the reader is told when it is only the closest line, or nothing', async p => {
    await search(p, 'कुन मन्दिरमा जान्छौ साथी');
    assert.equal(await first(p), '/authors/devkota/yatri/');
    assert.match(await p.$eval('#ft .ftmsg', el => el.textContent), /ठ्याक्कै यही हरफ भेटिएन/);
    await search(p, 'विश्वकप फुटबलमा अर्जेन्टिना विजयी');
    assert.equal(await p.$$eval('.ftlink', es => es.length), 0);
  });
  await test('without the small index the large one still answers', async p => {
    await search(p, 'साग र सिस्नु'); assert.equal(await first(p), muna);
  }, async p => {
    await p.setRequestInterception(true);
    p.on('request', r => r.url().includes('/khoj/') ? r.abort() : r.continue());
  });
  await test('a scoped line stays inside its scope', async p => {
    await search(p, 'इ सानै उमेर् देखि मन् हर्न लागे');
    assert.equal((await p.$$eval('.ftlink', es => es.map(e => new URL(e.href).pathname))).includes(spelled), false);
  }, null, 'authors/devkota/');
  await test('a line of the most common words alone is found', async p => {
    for (const line of ['त्यो पनि', 'म पनि', 'यो हो']) {
      await search(p, line); assert.equal(await p.$eval('.ftlink mark', el => el.textContent), line);
    }
  });
  await test('the page of a metre finds a line in every passage it links to', async p => {
    await search(p, 'विहग-वध-कहानी कष्टले त्यो उतारी ।');
    assert.equal(await first(p), '/authors/lekhnath_paudyal/tarun_tapasi/5/');
  }, null, 'chhandas/malini/');
  await test('lines as readers write them: exact, own spelling, another copy, a word wrong', async p => {
    const rows = fs.readFileSync(path.join(__dirname, 'search-lines.tsv'), 'utf8').trim().split('\n').map(l => l.split('\t'));
    const missed = [];
    for (const [kind, line, target] of rows) {
      await search(p, line);
      const links = await p.$$eval('.ftlink', es => es.slice(0, 3).map(e => new URL(e.href).pathname));
      if (!links.some(l => l.startsWith(target))) missed.push(`${kind}: ${line}`);
    }
    assert.ok(missed.length <= 3, missed.join('\n'));
  });
  let held;
  async function heldRequest() {
    for (let n = 0; n < 1500; n++) { if (held) return; await pause(20); }
    throw Error('Timed out waiting for intercepted request');
  }
  await test('clearing during a pending search ignores its response', async p => {
    await input(p, 'saag ra sisnu');
    await heldRequest();
    await input(p, ''); await held.continue(); await pause(1200);
    assert.equal(await p.$eval('#ft', el => el.textContent), '');
  }, async p => {
    held = null; await p.setRequestInterception(true);
    p.on('request', r => /searchroman\/s\.json/.test(r.url()) ? held = r : r.continue());
  });
  await test('typing during title-index loading uses the latest query', async p => {
    await input(p, 'muna madan');
    await heldRequest();
    await input(p, 'yatri'); await held.continue();
    await p.waitForSelector('#results a');
    assert.equal(await p.$eval('#results a', el => new URL(el.href).pathname), '/authors/devkota/yatri/');
    await settled(p);
  }, async p => {
    held = null; await p.setRequestInterception(true);
    p.on('request', r => /search-index\.json/.test(r.url()) ? held = r : r.continue());
  });
  const told = row => row.querySelector('.snip').textContent.includes('\u0964 ');
  await test('a title brings the descriptions of the rows in view alone, and they push nothing away', async p => {
    const notes = [];
    p.on('response', r => { if (/search-notes/.test(r.url())) notes.push(r.url()); });
    await p.setViewport({width: 390, height: 800});
    await input(p, 'फूल'); await p.waitForSelector('#results li');
    const tops = () => p.$$eval('#results li', rows => rows.map(r => r.getBoundingClientRect().top / 26));
    const before = await tops();
    await p.waitForFunction(() => { const r = document.querySelector('#results li .snip'); return r && !r.style.minHeight; }, {polling: 50});
    await settled(p);
    const after = await tops();
    assert.ok(before.every((top, i) => i > 4 || Math.abs(top - after[i]) < 1.2), 'rows on the screen stay where they were');
    const works = await p.evaluate(async () => (await (await fetch('/search-index.json')).json()).works);
    assert.ok(works.every(w => w.n && !('d' in w)));
    assert.ok(notes.length && notes.length <= 14, `${notes.length} pieces`);
    // The others come before the reader does.
    await p.evaluate(() => document.querySelector('#results li:last-child').scrollIntoView({behavior: 'instant'}));
    await p.waitForFunction(() => !document.querySelector('#results li:last-child .snip').style.minHeight, {polling: 50});
    assert.ok(await p.$eval('#results li:last-child', told));
  });
  await test('descriptions that do not come leave the title and the author', async p => {
    await input(p, 'yatri'); await p.waitForSelector('#results li');
    await p.waitForFunction(() => !document.querySelector('#results .snip').style.minHeight, {polling: 50});
    assert.equal(await p.$eval('#results .snip', e => e.textContent), 'Laxmi Prasad Devkota');
    await settled(p);
  }, async p => {
    await p.setRequestInterception(true);
    p.on('request', r => r.url().includes('/search-notes/') ? r.abort() : r.continue());
  });
  for (const asset of ['searchroman/s.json', 'pagefind/pagefind.js']) {
    let fail = true;
    await test(`failed ${asset} is visible and retry recovers`, async p => {
      await search(p, 'saag ra sisnu');
      await p.waitForSelector('.search-retry'); fail = false; await p.click('.search-retry');
      await p.waitForFunction(() => !document.querySelector('.search-retry'), {timeout:30000});
      await settled(p); assert.equal(await first(p), muna);
    }, async p => {
      await p.setRequestInterception(true);
      p.on('request', r => fail && new URL(r.url()).pathname.endsWith(asset) ? r.respond({status:503, body:'Temporarily unavailable'}) : r.continue());
    });
  }
  await test('author scope keeps the matching work', async p => {
    await search(p, 'saag ra sisnu'); assert.equal(await first(p), muna);
    assert.ok((await p.$$eval('.ftlink', es => es.map(e => new URL(e.href).pathname))).every(u => u.startsWith('/authors/devkota/')));
  }, null, 'authors/devkota/');
  await test('an author search starts above the works and lists titles before hits in the texts', async p => {
    const top = s => p.$eval(s, el => el.getBoundingClientRect().top);
    assert.ok(await top('#q') < await top('.starts'));
    await p.evaluate(() => scrollTo({top:9000, behavior:'instant'}));
    assert.ok(await top('#q') >= 0 && await top('#q') < 60, 'the field leaves the screen');
    await p.focus('#q');   // as a reader who types does; the list then moves to the first match
    await search(p, 'yatri');
    assert.ok(await top('.lists a.row-link[href="yatri/"]') < await top('.ftlink'));
    const seen = await p.$$eval('.lists a.row-link', els => els.find(el => el.offsetHeight).getBoundingClientRect().top);
    assert.ok(seen > 0 && seen < 800, 'the first match is off the screen');
  }, null, 'authors/devkota/');
  await test('another author scope excludes the work', async p => {
    await search(p, '"saag ra sisnu"'); assert.equal(await p.$$eval('.ftlink', es => es.length), 0);
  }, null, 'authors/lekhnath_paudyal/');
  await test('search deep links and mobile layout', async p => {
    await settled(p); assert.equal(await first(p), muna);
    const dir = process.env.SEARCH_SCREENSHOTS;
    if (dir) { fs.mkdirSync(dir, {recursive:true}); await p.screenshot({path:path.join(dir,'search-desktop.png'),fullPage:true}); }
    await p.setViewport({width:390,height:844});
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'horizontal overflow');
    if (dir) await p.screenshot({path:path.join(dir,'search-mobile.png'),fullPage:true});
  }, null, '?q=saag+ra+sisnu');
  const typingRequests = [];
  await test('scoped search loads the versioned typing engine only for Roman input', async p => {
    await search(p, 'साग र सिस्नु');
    assert.equal(await first(p), muna);
    assert.equal(typingRequests.length, 0);
    await search(p, 'saag ra sisnu');
    assert.equal(await first(p), muna);
    const loader = typingRequests.find(url => url.pathname === '/type/loader.js');
    assert.ok(loader?.searchParams.get('v'), 'missing shared loader or cache version');
    await p.goto(new URL('type/', base).href, {waitUntil:'domcontentloaded'});
    assert.equal(loader.searchParams.get('v'), await p.$eval('script[data-v]', el => el.dataset.v));
  }, p => {
    p.on('request', r => {
      const url = new URL(r.url());
      if (url.pathname.startsWith('/type/')) typingRequests.push(url);
    });
  }, 'authors/devkota/');
  let loaderFailed = false;
  await test('the archive dictionary still finds a passage if typing fails to load', async p => {
    await search(p, 'saag ra sisnu');
    assert.ok(loaderFailed);
    assert.equal(await first(p), muna);
    assert.equal(await p.$eval('.ftlink mark', el => el.textContent), 'साग र सिस्नु');
  }, async p => {
    await p.setRequestInterception(true);
    p.on('request', r => {
      if (new URL(r.url()).pathname !== '/type/loader.js') return r.continue();
      loaderFailed = true; return r.abort();
    });
  });
  await test('a late Roman engine cannot replace a newer Nepali search', async p => {
    await input(p, 'saag ra sisnu');
    await heldRequest();
    await settled(p);
    assert.equal(await first(p), muna, 'dictionary results should not wait for the loader');
    await search(p, 'कुन मन्दिरमा जान्छौ यात्री');
    const late = p.waitForResponse(r => new URL(r.url()).pathname === '/type/spelling.json');
    await held.continue();
    await (await late).buffer();
    await pause(250);
    assert.equal(await first(p), '/authors/devkota/yatri/');
  }, async p => {
    held = null; await p.setRequestInterception(true);
    p.on('request', r => new URL(r.url()).pathname === '/type/loader.js' ? held = r : r.continue());
  });
  async function enriched(p, value) {
    await search(p, value);
    await p.waitForFunction(() => !document.querySelector('#ft').hasAttribute('aria-busy'));
    assert.equal(await p.$eval('#q', el => el.value), value);
  }
  await test('typed variants recover a printed quote and keep its spelling in the highlight link', async p => {
    await enriched(p, '"jhan aago vayo"');
    assert.equal(await first(p), '/authors/devkota/marsyangdi/');
    assert.equal(await p.$eval('.ftlink mark', el => el.textContent), 'झन् आगो भयो');
    assert.equal(await p.$eval('.ftlink', a => new URL(a.href).searchParams.get('pagefind-highlight')), 'झन् आगो भयो');
    await enriched(p, 'maile sara sansar bhraman gare');
    assert.equal(await p.$eval('.ftlink mark', el => el.textContent), 'मैले सारा संसार भ्रमण गरेँ');
    await enriched(p, 'jarur sathi ma pagal');
    assert.equal(await first(p), '/authors/devkota/pagal/');
    assert.equal(await p.$eval('.ftlink mark', el => el.textContent), 'जरूर साथी म पागल');
  });
  await test('archive spellings and typing predictions coexist without duplicate pages', async p => {
    await enriched(p, 'vayo');
    const links = await p.$$eval('.ftlink', els => els.map(a => ({
      url:new URL(a.href).pathname, text:a.querySelector('mark')?.textContent,
    })));
    assert.ok(links.some(r => r.text === 'भयो'));
    assert.ok(links.some(r => ['बायो', 'वयो'].includes(r.text)));
    assert.equal(new Set(links.map(r => r.url)).size, links.length);
    await enriched(p, 'jiwan');
    assert.equal(await p.$eval('#results a', a => new URL(a.href).pathname), '/authors/devkota/jiban/');
  });
  await test('shared predictions respect scoped titles and full-text filters', async p => {
    await enriched(p, 'phool');
    assert.ok(await p.$eval('a.row-link[href="phul/"]', a => !!a.offsetWidth));
    await enriched(p, '"aile feri garna sake"');
    assert.equal(await p.$$eval('.ftlink', es => es.length), 0);
  }, null, 'authors/devkota/');
  console.log(`${count} search integration scenarios passed.`);
})().catch(e => {console.error(e);process.exitCode=1;}).finally(async () => {if(browser)await browser.close();});
