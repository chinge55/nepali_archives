// Compare cold page loads on the same build server. Normalize text to gzip -9
// so a local HTTP server and a compressing proxy give comparable byte counts.
const assert = require('node:assert/strict');
const {gzipSync} = require('node:zlib');
const puppeteer = require('puppeteer');
const base = process.env.ARCHIVE_TEST_URL || 'http://127.0.0.1:8262/';
const pages = [
  ['', 105000],
  ['authors/devkota/', 130000],
  ['authors/lekhnath_paudyal/chariko_bilap/', 100000],
  ['patro/', 100000],
  ['collections/', 155000],
  ['kavita-lekhan/', 120000],
  ['kundali/', 130000],
];
// The verse writer is a tool: its help is script, but not more than this before somebody writes.
const SCRIPTS = {'kavita-lekhan/': 31000, 'kundali/': 26500};
// The chart has styles of its own beside those of the site.
const STYLES = {'kundali/': 11200};

async function measure(browser, path, limit) {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  await page.setViewport({width: 1366, height: 844});
  const responses = [];
  // The browser fetches the site's icon (1 KB) once, in its own time, during whichever page is open then.
  page.on('response', response => { if (!response.url().endsWith('/favicon.png')) responses.push(response); });
  await page.goto(new URL(path, base).href, {waitUntil: 'networkidle0'});
  await page.evaluate(() => document.fonts.ready);
  let total = 0, fonts = 0, css = 0, js = 0;
  for (const response of responses) {
    const url = new URL(response.url());
    assert.equal(url.origin, new URL(base).origin, url.href);
    assert.ok(response.ok(), url.href);
    const bytes = await response.buffer();
    const type = response.request().resourceType();
    const size = ['document', 'script', 'stylesheet'].includes(type) || /\.(svg|json)$/.test(url.pathname)
      ? gzipSync(bytes, {level: 9}).length : bytes.length;
    total += size;
    if (type === 'font') fonts++;
    if (type === 'stylesheet') css += size;
    if (type === 'script') js += size;
    assert.doesNotMatch(url.pathname, /\/(dialog|worker-service|service)\.js$/);
    assert.doesNotMatch(url.pathname, /logo-hover/, 'Animation frames wait for a hover');
  }
  console.log(path || '/', {total, fonts, css, js, requests: responses.length});
  if (!process.env.REPORT_ONLY) {
    assert.equal(fonts, 2, 'Expect one variable font per script');
    assert.ok(total <= limit, path + ' exceeded initial byte budget');
    assert.ok(css <= (STYLES[path] || 9600), 'CSS byte budget exceeded');
    if (!path) {
      // A visitor who only searches does not pay for the portraits and covers; they come when the reader nears them.
      const drawings = () => responses.filter(r => /\/(drawings|covers)\//.test(r.url())).length;
      assert.equal(drawings(), 0, 'portraits or covers load before they are near the screen');
      await page.evaluate(() => document.querySelector('.authors').scrollIntoView({behavior: 'instant'}));
      await page.waitForFunction(() => [...document.querySelectorAll('.authors img')].every(i => i.complete && i.naturalWidth), {timeout: 5000});
      assert.ok(drawings() > 0);
      await page.evaluate(() => document.querySelector('.books').scrollIntoView({behavior: 'instant'}));
      await page.waitForFunction(() => [...document.querySelectorAll('.art img')].every(i => i.complete && i.naturalWidth), {timeout: 5000});
      // A reader who jumps to the end, past the portraits, still sees the covers.
      await page.goto(new URL('?jump', base).href, {waitUntil: 'networkidle0'});
      await page.evaluate(() => scrollTo({top: document.body.scrollHeight, behavior: 'instant'}));
      await page.waitForFunction(() => [...document.querySelectorAll('.art img')].every(i => i.complete && i.naturalWidth), {timeout: 5000});
    }
    if (path === 'collections/') {
      // Only the covers on the screen and half a screen below it are fetched; the others come before the reader does.
      const state = () => page.$$eval('.tile .art', covers => covers.map(cover => {
        const {top} = cover.getBoundingClientRect(), image = cover.querySelector('img');
        return {ahead: top / innerHeight, there: image.complete && image.naturalWidth > 0};
      }));
      const wrong = (await state()).filter(c => c.there !== c.ahead < 1.5);
      assert.deepEqual(wrong, [], 'covers fetched too early or missing');
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += innerHeight / 2) {
          scrollTo({top: y, behavior: 'instant'});
          await new Promise(done => setTimeout(done, 80));
        }
      });
      await page.waitForFunction(() => [...document.querySelectorAll('.tile .art img')].every(i => i.complete && i.naturalWidth), {timeout: 5000});
      // Opened at a place far down, the covers there are the ones that come.
      await page.goto(new URL('collections/?place#' + await page.$$eval('.group[id]', groups => groups.at(-1).id), base).href, {waitUntil: 'networkidle0'});
      const lower = await state();
      assert.ok(lower.every(c => c.there || c.ahead < -.5 || c.ahead > 1), 'covers on the screen are there');
    }
    const reader = path.includes('chariko_bilap');
    assert.ok(js <= (SCRIPTS[path] || (reader ? 5200 : 11000)), 'JS byte budget exceeded');
    // Word lists, guides and the detector wait until they are asked for.
    if (path === 'kundali/') assert.ok(!responses.some(r => /astronomy/.test(r.url())), 'the astronomy waits until the form is touched');
    if (path === 'kavita-lekhan/') assert.deepEqual(responses.map(r => new URL(r.url()).pathname).filter(name => /\/type\/|identify|writer-data/.test(name)), []);
    if (reader) {
      await page.waitForSelector('.ra-whole', {visible: true, timeout: 3000});
      assert.equal(await page.$('.ra-panel'), null);
      await page.setJavaScriptEnabled(false);
      await page.reload();
      assert.equal(await page.$$eval('.work .ln', lines => lines.length), 20);
    }
  }
  await page.close();
}

(async () => {
  const browser = await puppeteer.launch({headless: 'new', args: ['--no-sandbox']});
  try {
    for (const [path, limit] of pages) await measure(browser, path, limit);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
