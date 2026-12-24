/* Every archive category opens an appropriate writing mode and retains the draft. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const puppeteer = require('puppeteer');
const url = process.env.CHHANDA_TEST_URL || 'http://localhost:8263/kavita-lekhan/';
const base = new URL('../',url).href;
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));

const WORKERS = Number(process.env.WORKERS || Math.min(5, os.cpus().length));
const temporary = fs.mkdtempSync(path.join(os.tmpdir(),'chhanda-coverage-'));
const counting = ['anushtup','giti','aupachchhandasika','padakulak','arya','vir','sar','sarasi'];

// One part of the work in a browser of its own, so that the parts can run side by side.
async function part(work) {
  const browser = await puppeteer.launch({headless:'new',args:['--no-sandbox']});
  try {
    const page = await browser.newPage(), errors = [];
    page.on('pageerror',error => errors.push(error.message));
    async function ready() { await page.waitForSelector('#chhanda-tool[data-ready=true]'); }
    async function write(text) {
      await page.focus('#poem');
      await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
      await page.keyboard.sendCharacter(text); await pause(150);
    }
    await page.setViewport({width:1280,height:1000});
    await page.goto(url,{waitUntil:'networkidle2'}); await ready();
    const entries = await page.evaluate(async () => (await (await fetch('writer-data.json')).json()).metres);
    assert.equal(entries.length,require('../../assets/chhanda/catalogue.json').metres.length + 1);   // and free verse
    const current = () => page.$eval('#chhanda-tool',n=>n.dataset.metre);
    const choose = async id => { await page.click('#metre'); await page.waitForSelector(`#metres [data-metre=${id}]`); await page.$eval(`#metres [data-metre=${id}]`,n=>n.click()); };
    const marks = selector => page.$$eval(selector,nodes=>nodes.length);
    await page.click('#metre'); assert.equal(await marks('#metres [role=option]'),entries.length); await page.keyboard.press('Escape');
    await work({page,entries,ready,write,current,choose,marks});
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}
const slices = entries => Array.from({length:WORKERS},(_,i)=>entries.filter((_,k)=>k%WORKERS===i));
let opened = 0, analysed = 0;
const total = require('../../assets/chhanda/catalogue.json').metres.length + 1;

const browse = i => part(async ({page,entries,ready,write,current}) => {
    const draft = 'मेरो आफ्नै मस्यौदा';
    await write(draft);
    for (const entry of slices(entries)[i]) {
      await page.goto(base+'chhandas/'+entry.id+'/',{waitUntil:'networkidle2'});
      assert.equal(await page.$eval('.metre-guide',n=>n.open),false);
      await page.click('.metre-guide > summary');
      assert.equal(new URL(await page.$eval('.prosody-write',n=>n.href)).searchParams.get('metre'),entry.id);
      await Promise.all([page.waitForNavigation({waitUntil:'networkidle2'}),page.click('.prosody-write')]); await ready();
      assert.equal(await current(),entry.id);
      assert.equal(await page.$eval('#poem',n=>n.value),draft);
      assert.equal(new URL(page.url()).searchParams.has('metre'),false);
      assert.equal(await page.$eval('#guide',n=>n.hidden),true);
      opened++;
    }
});

const examples = i => part(async ({page,entries,write,choose,marks}) => {
    for (const entry of slices(entries)[i]) {
      await choose(entry.id);
      const example = entry.draftExample || entry.example;
      await write(example);
      const expected = ['jhyaure','sawai','muktachhanda'].includes(entry.id) ? 'guided' : counting.includes(entry.id) ? 'counted' : 'match';
      const lines = example.split(/[\n।॥/|]+/).filter(line=>line.trim()).length;
      if (entry.id !== 'muktachhanda') {
        assert.equal(await page.$eval('#beat',n=>n.dataset.status),expected,entry.id);
        assert.doesNotMatch(await page.$eval('#say',n=>n.textContent),/NaN|undefined/);
        assert.ok((await page.$eval('#say',n=>n.textContent)).length>5,entry.id);
      }
      await pause(60);
      assert.equal(await marks('.ch-end:not(.off)'),expected==='guided'?0:lines,entry.id);
      assert.equal(await marks('.ch-end.off, .ch-problem-underline'),0,entry.id);
      assert.equal(await page.$eval('#pulse',n=>n.hidden),entry.id==='muktachhanda');
      if (entry.id !== 'muktachhanda' && await page.$eval('#look',n=>n.hidden)) await page.click('#look-open');
      if (entry.kind === 'bahr' || ['jhyaure','sawai','vir','sarasi','anushtup'].includes(entry.id)) {
        assert.equal(await page.$eval('#final',n=>n.hidden),true,entry.id);
      }
      analysed++;
    }
});

const others = () => part(async ({page,entries,ready,write,current,choose,marks}) => {
    await choose('giti');
    const giti=entries.find(m=>m.id==='giti').example;
    await write(giti+'\n\n'+giti.split('\n')[0]);
    await pause(60); assert.equal(await marks('.ch-end:not(.off)'),3);
    assert.equal(await page.$eval('#beat',n=>n.dataset.status),'counted');
    await page.reload({waitUntil:'networkidle2'}); await ready();
    assert.equal(await current(),'giti');
    assert.equal(await page.$eval('#poem',n=>n.value),giti+'\n\n'+giti.split('\n')[0]);
    await choose('pramanika');
    await write('नाटिप्नु हेर कोपिला!');
    await page.waitForSelector('.ch-problem-underline');
    await choose('muktachhanda'); await pause(100);
    assert.equal(await page.$$('.ch-problem-underline').then(nodes=>nodes.length),0);
    console.log('PASS: alternating counts restart after a stanza break, reload retains the selected mode, and free verse clears false errors');
    await page.setViewport({width:375,height:900});
    for (const id of ['mutaqarib_musamman_mahzuf','giti']) {
      await choose(id);
      await write(entries.find(m=>m.id===id).example);
      if (await page.$eval('#look',n=>n.hidden)) await page.click('#look-open');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.screenshot({path:path.join(temporary,id+'-mobile.png'),fullPage:true});
    }
    await page.evaluate(()=>document.documentElement.setAttribute('data-theme','dark')); await pause(350);
    await page.screenshot({path:path.join(temporary,'expanded-dark.png'),fullPage:true});
    console.log('PASS: narrow-screen and dark-theme editing');
});

(async () => {
  const numbers = [...Array(WORKERS).keys()];
  await Promise.all([Promise.all(numbers.map(browse)), others()]);
  assert.equal(opened,total);
  console.log('PASS: all browse pages open their own writing mode without losing the draft');
  await Promise.all(numbers.map(examples));
  assert.equal(analysed,total);
  console.log('PASS: all examples get form-appropriate feedback without treating count assistance as full validation');
  console.log('no browser errors. Screenshots: '+temporary);
})().catch(error=>{console.error(error);process.exitCode=1;});
