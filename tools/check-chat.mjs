// A real browser cache is required. Never inject model files, patch bundles,
// select another model, or silently turn a cache miss into a download.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { product } from '../src/prism/qwen.mjs';

const [build, profile, url] = process.argv.slice(2);
if (!build || !profile || !url) throw Error('Expected a wllama build, dedicated Chromium test profile and Pages URL');
const { chromium } = await import(pathToFileURL(join(build,
  'examples/main/.build/ui/apps/chat/node_modules/playwright/index.mjs')));
const browser = await chromium.launchPersistentContext(profile, { headless:true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  const opened = performance.now();
  await page.goto(url);
  const state = () => page.locator('body').innerText();
  const ready = await page.waitForFunction(() => {
    const text = document.body.innerText;
    if (/Download & start/i.test(text)) return 'Model absent from this browser cache';
    if (text.includes('Running locally')) return 'ready';
    return document.querySelector('[aria-live] .text-destructive, [role=alert]')?.innerText || false;
  }, null, {timeout:0});
  assert.equal(await ready.jsonValue(),'ready');
  assert.ok((await state()).includes(product.id));
  assert.equal(await page.getByRole('link',{name:/Download local API/}).getAttribute('href'),product.download);
  const prompt = 'Reply with just the Python expression for the square of x.';
  const input = page.locator('[contenteditable=true]:visible, textarea:visible').first();
  await input.fill(prompt);
  const start = performance.now();
  await input.press('Enter');
  await page.waitForFunction(()=>/\bStop\b/.test(document.body.innerText));
  await page.waitForFunction(()=>!(/\bStop\b/.test(document.body.innerText)), null,{timeout:0});
  const text = await state();
  const elapsedMs = performance.now()-start;
  await page.screenshot({path:'.local/chat-answer.png'});
  assert.deepEqual(errors,[]);
  assert.match(text,/\bSend\b/);
  assert.match(text,/x\s*\*\s*\*\s*2|x\s*\*\s*x|pow\(x,\s*2\)/);
  console.log(JSON.stringify({prompt,readyMs:start-opened,elapsedMs,rendered:true}));
} finally {
  await browser.close();
}
