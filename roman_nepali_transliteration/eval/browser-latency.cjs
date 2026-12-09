// Measure trusted keydown to suggestion DOM update on the served /type/ page.
const puppeteer = require('puppeteer');

(async () => {
  const browser = await puppeteer.launch({headless: 'new', args: ['--no-sandbox']});
  try {
    for (const rate of [1, 4]) {
      const context = await browser.createIncognitoBrowserContext();
      const page = await context.newPage();
      if (rate > 1) await page.setViewport({width: 390, height: 844, isMobile: true});
      const session = await page.target().createCDPSession();
      await session.send('Emulation.setCPUThrottlingRate', {rate});
      await page.goto(process.env.TYPE_TEST_URL || 'http://localhost:8261/type/', {waitUntil: 'networkidle0'});
      await page.focus('#inp');
      // Exercise the real input event handler after the background dictionaries load.
      await page.evaluate(() => {
        const field = document.querySelector('#inp');
        let start;
        window.samples = [];
        field.addEventListener('keydown', e => { start = /^[a-z]$/.test(e.key) ? e.timeStamp : null; }, true);
        field.addEventListener('input', e => {
          if (e.isTrusted && start != null && document.querySelector('.tcand.first')) {
            window.samples.push(performance.now() - start);
            start = null;
          }
        });
      });
      for (let repeat = 0; repeat < 3; repeat++) {
        await page.keyboard.type('mero naam vidyalayaharulai vyutpattishastra sushuptavastha ghrrtavyakshan pani vayo ');
      }
      const values = await page.evaluate(() => window.samples.sort((a, b) => a - b));
      if (values.length < 200) throw Error('Insufficient keyboard samples');
      console.log(JSON.stringify({cpuThrottle: rate, keystrokes: values.length,
        p95ms: +values[Math.ceil(values.length * .95) - 1].toFixed(2), maxMs: +values.at(-1).toFixed(2)}));
      await context.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
