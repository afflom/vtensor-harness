import { product } from '../src/prism/qwen.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

test('Pages publishes relative Llama Chat assets and the strict JSPI CPU runtime', () => {
  assert.ok(existsSync('.nojekyll'));
  const index = readFileSync('index.html', 'utf8');
  assert.equal(JSON.parse(readFileSync('manifest.webmanifest')).name, product.title);
  const matches = [...index.matchAll(/(?:href=|import\()["']([^"']+)/g)];
  assert.ok(matches.some(([, url]) => url.includes('/entry/start.')));
  for (const [, url] of matches) {
    assert.ok(!url.startsWith('/') && existsSync(url), url);
  }
  const assets = '_app/immutable/assets';
  const wasm = readdirSync(assets).filter(file => file.endsWith('.wasm'));
  assert.equal(wasm.length, 1);
  for (const file of wasm) assert.ok(statSync(join(assets, file)).size > 1_000_000);
  const worker = readFileSync('service-worker.js', 'utf8');
  assert.match(worker, /vtensor-chat-/);
  assert.match(worker, /Cross-Origin-Opener-Policy.[,].same-origin/);
  assert.match(worker, /Cross-Origin-Embedder-Policy.[,].require-corp/);
  for (const [, url] of worker.matchAll(/path:[`"']([^`"']+)/g)) {
    // The upstream cache manifest explicitly excludes the legacy sw.js.
    if (url !== 'sw.js') assert.ok(existsSync(url), url);
  }
});

test('Pages binds the verified Qwen release with no custom model paths', () => {
  const config = JSON.parse(readFileSync('config.json'));
  assert.ok(!config.models && !config.defaultModel);
  const chunks = '_app/immutable/chunks';
  const sources = readdirSync(chunks).filter(f => f.endsWith('.js')).map(f => readFileSync(join(chunks, f), 'utf8'));
  assert.ok(sources.some(js => js.includes(product.url) && js.includes(product.root)));
  assert.ok(!sources.some(js => js.includes('custom_models') || js.includes('importLocal(')));
  assert.ok(sources.some(js => js.includes('vtensor.operation.duration')));
  assert.ok(sources.some(js => js.includes('vTensor weight reader required')));
  assert.ok(sources.some(js => js.includes('vtensor_slot_address')));
  const { uorcBase64 } = JSON.parse(readFileSync('prism/substrate.json'));
  assert.ok(sources.some(js => js.includes(uorcBase64) && js.includes('verify_kappa_simd')));
  assert.ok(sources.some(js => js.includes('prism.simd.lanes')));
  const { wasm } = JSON.parse(readFileSync('prism/emission.json'));
  const { checkpoint } = JSON.parse(readFileSync('prism/flow.json'));
  assert.ok(sources.some(js => js.includes(wasm.wasmBase64) && js.includes(checkpoint.checkpointKappa)));
  assert.ok(sources.some(js => js.includes('PrismFrame.receive') && js.includes('Weight frame address mismatch')));
  const { facets } = JSON.parse(readFileSync('prism/harness-model.json'));
  assert.ok(sources.some(js => js.includes('prism.browser.') && js.includes('prism.facet.mask') &&
    js.includes(facets.api.browser.uri) && js.includes('prism.refused')));
  const bridge = readFileSync('dist/harness.wasm').toString('base64');
  assert.ok(sources.some(js => js.includes('data:application/wasm;base64,' + bridge)));
  assert.ok(sources.some(js => js.includes('Download & start') && js.includes('Download local API')));
});
