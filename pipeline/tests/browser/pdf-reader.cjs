/* Browser regressions for scan rendering, responsive zoom and PDF editions.
 * Serve the generated site, then set PDF_TEST_URL to its origin.
 * Optional PDF_SCREENSHOTS saves the two viewer captures for visual review.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('puppeteer');
const base = (process.env.PDF_TEST_URL || 'http://localhost:8262/').replace(/\/?$/, '/');

(async () => {
  const browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    for (const width of [1440, 390]) {
      await page.setViewport({ width, height: 900 });
      await page.goto(base + 'authors/devkota/munamadan/pdf/', { waitUntil: 'networkidle0' });
      // A canvas element can exist before the scan has actually painted.
      await page.waitForFunction(() => {
        const canvas = document.querySelector('.pdfpage canvas');
        if (!canvas) return false;
        const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 0; i < pixels.length; i += 64) {
          if (pixels[i + 3] > 0 && pixels[i] < 180) return true;
        }
        return false;
      }, { timeout: 30000, polling: 500 });
      if (process.env.PDF_SCREENSHOTS) {
        fs.mkdirSync(process.env.PDF_SCREENSHOTS, { recursive: true });
        await page.screenshot({ path: path.join(process.env.PDF_SCREENSHOTS, `all-pdf-${width}.png`) });
      }
      const initial = await page.$eval('.pdfpages', e => e.clientWidth);
      await page.click('#pdfplus');
      assert.ok(await page.$eval('.pdfpages', e => e.clientWidth) > initial, 'zoom must enlarge on phones too');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'zoom stays inside viewer');
      if (width === 390) {
        assert.ok(await page.$eval('.pdfviewport', e => e.scrollWidth > e.clientWidth));
        await page.$eval('.pdfviewport', e => { e.scrollLeft = 30; });
        assert.ok(await page.$eval('.pdfviewport', e => e.scrollLeft > 0), 'enlarged page can pan');
      }
      await page.click('#pdfminus');
      assert.equal(await page.$eval('.pdfpages', e => e.clientWidth), initial);
      for (let i = 0; i < 8; i++) await page.click('#pdfplus');
      assert.equal(await page.$eval('#pdfplus', e => e.disabled), true);
      for (let i = 0; i < 8; i++) await page.click('#pdfminus');
      assert.equal(await page.$eval('#pdfminus', e => e.disabled), true);
    }
    await page.goto(base + 'authors/devkota/munamadan/', { waitUntil: 'networkidle0' });
    const options = await page.$$eval('.pdf-edition option', nodes => nodes.map(e => e.value));
    assert.ok(options.length >= 2);
    assert.equal(await page.$$eval('.pdfacts .action-icon', nodes => nodes.length), 2);
    assert.doesNotMatch(await page.$eval('.pdfacts', node => node.textContent), /📖|⬇/);
    const originalDownload = await page.$eval('.pdf-choice-download', e => e.href);
    await page.select('.pdf-edition', options[1]);
    assert.equal(await page.$eval('.pdf-choice-view', e => e.getAttribute('href')), options[1]);
    assert.notEqual(await page.$eval('.pdf-choice-download', e => e.href), originalDownload);
    assert.deepEqual(errors, []);
    console.log('PASS: painted scans, desktop/mobile zoom, horizontal pan, zoom limits and edition links');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
