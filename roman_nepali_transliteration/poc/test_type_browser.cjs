/* Browser regressions for the built /type/ page.
 * Build the site and serve it, then run with puppeteer available on NODE_PATH:
 * TYPE_TEST_URL=http://localhost:8261/type/ node roman_nepali_transliteration/poc/test_type_browser.cjs
 * Clipboard assertions capture the API argument, not the operating-system clipboard.
 */
const assert = require('node:assert/strict');
const puppeteer = require('puppeteer');
const url = process.env.TYPE_TEST_URL || 'http://localhost:8261/type/';
// Each worker has a browser of its own: pages of one browser wait for each other when one is in the background.
const WORKERS = Number(process.env.WORKERS || Math.min(5, require('node:os').cpus().length)), scenarios = [], failed = [];
let count = 0;
const pause = ms => new Promise(r => setTimeout(r, ms));
function test(name, ...rest) {
  if (!process.env.TYPE_TEST_FILTER || new RegExp(process.env.TYPE_TEST_FILTER).test(name)) scenarios.push([name, ...rest]);
}
async function run(browser, name, fn, configure) {
  const context = await browser.createIncognitoBrowserContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.evaluateOnNewDocument(() => {
    window.copied = null;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async text => { window.copied = text; }
    }});
  });
  try {
    if (configure) await configure(page);
    await page.goto(url, {waitUntil: configure ? 'domcontentloaded' : 'networkidle0'});
    await fn(page);
    assert.deepEqual(errors, [], 'uncaught browser errors');
    console.log(`PASS ${++count}: ${name}`);
  } finally { await context.close(); }
}
const output = p => p.$eval('#out', el => el.value);
const input = (p, text) => p.type('#inp', text);
const copy = async p => { await p.click('#copy'); await p.waitForFunction(() => window.copied !== null); return p.evaluate(() => window.copied); };
(async () => {
  test('ordinary sentence', async p => {
    await input(p, 'mero naam ho '); assert.equal(await output(p), 'मेरो नाम हो ');
  });
  test('aliases, suffixes and English survive Space and paste', async p => {
    await input(p, 'vayo '); await p.keyboard.sendCharacter('vidyalayaharulai file ');
    assert.equal(await output(p), 'भयो विद्यालयहरूलाई file ');
  });
  test('spoken spellings and verbs commit the displayed first choice', async p => {
    await input(p, 'aaja ma gharma ');
    await input(p, 'aauchhu');
    await p.waitForFunction(() => document.querySelector('.tcand.first')?.dataset.value === 'आउँछु');
    await p.keyboard.press('Space');
    assert.equal(await output(p), 'आज म घरमा आउँछु ');
  });
  test('spelling predictor works on unfamiliar words and preserves the alternate', async p => {
    await p.waitForSelector('#type-tool[data-spelling="ready"][data-words=all]');
    await input(p, 'abhilekhalaya');
    assert.equal(await p.$eval('.tcand.first', el => el.dataset.value), 'अभिलेखालय');
    assert.ok(await p.$('.tcand[data-value="अभिलेखलय"]'));
    await p.keyboard.press('Space');
    await input(p, 'bhumandalikaran ');
    assert.equal(await output(p), 'अभिलेखालय भूमण्डलीकरण ');
  });
  test('subject agreement survives paste and resets after punctuation', async p => {
    await p.waitForSelector('#type-tool[data-spelling="ready"][data-words=all]');
    await p.focus('#inp');
    await p.keyboard.sendCharacter('maile dherai kaam gare. kaam gare ');
    assert.equal(await output(p), 'मैले धेरै काम गरेँ। काम गरे ');
  });
  test('replacement uses the subject at the cursor, not the end of the draft', async p => {
    await input(p, 'maile kaam ');
    const start = (await output(p)).length;
    await input(p, 'file. timi gharma ');
    await p.$eval('#out', (el, pos) => { el.focus(); el.setSelectionRange(pos, pos + 4); }, start);
    await input(p, 'gare');
    assert.equal(await p.$eval('.tcand.first', el => el.dataset.value), 'गरेँ');
    await p.keyboard.press('Space');
    assert.equal(await output(p), 'मैले काम गरेँ। तिमी घरमा ');
  });
  test('context distinguishes a head count from a destination', async p => {
    await input(p, 'dui jana ghar jana ');
    assert.equal(await output(p), 'दुई जना घर जान ');
  });
  test('missing spelling weights leave dictionary and rules usable', async p => {
    await p.waitForSelector('#type-tool[data-spelling="unavailable"][data-words=all]');
    await p.waitForFunction(() => document.querySelector('#status').textContent === '');
    await input(p, 'mero naam abhilekhalaya ');
    assert.equal(await output(p), 'मेरो नाम अभिलेखलय ');
  }, async p => {
    await p.setRequestInterception(true);
    p.on('request', r => r.url().includes('spelling.json') ? r.abort() : r.continue());
  });
  test('context follows the output cursor and resets at a new line', async p => {
    await input(p, 'ma office ma chhu');
    await p.keyboard.press('Enter');
    await input(p, 'ma ');
    assert.equal(await output(p), 'म office मा छु\nम ');
  });
  test('dictionary-backed context chooses water on a phone-sized screen', async p => {
    await p.setViewport({width: 390, height: 844, isMobile: true, hasTouch: true});
    await p.focus('#inp'); await p.keyboard.sendCharacter('पिउने ');
    await input(p, 'pani');
    await p.waitForFunction(() => document.querySelector('.tcand.first')?.dataset.value === 'पानी');
    await p.click('.tcand.first');
    assert.equal(await output(p), 'पिउने पानी ');
  });
  test('missing optional supplement leaves exact aliases and suffixes usable', async p => {
    await p.waitForFunction(() => document.querySelector('#status').textContent === '');
    await input(p, 'vayo kitabharulai ');
    assert.equal(await output(p), 'भयो किताबहरूलाई ');
  }, async p => {
    await p.setRequestInterception(true);
    p.on('request', r => r.url().includes('lexicon-extra.json') ? r.abort() : r.continue());
  });
  for (const [raw, expected] of [['2081','२०८१ '],['.','। '],['naam.','नाम। ']]) {
    await test(`candidate click preserves ${raw}`, async p => {
      await input(p,raw); await p.click('.tcand.first'); assert.equal(await output(p),expected);
    });
  }
  test('copy commits pending punctuation and copies exact visible text', async p => {
    await input(p,'mero naam.'); const text = await copy(p);
    assert.equal(text,'मेरो नाम। '); assert.equal(text,await output(p));
  });
  test('copy commits pending digits', async p => {
    await input(p,'2081'); assert.equal(await copy(p),'२०८१ ');
  });
  test('copy fallback includes pending text', async p => {
    await p.evaluate(() => {
      navigator.clipboard.writeText = async () => { throw Error('denied'); };
      document.execCommand = command => {
        if (command !== 'copy') return false;
        const el = document.activeElement;
        window.copied = el.value.slice(el.selectionStart,el.selectionEnd); return true;
      };
    });
    await input(p,'mero naam'); assert.equal(await copy(p),'मेरो नाम ');
  });
  test('copy replaces selected text', async p => {
    await input(p,'mero naam ');
    await p.$eval('#out', el => { el.focus(); el.setSelectionRange(5,8); });
    await input(p,'ghar'); assert.equal(await copy(p),'मेरो घर ');
  });
  test('pasted HTML stays literal and inert', async p => {
    const payload = "<img/src='missing'/onerror='window.injected=1'>";
    await p.focus('#inp'); await p.keyboard.sendCharacter(payload); await pause(100);
    assert.equal(await p.$eval('#cands', el => el.querySelectorAll('img,svg,b').length),0);
    assert.equal(await p.evaluate(() => window.injected),undefined);
    await p.click('.tcand.first'); assert.equal((await output(p)).trim(),payload);
  });
  test('failed rules show retry and preserve early input', async p => {
    await p.waitForSelector('#retry:not([hidden])');
    await input(p,'mero naam ');
    assert.equal(await p.$eval('#inp', el => el.value),'mero naam ');
    assert.equal(await output(p),'');
    p.removeAllListeners('request'); await p.setRequestInterception(false); await p.click('#retry');
    await p.waitForFunction(() => document.querySelector('#out').value.includes(' '));
    assert.equal((await output(p)).trim().split(/\s+/).length,2);
  }, async p => {
    await p.setRequestInterception(true);
    p.on('request',r => r.url().includes('/rules.json') ? r.abort() : r.continue());
  });
  let pendingRules;
  test('typing during initial loading preserves word boundaries', async p => {
    await input(p,'mero naam '); await (await pendingRules).continue();
    await p.waitForFunction(() => document.querySelector('#out').value.includes(' '));
    assert.equal((await output(p)).trim().split(/\s+/).length,2);
  }, async p => {
    await p.setRequestInterception(true);
    const isRules = r => r.url().includes('/rules.json');
    pendingRules = p.waitForRequest(isRules);
    p.on('request',r => { if (!isRules(r)) return r.continue(); });
  });
  let pendingEnglish;
  test('late English dictionary refreshes displayed and committed candidate', async p => {
    await p.waitForFunction(() => document.querySelector('#status').textContent === '');
    await input(p,'hello'); await (await pendingEnglish).continue();
    await p.waitForFunction(() => document.querySelector('.tcand.first')?.textContent.includes('hello'));
    await p.keyboard.sendCharacter(' '); assert.equal(await output(p),'hello ');
  }, async p => {
    await p.setRequestInterception(true);
    const isEnglish = r => r.url().includes('/english.json');
    pendingEnglish = p.waitForRequest(isEnglish);
    p.on('request',r => { if (!isEnglish(r)) return r.continue(); });
  });
  test('refresh restores output, pending input, mode, and selection', async p => {
    await input(p, 'mero naam'); await p.click('#engmode');
    await p.$eval('#out', el => el.setSelectionRange(0,4));
    await pause(350); await p.reload({waitUntil:'networkidle0'});
    assert.equal(await output(p),'मेरो ');
    assert.equal(await p.$eval('#inp',el => el.value),'naam');
    assert.equal(await p.$eval('#engmode',el => el.checked),false);
    assert.deepEqual(await p.$eval('#out',el => [el.selectionStart,el.selectionEnd]),[0,4]);
  });
  // Field and switch stand on the page before its script, for seconds on a slow connection.
  for (const [left, typed, expected] of [['', 'sathi', ['मेरो नाम ', 'sathi']], ['ho', 'sathi ', ['मेरो नाम हो साथी ', '']]])
    test(`words typed before the script came join the stored draft (${typed.trim()}${left && ' after ' + left})`, async p => {
      await input(p, 'mero naam ' + left); await pause(350);
      const early = await p.browserContext().newPage(), held = []; let hold = true;
      await early.setRequestInterception(true);
      early.on('request', r => hold && /\/type\/app\.js/.test(r.url()) ? held.push(r) : r.continue());
      const opened = early.goto(url, {waitUntil:'networkidle0'});
      while (!held.length) await pause(50);
      await early.waitForSelector('#out'); await early.bringToFront();
      await early.click('#engmode'); await early.type('#inp', typed);
      hold = false; for (const r of held) await r.continue();
      await opened; await early.waitForSelector('#type-tool[data-ready=true]'); await pause(200);
      assert.deepEqual([await output(early), await early.$eval('#inp', el => el.value)], expected);
      assert.equal(await early.$eval('#engmode', el => el.checked), false);
      await early.reload({waitUntil:'networkidle0'});
      assert.deepEqual([await output(early), await early.$eval('#inp', el => el.value)], expected);
    });
  test('conversion can be undone and redone', async p => {
    await input(p,'mero '); await p.click('#undo');
    assert.equal(await output(p),''); assert.equal(await p.$eval('#inp',el=>el.value),'mero');
    await p.click('#redo'); assert.equal(await output(p),'मेरो ');
    await p.focus('#out'); await p.keyboard.down('Control'); await p.keyboard.press('z'); await p.keyboard.up('Control');
    assert.equal(await output(p),'');
    await p.keyboard.down('Control'); await p.keyboard.down('Shift'); await p.keyboard.press('z');
    await p.keyboard.up('Shift'); await p.keyboard.up('Control');
    assert.equal(await output(p),'मेरो ');
  });
  test('clear removes saved draft and undo restores committed and pending text', async p => {
    await input(p,'mero naam'); await pause(300); await p.click('#clear');
    assert.equal(await output(p),'');
    assert.equal(await p.evaluate(() => localStorage.getItem('nepaliarchives:type:draft:v1')),null);
    await p.click('#undo'); assert.equal(await output(p),'मेरो ');
    assert.equal(await p.$eval('#inp',el=>el.value),'naam');
    await p.reload({waitUntil:'networkidle0'}); assert.equal(await output(p),'मेरो ');
  });
  test('clearing pending-only text is undoable', async p => {
    await input(p,'mero'); await p.click('#clear'); await p.click('#undo');
    assert.equal(await p.$eval('#inp',el=>el.value),'mero');
  });
  test('deleting all output does not lock direct editing', async p => {
    await input(p,'mero '); await p.focus('#out');
    await p.keyboard.down('Control'); await p.keyboard.press('a'); await p.keyboard.up('Control');
    await p.keyboard.press('Backspace');
    assert.equal(await p.$eval('#out',el=>el.readOnly),false);
    await p.keyboard.sendCharacter('नाम'); assert.equal(await output(p),'नाम');
    await p.click('#undo'); assert.equal(await output(p),'');
    await p.click('#undo'); assert.equal(await output(p),'मेरो ');
  });
  test('unavailable storage does not prevent typing or copying', async p => {
    await input(p,'mero naam'); await p.waitForFunction(() => document.querySelector('#out').value); await pause(350);
    assert.match(await p.$eval('#draftstatus',el=>el.textContent),/unavailable/);
    assert.equal(await copy(p),'मेरो नाम ');
  }, async p => {
    await p.evaluateOnNewDocument(() => {
      Storage.prototype.setItem = () => { throw Error('storage unavailable'); };
    });
  });
  test('malformed saved draft does not crash the tool', async p => {
    await input(p,'mero ');
    await p.waitForFunction(() => document.querySelector('#out').value);  // the rules may still be loading
    assert.equal(await output(p),'मेरो ');
  }, async p => {
    await p.evaluateOnNewDocument(() => localStorage.setItem('nepaliarchives:type:draft:v1','{bad'));
  });
  test('English case and structured tokens survive normal typing', async p => {
    await input(p,'School SMS OK covid19 gopal@home mero,naam ');
    assert.equal(await output(p),'School SMS OK covid19 gopal@home mero,naam ');
  });
  test('dates and decimals preserve their separators', async p => {
    await input(p,'2081-01-02 3.14 '); assert.equal(await output(p),'२०८१-०१-०२ ३.१४ ');
  });
  test('plain digits type normally and modified shortcuts select candidates', async p => {
    await input(p,'naam');
    const second = await p.$eval('.tcand:nth-child(2)',el=>el.lastChild.textContent);
    await p.keyboard.down('Alt'); await p.keyboard.press('2'); await p.keyboard.up('Alt');
    assert.equal((await output(p)).trim(),second);
  });
  test('Enter starts a line and Shift+Enter a paragraph', async p => {
    await input(p,'mero'); await p.keyboard.press('Enter'); await input(p,'naam');
    await p.keyboard.down('Shift'); await p.keyboard.press('Enter'); await p.keyboard.up('Shift');
    await input(p,'ho '); assert.equal(await output(p),'मेरो\nनाम\n\nहो ');
  });
  test('paragraph button finalizes pending input', async p => {
    await input(p,'mero'); await p.click('#paragraph'); await input(p,'naam ');
    assert.equal(await output(p),'मेरो\n\nनाम ');
  });
  test('pasted paragraph boundaries survive conversion and copy', async p => {
    await p.focus('#inp'); await p.keyboard.sendCharacter('mero naam\n\ntimro naam');
    assert.equal(await copy(p),'मेरो नाम\n\nतिम्रो नाम ');
  });
  test('composition is not committed until composition ends', async p => {
    await p.$eval('#inp',el => {
      el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
      el.value='mero ';
      el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
    });
    assert.equal(await output(p),'');
    await p.$eval('#inp',el => el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true})));
    assert.equal(await output(p),'मेरो ');
  });
  test('backspace reopens word at the output cursor', async p => {
    await input(p,'mero naam ');
    await p.$eval('#out',el=>el.setSelectionRange(5,5)); await p.focus('#inp');
    await p.keyboard.press('Backspace');
    assert.equal(await p.$eval('#inp',el=>el.value),'mero');
    assert.deepEqual(await p.$eval('#out',el=>[el.selectionStart,el.selectionEnd]),[0,4]);
    await p.keyboard.down('Control'); await p.keyboard.press('a'); await p.keyboard.up('Control');
    await input(p,'timro '); assert.equal(await output(p),'तिम्रो नाम ');
  });
  test('held Backspace erases pending input and continues through committed words', async p => {
    await input(p, 'mero naam ho');
    const pending = () => p.$eval('#inp', el => el.value);
    // Repeated keydowns without keyup exercise the browser's auto-repeat path.
    const back = () => p.keyboard.down('Backspace');
    await back(); await back();
    assert.equal(await pending(), '');
    assert.equal(await output(p), 'मेरो नाम ');
    await back();
    assert.equal(await pending(), 'naam');
    for (let i = 0; i < 4; i++) await back();
    assert.equal(await pending(), '');
    assert.equal(await output(p), 'मेरो ');
    await back();
    assert.equal(await pending(), 'mero');
    for (let i = 0; i < 5; i++) await back();
    await p.keyboard.up('Backspace');
    assert.equal(await output(p), '');
    assert.equal(await pending(), '');
    assert.equal(await p.$('.tcand'), null);
    assert.equal(await p.evaluate(() => document.activeElement.id), 'inp');
    await input(p, 'ghar '); assert.equal(await output(p), 'घर ');
  });
  test('input-only Backspace reopens a word and can erase it at the caret', async p => {
    await p.setViewport({width: 390, height: 844, isMobile: true, hasTouch: true});
    await input(p, 'mero naam ho ');
    await p.$eval('#out', el => el.setSelectionRange(9, 9));
    const handled = await p.$eval('#inp', el => !el.dispatchEvent(new InputEvent('beforeinput', {
      inputType: 'deleteContentBackward', bubbles: true, cancelable: true
    })));
    assert.equal(handled, true);
    const reopened = await p.$eval('#inp', el => el.value);
    assert.match(reopened, /^na+m$/);
    await p.$eval('#inp', el => {
      el.dispatchEvent(new CompositionEvent('compositionstart', {bubbles: true}));
      const deletion = {inputType: 'deleteContentBackward', isComposing: true, bubbles: true};
      el.dispatchEvent(new InputEvent('beforeinput', deletion));
      el.value = '';
      el.dispatchEvent(new InputEvent('input', deletion));
    });
    assert.equal(await output(p), 'मेरो नाम हो ');
    await p.$eval('#inp', el => el.dispatchEvent(new CompositionEvent('compositionend', {bubbles: true})));
    assert.equal(await output(p), 'मेरो हो ');
    assert.deepEqual(await p.$eval('#out', el => [el.selectionStart, el.selectionEnd]), [5, 5]);
    await p.click('#undo');
    assert.equal(await output(p), 'मेरो नाम हो ');
    assert.equal(await p.$eval('#inp', el => el.value), reopened);
    await p.click('#redo');
    assert.equal(await output(p), 'मेरो हो ');
  });
  test('Backspace removes paragraph breaks one at a time before reopening a word', async p => {
    await input(p, 'mero'); await p.click('#paragraph');
    await p.keyboard.press('Backspace'); assert.equal(await output(p), 'मेरो\n');
    await p.keyboard.press('Backspace'); assert.equal(await output(p), 'मेरो');
    assert.equal(await p.$eval('#inp', el => el.value), '');
    await p.keyboard.press('Backspace');
    assert.equal(await p.$eval('#inp', el => el.value), 'mero');
  });
  test('repeated taps after picking a suggestion can finish erasing a restored draft', async p => {
    await input(p, 'mero naam'); await p.click('.tcand.first');
    await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace');
    await p.reload({waitUntil:'networkidle0'});
    assert.equal(await p.$eval('#inp', el => el.value), 'naa');
    await p.focus('#inp');
    for (let i = 0; i < 3; i++) await p.keyboard.press('Backspace');
    assert.equal(await output(p), 'मेरो ');
    await p.keyboard.press('Backspace');
    assert.equal(await p.$eval('#inp', el => el.value), 'mero');
  });
  test('suggestions are reachable and selectable using only the keyboard', async p => {
    await input(p,'naam'); await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => document.activeElement.classList.contains('tcand')),true);
    await p.keyboard.press('ArrowRight');
    const choice = await p.evaluate(() => document.activeElement.dataset.value);
    await p.keyboard.press('Enter'); assert.equal((await output(p)).trim(),choice);
    assert.equal(await p.evaluate(() => document.activeElement.id),'inp');
  });
  test('mobile input stays visible and stable as suggestions change', async p => {
    await p.setViewport({width:375,height:667});
    const before = await p.$eval('#inp',el=>el.getBoundingClientRect().top);
    assert.ok(before < 400, `input begins at ${before}`);
    await input(p,'naam');
    assert.equal(await p.$eval('#inp',el=>el.getBoundingClientRect().top),before);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.setViewport({width:320,height:568});
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  test('simulated keyboard mode retains essential controls', async p => {
    await p.setViewport({width:375,height:360});
    await p.evaluate(() => document.body.classList.add('kbd'));
    for (const id of ['inp','out','copy','engmode','undo','redo','paragraph','clear']) {
      assert.ok(await p.$eval('#'+id,el=>el.getBoundingClientRect().height > 0),id+' is visible');
    }
    assert.ok(await p.$eval('#copy',el=>el.getBoundingClientRect().bottom < innerHeight));
    assert.ok(await p.$eval('#engmode',el=>el.getBoundingClientRect().bottom < innerHeight));
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
  test('clipboard fallback copies the original snapshot after a delayed failure', async p => {
    await p.evaluate(() => {
      navigator.clipboard.writeText = () => new Promise((resolve,reject) => { window.rejectCopy = reject; });
      document.execCommand = () => { window.copied = document.activeElement.value; return true; };
    });
    await input(p,'mero naam'); await p.click('#copy');
    await input(p,'ho '); await p.evaluate(() => window.rejectCopy(Error('denied')));
    await p.waitForFunction(() => window.copied !== null);
    assert.equal(await p.evaluate(() => window.copied),'मेरो नाम ');
    assert.equal(await output(p),'मेरो नाम हो ');
  });
  test('copy reports failure when both clipboard paths fail', async p => {
    await p.evaluate(() => {
      navigator.clipboard.writeText = async () => { throw Error('denied'); };
      document.execCommand = () => false;
    });
    await input(p,'mero'); await p.click('#copy');
    assert.match(await p.$eval('#toast',el=>el.textContent),/मिलेन/);
    assert.equal(await output(p),'मेरो ');
  });
  test('clear followed by refresh does not resurrect the draft', async p => {
    await input(p,'mero naam'); await p.click('#clear');
    await p.reload({waitUntil:'networkidle0'});
    assert.equal(await output(p),''); assert.equal(await p.$eval('#inp',el=>el.value),'');
  });
  test('undoing a replacement restores its output selection and pending word', async p => {
    await input(p,'mero naam ');
    await p.$eval('#out',el=>el.setSelectionRange(5,8)); await input(p,'ghar ');
    assert.equal(await output(p),'मेरो घर '); await p.click('#undo');
    assert.equal(await output(p),'मेरो नाम ');
    assert.equal(await p.$eval('#inp',el=>el.value),'ghar');
    assert.deepEqual(await p.$eval('#out',el=>[el.selectionStart,el.selectionEnd]),[5,8]);
  });
  test('dictionary failure leaves basic typing and a visible explanation', async p => {
    await p.waitForFunction(() => document.querySelector('#status').textContent.includes('unavailable'));
    await input(p,'mero '); assert.ok((await output(p)).trim().length > 0);
    assert.match(await p.$eval('#status',el=>el.textContent),/basic typing/);
  }, async p => {
    await p.setRequestInterception(true);
    p.on('request',r => /lexicon-(core|full)\.json/.test(r.url()) ? r.abort() : r.continue());
  });
  test('failed engine module can be retried without losing typed text', async p => {
    await p.waitForSelector('#retry:not([hidden])'); await input(p,'mero naam ');
    p.removeAllListeners('request'); await p.setRequestInterception(false); await p.click('#retry');
    await p.waitForFunction(() => document.querySelector('#out').value.trim().split(/\s+/).length === 2);
    assert.equal(await p.$eval('#inp',el=>el.value),'');
  }, async p => {
    await p.setRequestInterception(true);
    p.on('request',r => r.url().includes('/engine.js') ? r.abort() : r.continue());
  });
  test('reopening manually edited text preserves its punctuation', async p => {
    await input(p,'mero '); await p.focus('#out');
    await p.keyboard.down('Control'); await p.keyboard.press('a'); await p.keyboard.up('Control');
    await p.keyboard.sendCharacter('नाम, '); await p.focus('#inp');
    await p.keyboard.press('Backspace');
    assert.match(await p.$eval('#inp',el=>el.value),/,$/);
    await p.keyboard.press('Space'); assert.equal(await output(p),'नाम, ');
  });
  test('typing begins with the common words while the other lists are on their way', async p => {
    await input(p, 'mero ghar ');
    await p.waitForFunction(() => document.querySelector('#out').value === 'मेरो घर ');
    assert.deepEqual(p.asked, ['lexicon-core.json', 'english.json']);
    p.free();
    await p.waitForSelector('#type-tool[data-spelling=ready]');
    for (let i = 0; i < 50 && p.asked.length < 5; i++) await pause(100);
    assert.deepEqual(p.asked, ['lexicon-core.json', 'english.json', 'spelling.json', 'lexicon-extra.json', 'lexicon-full.json']);
    await pause(300); assert.equal(await output(p), 'मेरो घर ');
  }, async p => {
    const held = []; let hold = true; p.asked = [];
    p.free = () => { hold = false; for (const request of held) request.continue(); };
    await p.setRequestInterception(true);
    p.on('request', r => {
      const name = new URL(r.url()).pathname.split('/').at(-1);
      if (!/^(english|spelling|lexicon-\w+)\.json$/.test(name)) return r.continue();
      p.asked.push(name);
      if (hold && name !== 'lexicon-core.json') held.push(r); else r.continue();
    });
  });
  const total = scenarios.length;
  await Promise.all(Array.from({length: WORKERS}, async () => {
    const browser = await puppeteer.launch({headless:'new',args:['--no-sandbox']});
    try {
      while (scenarios.length) {
        const scenario = scenarios.shift();
        await run(browser, ...scenario).catch(e => { failed.push(scenario[0]); console.error(`FAIL: ${scenario[0]}\n`, e); });
      }
    } finally { await browser.close(); }
  }));
  if (failed.length) throw new Error(`${failed.length} of ${total} browser regressions failed`);
  console.log(`All ${count} browser regressions passed.`);
})().catch(e => { console.error(e); process.exitCode=1; });
