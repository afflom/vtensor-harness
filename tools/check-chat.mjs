// A real browser cache is required. Never inject model files, patch bundles,
// select another model, or silently turn a cache miss into a download.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { product } from '../src/prism/qwen.mjs';

const [build, profile, url] = process.argv.slice(2);
if (!build || !profile || !url) throw Error('Expected a wllama build, dedicated Chromium test profile and Pages URL');
const { chromium } = await import(pathToFileURL(resolve(build,
  'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
const browser = await chromium.launchPersistentContext(profile, { headless:true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('crash',()=>errors.push('Renderer crashed'));
  page.on('pageerror',e=>errors.push(e.message));
  const opened = performance.now();
  await page.goto(url);
  const state = () => page.locator('body').innerText();
  const link=page.getByRole('link',{name:/Download local API/});
  assert.equal(await link.getAttribute('href'),product.download);
  const load=page.getByRole('button',{name:'Load '+product.id,exact:true});
  if(await load.isVisible())await load.click();
  const ready = await page.waitForFunction(() => {
    const text = document.body.innerText;
    if (/Download & start/i.test(text)) return 'Model absent from this browser cache';
    if (text.includes('Running locally')) return 'ready';
    return document.querySelector('[aria-live] .text-destructive, [role=alert]')?.innerText || false;
  }, null, {timeout:0});
  assert.equal(await ready.jsonValue(),'ready');
  assert.ok((await state()).includes(product.id));
  const readyMs=performance.now()-opened;
  const input=page.getByRole('textbox',{name:'Type a message...'});
  const send=page.getByRole('button',{name:'Send',exact:true});
  const stop=page.getByRole('button',{name:'Stop',exact:true});
  const assistant=page.locator('[aria-label="Assistant message with actions"]');
  const user=page.locator('[aria-label="User message with actions"]');
  assert.equal(await assistant.count(),0,'Expected a new conversation');
  const turns=[];
  const count=async row=>{
    const label=await row.getByRole('button',{name:/^[\d,]+ tokens?$/}).innerText();
    return Number(label.split(' ')[0].replaceAll(',',''));
  };
  async function ask(prompt,expected){
    await input.fill(prompt);
    const start=performance.now();
    await send.click();
    await stop.waitFor({state:'visible',timeout:0});
    const row=assistant.nth(turns.length);
    // Reasoning, the client-side status, and the statistics are not an answer.
    const answer=row.locator('.assistant-response-text:visible').filter({hasText:/\S/});
    const firstVisibleMs=await Promise.race([
      answer.first().waitFor({state:'visible',timeout:0}).then(()=>performance.now()-start),
      send.waitFor({state:'visible',timeout:0}).then(()=>null)
    ]);
    await send.waitFor({state:'visible',timeout:0});
    const elapsedMs=performance.now()-start;
    assert.deepEqual(errors,[]);
    assert.equal(await assistant.count(),turns.length+1);
    assert.match((await answer.allInnerTexts()).join('\n'),expected);
    const prefill=await count(user.last()),generated=await count(assistant.last());
    await page.getByRole('button',{name:'Context usage'}).click();
    const panel=page.getByRole('dialog',{name:'Context',exact:true});
    const reading=await panel.innerText();
    await page.keyboard.press('Escape');
    // The total can be abbreviated or unavailable. Only accept an exact
    // numerator. An abbreviated count cannot establish a reused prefix.
    const match=reading.match(/(?:^|\s)(\d[\d,]*)\s*\//);
    assert.ok(match,'Expected exact context usage in '+reading);
    const contextUsed=Number(match[1].replaceAll(',',''));
    const reused=contextUsed-prefill-generated;
    assert.ok(prefill>0 && generated>0 && Number.isSafeInteger(reused) && reused>=0);
    turns.push({prompt,firstVisibleMs,elapsedMs,prefill,generated,contextUsed,reused});
    console.error(JSON.stringify(turns.at(-1)));
  }
  await ask('Reply with just the Python expression for the square of x.',/x\s*\*\s*\*\s*2|x\s*\*\s*x|pow\(x,\s*2\)/);
  assert.equal(turns[0].reused,0);
  await ask('Now the cube of x. Same format.',/x\s*\*\s*\*\s*3|x\s*\*\s*x\s*\*\s*x|pow\(x,\s*3\)/);
  assert.ok(turns[1].reused>0 && turns[1].contextUsed>turns[0].contextUsed);
  await page.screenshot({path:'.local/chat-answer.png'});
  console.log(JSON.stringify({release:product.version,readyMs,turns}));
} finally {
  await browser.close();
}
