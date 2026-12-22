// Measure the rendered archive results, including the real Pagefind index.
// SEARCH_TEST_URL=http://localhost:8262/ node pipeline/tests/browser/benchmark-search.cjs
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const base = process.env.SEARCH_TEST_URL || 'http://localhost:8262/';
const fixture = process.argv.includes('--holdout') ? 'search-holdout.tsv' : 'search-passages.tsv';
const rows = fs.readFileSync(path.join(__dirname, fixture), 'utf8')
  .trim().split(/\r?\n/).map(line => line.split('\t'));
const clean = text => text.normalize('NFC').replace(/[\u200c\u200d]/g, '')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

(async () => {
  const browser = await puppeteer.launch({headless:'new', args:['--no-sandbox']});
  try {
    const page = await browser.newPage(), errors = [], results = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(base, {waitUntil:'networkidle0'});
    for (const [category, input, phrase, target] of rows) {
      const start = await page.$eval('#q', (q, value) => {
        const start = performance.now();
        q.value = value;
        q.dispatchEvent(new Event('input', {bubbles:true}));
        return start;
      }, input);
      await page.waitForFunction(() => {
        const ft = document.querySelector('#ft');
        return ft.getAttribute('aria-busy') !== 'true' && ft.textContent && ft.textContent !== 'पाठभित्र खोज्दै…';
      });
      const {links, ms} = await page.$eval('#ft', (ft, start) => {
        if (ft.querySelector('.search-retry')) throw Error('Search failed');
        const links = [...ft.querySelectorAll('.ftlink')].map(a => ({
          url: new URL(a.href).pathname, marks: [...a.querySelectorAll('mark')].map(m => m.textContent),
        }));
        return {links, ms: Math.round(performance.now() - start)};
      }, start);
      const rank = links.findIndex(link => link.url === target) + 1;
      const exact = rank > 0 && links[rank - 1].marks.some(m => clean(m) === clean(phrase));
      results.push({category, input, rank, exact, ms, first: links[0]?.url || null});
    }
    if (errors.length) throw Error(errors.join('\n'));
    const times = results.map(r => r.ms).sort((a,b) => a - b);
    console.log(JSON.stringify({
      queries: rows.length, first: results.filter(r => r.rank === 1).length,
      top10: results.filter(r => r.rank > 0).length,
      firstWithPhrase: results.filter(r => r.rank === 1 && r.exact).length,
      medianMs: (times[Math.floor((times.length - 1) / 2)] + times[Math.floor(times.length / 2)]) / 2,
      p95Ms: times[Math.ceil(times.length * .95) - 1], results,
    }, null, 2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
