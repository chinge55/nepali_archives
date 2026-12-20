/* Run after build_site. SITE_DIR picks another build; passage checks need --reader-assistance.
   Covers the RN switch and the phone layout of every kind of page in both scripts. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const puppeteer = require('puppeteer');
const site = path.resolve(process.env.SITE_DIR || path.join(__dirname, '../../../site'));
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2'};
const server = http.createServer((request, response) => {
  let file = path.join(site, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (file.endsWith(path.sep)) file = path.join(file, 'index.html');
  if (!file.startsWith(site) || !fs.existsSync(file)) { response.writeHead(404); response.end(); return; }
  response.writeHead(200, {'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream'});
  fs.createReadStream(file).pipe(response);
});
const KEPT = '#type-tool,.thelp,.page-type .lead,#chhanda-tool,[data-keep-script],script,style,noscript,textarea,svg,.metre-pattern,.metre-reading,.metre-legend';
const PAGES = ['', 'authors/', 'authors/devkota/', 'authors/lekhnath_paudyal/', 'authors/shilaj_baral/', 'authors/devkota/munamadan/',
  'authors/devkota/pramithas/', 'authors/guruprasad_mainali/naso/', 'genres/kavita/', 'collections/', 'chhandas/', 'patro/', 'kundali/', 'type/',
  'kavita-lekhan/', 'reading-list/', 'stats/', 'about.html', 'ocr/'].filter(p => fs.existsSync(path.join(site, p.endsWith('.html') ? p : p + 'index.html')));

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const browser = await puppeteer.launch({headless: 'new', args: ['--no-sandbox']});
  const problems = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', error => problems.push('script error: ' + error.message));
    const script = roman => page.waitForFunction(on => (document.documentElement.dataset.script === 'roman') === on, {}, roman);

    for (const roman of [false, true]) {
      await page.goto(base + 'about.html');
      await page.evaluate(on => on ? localStorage.setItem('script', 'roman') : localStorage.removeItem('script'), roman);
      for (const width of [320, 360, 375, 390, 430, 768, 1024]) {
        await page.setViewport({width, height: 800, isMobile: true, hasTouch: true});
        for (const url of PAGES) {
          await page.goto(base + url, {waitUntil: 'load'});
          await script(roman);
          const found = await page.evaluate(kept => {
            const out = [], box = s => document.querySelector(s).getBoundingClientRect();
            if (document.documentElement.scrollWidth > innerWidth) {
              const wide = [...document.querySelectorAll('main *, header *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).slice(0, 3);
              out.push('overflow ' + wide.map(el => el.tagName + '.' + el.className).join(' '));
            }
            const nav = document.querySelector('header.site nav');
            if (box('header.site nav').height > 60) out.push('menu wraps');
            if (innerWidth >= 360 && nav.scrollWidth > nav.clientWidth + 1) out.push('menu cut off');
            const rn = box('#script'), theme = box('#themed');
            if (Math.abs(rn.y + rn.height / 2 - theme.y - theme.height / 2) > 2 || rn.right > theme.x + 1) out.push('header buttons misaligned');
            for (const img of document.querySelectorAll('main img')) if (img.getBoundingClientRect().width > innerWidth * .5) out.push('large image ' + img.className);
            for (const field of document.querySelectorAll('input:not([type=checkbox]), textarea, select'))
              if (field.checkVisibility() && parseFloat(getComputedStyle(field).fontSize) < 16) out.push('small field ' + (field.id || field.name || field.className));
            if (document.documentElement.dataset.script === 'roman') {
              const walker = document.createTreeWalker(document.body, 4);
              while (walker.nextNode()) if (/[\u0904-\u0939\u0966-\u096f]/.test(walker.currentNode.data) && !walker.currentNode.parentNode.closest(kept)) { out.push('left in Devanagari: ' + walker.currentNode.data.trim().slice(0, 30)); break; }
            }
            return out;
          }, KEPT);
          for (const item of found) problems.push(`${roman ? 'RN' : 'ने'} ${width} /${url}: ${item}`);
        }
      }
    }

    // One click there and back restores every character and keeps the reading position.
    await page.evaluate(() => localStorage.removeItem('script'));
    await page.setViewport({width: 390, height: 800, isMobile: true, hasTouch: true});
    for (const url of ['authors/devkota/munamadan/', 'authors/devkota/', '']) {
      await page.goto(base + url, {waitUntil: 'load'});
      const read = () => page.evaluate(() => document.querySelector('main').textContent);
      const before = await read();
      await page.evaluate(() => scrollTo({top: 2500, behavior: 'instant'}));
      const line = await page.evaluateHandle(() => document.elementFromPoint(innerWidth / 2, innerHeight / 3));
      const top = () => line.evaluate(el => el.getBoundingClientRect().top);
      const at = await top();
      await page.$eval('#script', el => el.click());
      await script(true);
      if (url.includes('munamadan')) assert.ok(Math.abs(await top() - at) < 3, 'the line being read stays in place');
      assert.equal(await page.evaluate(() => NepaliRoman.source(document.querySelector('main'))), before, url + ': source text is unchanged');
      await page.reload({waitUntil: 'load'});
      await script(true); // remembered
      await page.$eval('#script', el => el.click());
      await script(false);
      assert.equal(await read(), before, url + ': Devanagari is restored exactly');
    }

    // Dynamic content, title search in both scripts, and explanations of the source text.
    await page.evaluate(() => localStorage.setItem('script', 'roman'));
    await page.goto(base + 'authors/devkota/', {waitUntil: 'load'});
    for (const query of ['मुना मदन', 'muna madan']) {
      await page.$eval('#q', (el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); }, query);
      await page.waitForFunction(() => /\d+ kriti/.test(document.querySelector('#hint').textContent));
      assert.ok(await page.$$eval('ul.works li', els => els.some(el => el.checkVisibility() && /Muna Madan/.test(el.textContent))), query);
    }
    await page.goto(base + 'authors/devkota/munamadan/', {waitUntil: 'load'});
    if (await page.$('script[data-reader-work]')) {
      await page.waitForSelector('.ra-passage');
      const clear = await page.evaluate(() => {
        const text = document.querySelector('.work').getBoundingClientRect().right;
        return [...document.querySelectorAll('.ra-passage svg')].slice(0, 20).every(el => { const r = el.getBoundingClientRect(); return r.left >= text - 1 && r.right <= innerWidth; });
      });
      assert.ok(clear, 'passage marks stay in the margin');
      const picked = await page.evaluate(() => {
        const ln = document.querySelector('.work .ln'), node = document.createTreeWalker(ln, 4).nextNode(), range = new Range();
        range.setStart(node, 1); range.setEnd(node, 2);
        return NepaliRoman.source(range);
      });
      assert.match(picked, /^[\u0900-\u097f]+$/, 'a partly selected Roman word gives its Nepali word');
    } else console.log('Passage checks skipped: built without reader assistance');
    assert.deepEqual([...new Set(problems)], []);
    console.log('Roman Nepali and phone layout checks passed on', PAGES.length, 'pages');
  } finally {
    if (problems.length) console.log([...new Set(problems)].join('\n'));
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error.message.slice(0, 600)); process.exitCode = 1; });
