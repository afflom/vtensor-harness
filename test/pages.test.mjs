import test from 'node:test';
import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { localModel } from '../src/packer/local-model.mjs';
import { buildSyntheticGguf, packGgufToUorc } from '../src/packer/gguf-uorc-packer.mjs';
import { writeModelLayout } from '../src/packer/model-layout.mjs';

test('Pages publishes relative Llama Chat assets and the strict JSPI CPU runtime', () => {
  assert.ok(existsSync('.nojekyll'));
  const index = readFileSync('index.html', 'utf8');
  assert.equal(JSON.parse(readFileSync('manifest.webmanifest')).name, 'Llama Chat');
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

test('published catalog and prompt are separate from the browser bundle', async () => {
  const { parseConfig } = await import('../pages/startup.mjs');
  const { models, defaultModel } = parseConfig(JSON.parse(readFileSync('config.json')), 'https://example.org/app/');
  const chunks = '_app/immutable/chunks';
  const sources = readdirSync(chunks).filter(f => f.endsWith('.js')).map(f => readFileSync(join(chunks, f), 'utf8'));
  for (const model of models) {
    assert.ok(!sources.some(js => js.includes(model.url)));
    if (model.systemPrompt) assert.ok(!sources.some(js => js.includes(model.systemPrompt)));
  }
  if (defaultModel) assert.ok(!sources.some(js => js.includes(defaultModel.url)));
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
  assert.ok(sources.some(js => js.includes('Download & start') && js.includes('Other models')));
});

test('browser accepts a local GGUF without reading it all into memory', async () => {
  const file = new File([buildSyntheticGguf()], 'test model.gguf');
  const result = await localModel([file]);
  assert.equal(result.blob, file);
  assert.equal(result.name, 'test_model.gguf');
  await assert.rejects(localModel([new File(['oops'], 'bad.gguf')]), /header/);
  await assert.rejects(localModel([new File([], 'model-00001-of-00003.gguf')]), /unsplit/);
});

test('browser reconstructs CLI UORC packs and rejects missing or corrupted data', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'browser-pack-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const original = buildSyntheticGguf({
    tensors: Array.from({ length: 18 }, (_, i) => ({
      name: 'blk.' + i + '.weight', shape: [32, 1], ggmlTypeId: 8, data: new Uint8Array(34).fill(i),
    })),
  });
  const packed = packGgufToUorc(original);
  writeModelLayout(dir, original, packed);
  for (const bundle of packed.uorcBundles) {
    writeFileSync(join(dir, 'bundle-000' + bundle.bundleIndex + '.uorc'), bundle.archiveBytes);
  }
  const files = readdirSync(dir).map(name => new File([readFileSync(join(dir, name))], name)).reverse();
  const result = await localModel(files);
  assert.deepEqual(new Uint8Array(await result.blob.arrayBuffer()), original);
  await assert.rejects(localModel(files.slice(0, -1)), /Missing/);
  const broken = files.map(f => f.name.endsWith('.bin') ? new File([new Uint8Array(f.size)], f.name) : f);
  await assert.rejects(localModel(broken), /digest mismatch/);
  const tampered = files.map(f => f.name.endsWith('.uorc') ? new File([f.slice(0, -1), 'x'], f.name) : f);
  await assert.rejects(localModel(tampered), /Integrity/);
});
