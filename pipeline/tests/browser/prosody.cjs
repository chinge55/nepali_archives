/* Exercise reviewed tags, scoped search, passage links and safe writer presets. */
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const base = (process.env.PROSODY_TEST_URL || 'http://localhost:8262/').replace(/\/?$/, '/');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function run(scenario) {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage(), errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message));
  // Puppeteer 21 loses a tab that switches to a prerendered page; follow links the ordinary way.
  await (await page.createCDPSession()).send('Page.setPrerenderingAllowed', {isAllowed: false});
  page.on('request', request => requests.push(request.url()));
  async function go(route) { await page.goto(base + route, { waitUntil: 'networkidle0' }); }
  async function waitForPassage() {
    await page.waitForFunction(() => {
      const target = document.querySelector('.ln:target, .sec:target');
      if (!target) return false;
      const top = target.getBoundingClientRect().top, now = performance.now();
      const previous = window.__prosodyScrollWait;
      if (!previous || previous.id !== target.id || Math.abs(previous.top - top) > 0.5) {
        window.__prosodyScrollWait = { id: target.id, top, since: now };
        return false;
      }
      // Finish smooth scrolling before navigating to another hash in the same document.
      return top >= 0 && top < innerHeight && now - previous.since >= 200;
    });
  }
  // Every metre of a mixed work is one line in the list, and its first place opens at the right verse.
  const checkMixed = async route => {
    const { metres, passages } = require('../../../archives/authors/' + route + '/metadata.json').prosody;
    await go('authors/' + route + '/');
    assert.match(await page.$eval('.byline', n => n.textContent), /छन्द: मिश्रित/);
    assert.equal(await page.$eval('#chhanda-details', n => n.open), false);
    await page.click('#chhanda-details summary');
    assert.equal(await page.$$eval('#chhanda-details li', n => n.length), metres.length, route);
    const links = await page.$$eval('#chhanda-details a', nodes => nodes.map(n => ({ href: n.href, hash: new URL(n.href).hash })));
    assert.ok(links.every(n => passages.some(p => n.hash === '#chhanda-' + p.id)), route);
    // Links are read before leaving the contents page: long works route to sections.
    for (const metre of metres) {
      const passage = passages.find(p => p.metre === metre), link = links.find(n => n.hash === '#chhanda-' + passage.id);
      assert.ok(link, route + ': ' + passage.id);
      await page.goto(link.href, { waitUntil: 'load' });   // waitForPassage waits for the scroll itself
      // Reader typography keeps punctuation with the line using nonbreaking spaces.
      assert.equal(await page.$eval('.ln:target, .sec:target', n => n.textContent.replace(/\s+/g, ' ').trim()),
        passage.start.replace(/\s+/g, ' ').trim());
      await waitForPassage();
    }
    return metres.length;
  };
  try {
    await page.setViewport({ width: 1152, height: 1000 });
    await scenario({ page, go, pause, requests, checkMixed });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

const remainingMixed = [
  'lekhnath_paudyal/kabikabitalap', 'lekhnath_paudyal/kabikabitalap_lalitya_bhag',
  'bhanubhakta_acharya/roj_roj_darshan', 'bhanubhakta_acharya/sharir_chh_ati_kachcha_annajalle',
  'motiram_bhatta/panchak_prapanch', 'motiram_bhatta/pikadut',
  'jagannath_upadhyay_guraganyin/dharmako_phal', 'jagannath_upadhyay_guraganyin/matri_biyog',
  'jagannath_upadhyay_guraganyin/murkhalai_rijhaun_sakidain', 'jagannath_upadhyay_guraganyin/nyayale_dhan_badhau',
  'jagannath_upadhyay_guraganyin/prashnauttar', 'jagannath_upadhyay_guraganyin/pratigyaa_pal',
  'jagannath_upadhyay_guraganyin/satpurushaka_gun', 'jagannath_upadhyay_guraganyin/shriramacharitr',
  'jagannath_upadhyay_guraganyin/udyogi_ban', 'lekhnath_paudyal/satya_sandeshaharu',
  'devkota/ek_sundari_beshya_prati', 'devkota/nepali_meghadut', 'lekhnath_paudyal/ritu_bichar',
  'lekhnath_paudyal/tarun_tapasi', 'devkota/raj_kumar_prabhakar', 'motiram_bhatta/satya_harishchandra_katha',
];

const scenarios = [
  async ({ page, go, pause, requests, checkMixed }) => {
    await go('chhandas/');
    assert.equal(await page.$eval('h1', n => n.textContent), 'छन्द');
    assert.match(await page.$eval('.about', n => n.textContent), /कृतिको छन्द हालसम्म जाँचिएको छ/);
    assert.ok(await page.$$eval('.lists .row-link', n => n.length) >= 51);
    assert.ok(await page.$$eval('.lists .row-link', rows => rows.every(row => row.querySelector('.work-intro')?.textContent.trim())), 'every metre is shown by a line of verse');
    // Each metre also shows how it moves, and inside a family the waves grow. Free verse has no measure.
    const waves = await page.$$eval('.lists .group', groups => groups.map(g => Array.from(g.querySelectorAll('.row-link'),
      row => {
        const svg = row.querySelector('.chal'), breaths = svg?.innerHTML.match(/m/g)?.length || 0;
        return [new URL(row.href).pathname.split('/').at(-2), svg ? svg.viewBox.baseVal.width - 9 * breaths : 0];
      })));
    for (const [id, long] of waves.flat()) assert.equal(long > 0, id !== 'muktachhanda', id);
    for (const family of waves) assert.deepEqual(family.map(w => w[1] || 999), family.map(w => w[1] || 999).sort((a, b) => a - b));
    // The verse at the top: every syllable fills the width of its own wave, a long one twice that of a short one.
    const spread = async () => page.$$eval('.timed .part', parts => parts.map(part => {
      const width = n => n.getBoundingClientRect().width;
      return { wave: width(part.querySelector('svg')), words: width(part.querySelector('.words')), room: innerWidth - part.getBoundingClientRect().right,
        long: width(part.querySelector('.m2')), short: part.querySelector('.m1') && width(part.querySelector('.m1')) };
    }));
    for (const width of [320, 390, 1280]) {
      await page.setViewport({ width, height: 900 });
      for (const p of await spread()) {
        assert.ok(Math.abs(p.wave - p.words) < 1 && p.room >= 0, `${width}: ${JSON.stringify(p)}`);
        if (p.short) assert.ok(Math.abs(p.long - 2 * p.short) < 1);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: too wide`);
    }
    await go('');
    assert.deepEqual(await page.$$eval('.metres .tile', tiles => tiles.map(t => !!(t.querySelector('.chal') && t.querySelector('.verse') && t.querySelector('.poet')))),
      Array(6).fill(true), 'the metres on the home page move, speak and name their poet');
    await go('chhandas/');
    await page.screenshot({ path: '/tmp/prosody-browse-desktop.png', fullPage: true });
    await go('authors/lekhnath_paudyal/radhakrishna/');
    assert.match(await page.$eval('.byline', n => n.textContent), /छन्द: मालिनी/);
    assert.equal(requests.some(url => /\/(?:chhanda|kavita-lekhan)\/(?:engine|app|metres)\.js/.test(url)), false, 'reader pages must not load the writing engine');
    await page.screenshot({ path: '/tmp/prosody-reader-tag.png', fullPage: true });
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('.byline a[href*="chhandas/"]')]);
    assert.match(await page.$eval('h1', n => n.textContent), /मालिनी छन्दका कविता/);
    await go('chhandas/prithvi/');
    assert.equal(await page.$('#q'), null, 'a short list needs no search field');
    await go('chhandas/shardul/');
    const listed = await page.$$eval('.lists .row-link', nodes => nodes.map(n => new URL(n.href).pathname));
    await page.type('#q', 'विषय');
    await page.waitForSelector('#ft .ftlink');
    const results = await page.$$eval('#ft .ftlink', nodes => nodes.map(n => new URL(n.href).pathname));
    // A listed work may be reached through one of its chapters.
    const work = path => path.split('/').slice(0, 4).join('/');
    assert.ok(results.length && results.every(path => listed.map(work).includes(work(path))));
    await page.evaluate(() => { const q = document.querySelector('#q'); q.value = ''; q.dispatchEvent(new Event('input')); });
    await page.click('.section-index a[href="#lekhnath_paudyal"]'); await pause(400);
    const place = await page.$eval('#lekhnath_paudyal', n => n.getBoundingClientRect().top);
    assert.ok(place >= 0 && place < 300, 'the index leads to the author');
    console.log('PASS: reviewed tags, index of authors and metre-scoped full-text search');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    await go('chhandas/malini/');
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('.prosody-passages a[href*="/shakuntala/"]')]);
    assert.match(new URL(page.url()).hash, /^#chhanda-/);
    assert.ok(await page.$eval('.ln:target', n => n.textContent.includes('हडबडसित')));
    assert.match(await page.$eval('.prosody-section', n => n.textContent), /छन्द: /);
    assert.match(await page.$eval('h1', n => n.textContent), /प्रथम सर्ग/);
    await page.screenshot({ path: '/tmp/prosody-passage.png', fullPage: false });
    console.log('PASS: mixed works link directly to the correct text passage');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    await go('chhandas/upajati/');
    assert.match(await page.$eval('h1', n => n.textContent), /उपजाति छन्दका कविता/);
    assert.ok(await page.$('.prosody-write'));
    await page.screenshot({ path: '/tmp/prosody-upajati-desktop.png', fullPage: true });
    await go('authors/bhanubhakta_acharya/katai_kharani_chhari_bhus_katai/');
    assert.match(await page.$eval('.byline', n => n.textContent), /छन्द: उपजाति/);
    await go('authors/bhimnidhi_tiwari/sharachchandra/');
    assert.match(await page.$eval('.byline', n => n.textContent), /छन्द: वंशस्थ/);
    await go('authors/bhanubhakta_acharya/n_mrityu_tarnya_ho_yasari/');
    assert.match(await page.$eval('.byline', n => n.textContent), /छन्द: शिखरिणी/);
    await go('authors/bhanubhakta_acharya/padhnu_gunnu_khelna_maya_nagarnu/');
    assert.match(await page.$eval('.byline', n => n.textContent), /छन्द: शालिनी/, 'an old spelling does not hide the metre');
    await go('authors/devkota/mhendu/');
    assert.equal(await page.$('.byline a[href*="chhandas/"]'), null, 'uncertain readings must not publish a tag');
    await go('authors/bhanubhakta_acharya/balaji/');
    assert.equal(await page.$eval('#chhanda-details', n => n.open), false);
    const below = () => page.$eval('.tools', n => n.getBoundingClientRect().top + scrollY);
    const before = await below();
    await page.click('.byline #chhanda-details summary');
    await page.waitForFunction(() => document.querySelector('#chhanda-details').open);   // the list opens on the spot
    assert.equal(await page.evaluate(() => scrollY), 0, 'opening the list must not scroll the reader');
    assert.equal(await below(), before, 'opening the list must not move the page');
    assert.equal(await page.$$eval('#chhanda-details li', n => n.length), 2);
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('#chhanda-details a[href*="#chhanda-vasanta-2"]')]);
    assert.match(await page.$eval('.ln:target', n => n.textContent), /याँहाँ बसेर कविता/);
    await page.click('#chhanda-details a[href*="#chhanda-malini-1"]');   // within the same page: no navigation to wait for
    await page.waitForFunction(() => /यति दिन पछि मैले/.test(document.querySelector('.ln:target')?.textContent));
    console.log('PASS: new metre families, uncertain exclusions and both Balaji stanza links');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    await go('chhandas/anushtup/');
    assert.match(await page.$eval('h1', n => n.textContent), /अनुष्टुप् छन्दका कविता/);
    assert.ok(await page.$('.prosody-write'));
    await page.screenshot({ path: '/tmp/prosody-anushtup-desktop.png', fullPage: true });
    assert.ok(await page.$('.lists .row-link[href*="/manoladdu/"]'));
    for (const route of ['jagannath_upadhyay_guraganyin/bairagya_ba_santosh', 'lekhnath_paudyal/manoladdu',
      'bhanubhakta_acharya/badhushiksha', 'bhanubhakta_acharya/prashnottaramala']) {
      await checkMixed(route);
      if (route.endsWith('/manoladdu')) await page.screenshot({ path: '/tmp/prosody-manoladdu-ending.png', fullPage: false });
    }
    await go('authors/devkota/shila/');
    assert.equal(await page.$('.byline a[href*="chhandas/"]'), null, 'partial evidence alone cannot certify the whole poem');
    console.log('PASS: anushtup, the metres of four mixed works and an unresolved reading');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    for (const [id, name] of [['panchachamara', 'पञ्चचामर'], ['upajati_12', 'द्वादशाक्षरी उपजाति'], ['viyogini', 'वियोगिनी']]) {
      await go('chhandas/' + id + '/');
      assert.ok((await page.$eval('h1', n => n.textContent)).includes(name));
      assert.ok(await page.$('.prosody-write'));
    }
    await go('authors/bhimnidhi_tiwari/dagbatti/');
    assert.match(await page.$eval('.byline', n => n.textContent), /छन्द: पञ्चचामर/);
    await page.screenshot({ path: '/tmp/prosody-panchachamara.png', fullPage: false });
    await go('authors/devkota/garib/');
    assert.match(await page.$eval('.byline', n => n.textContent), /छन्द: द्वादशाक्षरी उपजाति/);
    for (const route of ['lekhnath_paudyal/parishranta_chatak', 'jagannath_upadhyay_guraganyin/manushyajanma',
      'jagannath_upadhyay_guraganyin/duhkhiko_upakar_gar', 'bhanubhakta_acharya/ramayana', 'lekhnath_paudyal/gangga_gauri']) {
      await checkMixed(route);
      if (route.endsWith('/ramayana')) await page.screenshot({ path: '/tmp/prosody-ramayana-passage.png', fullPage: false });
    }
    console.log('PASS: three archive metre families and the metres of five mixed works, including paginated books');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    for (const id of ['ramal_musamman_mahzuf', 'hazaj_musamman_salim', 'hazaj_musaddas_mahzuf',
      'mutaqarib_musamman_mahzuf', 'kamil_musamman_salim', 'vidyunmala', 'mattamayuri',
      'pramanika', 'giti', 'pushpitagra', 'aupachchhandasika', 'padakulak', 'sawai', 'vir', 'sar', 'sarasi', 'arya', 'rathoddhata', 'sragvini', 'dodhaka', 'kanakamanjari', 'muzare_musamman_akhrab']) {
      await go('chhandas/' + id + '/');
      assert.ok(await page.$('.works li'));
      assert.ok(await page.$('.prosody-write'));
      if (id === 'ramal_musamman_mahzuf') await page.screenshot({ path: '/tmp/prosody-bahr.png', fullPage: true });
    }
    await go('authors/motiram_bhatta/apsara_jhain_sbargaka/');
    assert.match(await page.$eval('.byline', n => n.textContent), /रमल मुसम्मन महजूफ/);
    for (const route of ['devkota/yatri', 'devkota/luni', 'bhimnidhi_tiwari/chadbad']) {
      await go('authors/' + route + '/');
      assert.equal(await page.$('.byline a[href*="chhandas/"]'), null, 'unresolved rhythms must not publish a guessed tag');
    }
    console.log('PASS: added archive categories and unresolved exclusions');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    await go('authors/devkota/pagal/');
    assert.match(await page.$eval('.byline', n => n.textContent), /मुक्तछन्द/);
    await go('chhandas/jhyaure/');
    assert.ok(await page.$('.prosody-write'));
    console.log('PASS: reviewed free verse and folk metre have writing links');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    await go('chhandas/malini/');
    await page.click('.metre-guide > summary');
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('.prosody-write')]);
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(new URL(page.url()).pathname, '/kavita-lekhan/');
    assert.equal(await page.$eval('#chhanda-tool', n => n.dataset.metre), 'malini');
    assert.equal(new URL(page.url()).searchParams.has('metre'), false);
    const draft = 'मेरो सुरक्षित मस्यौदा';
    await page.type('#poem', draft); await pause(250);
    await go('chhandas/shardul/');
    await page.click('.metre-guide > summary');
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), page.click('.prosody-write')]);
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await page.$eval('#chhanda-tool', n => n.dataset.metre), 'shardul');
    assert.equal(await page.$eval('#poem', n => n.value), draft);
    await page.click('#undo');
    assert.equal(await page.$eval('#chhanda-tool', n => n.dataset.metre), 'malini');
    assert.equal(await page.$eval('#poem', n => n.value), draft);
    await page.reload({ waitUntil: 'networkidle0' });
    await page.waitForSelector('#chhanda-tool[data-ready=true]');
    assert.equal(await page.$eval('#chhanda-tool', n => n.dataset.metre), 'malini');
    assert.equal(await page.$eval('#poem', n => n.value), draft);
    console.log('PASS: writer presets retain existing drafts and can be undone');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    await go('?q=malini');
    await page.waitForSelector('#results a[href*="radhakrishna/"]');
    await go('?q=upajati');
    await page.waitForSelector('#results a[href*="katai_kharani_chhari_bhus_katai/"]');
    await go('?q=anushtup');
    await page.waitForSelector('#results a[href*="manoladdu/"]');
    await go('?q=panchachamara');
    await page.waitForSelector('#results a[href*="dagbatti/"]');
    console.log('PASS: Roman metre names find reviewed works in the main search');
  },
  async ({ page, go, pause, requests, checkMixed }) => {
    await page.setViewport({ width: 390, height: 844 });
    await go('chhandas/muktachhanda/');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await pause(350);
    await page.screenshot({ path: '/tmp/prosody-browse-mobile.png', fullPage: false });
    console.log('PASS: mobile and dark-theme browsing without browser errors');
  },
  ...[0, 1, 2, 3].map(part => async ({ page, checkMixed }) => {
    let count = 0;
    for (const route of remainingMixed.filter((_, i) => i % 4 === part)) {
      count += await checkMixed(route);
      if (route.endsWith('/tarun_tapasi')) await page.screenshot({ path: '/tmp/prosody-tarun-passage.png', fullPage: false });
    }
    console.log(`PASS: ${count} metres in the other mixed works, part ${part + 1} of 4`);
  }),
];

(async () => {
  // Side by side, each in a browser of its own: pages of one browser wait for each other.
  const waiting = [...scenarios], workers = Number(process.env.WORKERS) || Math.min(5, require('node:os').cpus().length);
  await Promise.all(Array.from({ length: workers }, async () => { while (waiting.length) await run(waiting.shift()); }));
})().catch(error => { console.error(error); process.exitCode = 1; });
