import { createHash } from 'node:crypto';
import { modelKappa } from '../src/prism/admission.mjs';
import { nativeHost, encodeHost } from '../src/prism/provider.mjs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { product } from '../src/prism/qwen.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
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
  const bytes = readFileSync(join(assets, wasm[0]));
  const report = JSON.parse(readFileSync('prism/verification.json'));
  const activations = JSON.parse(readFileSync('prism/activations.json'));
  assert.equal(report.modelKappa,modelKappa);
  assert.equal(activations.modelKappa,modelKappa);
  assert.equal(report.weights,product.root);
  const {native,browser}=report.providers;
  assert.deepEqual(native,nativeHost(native.available));
  assert.equal(browser.target,'browser');
  assert.equal(browser.workers,browser.options.n_threads);
  assert.equal(browser.providerKappa,kappa(encodeHost(
    [modelKappa,product.root,browser.surface],browser.available,browser.workers)));
  assert.notEqual(browser.providerKappa,native.providerKappa);
  assert.equal(report.wasmSha256,createHash('sha256').update(bytes).digest('hex'));
  assert.ok(report.browser.length && report.browser.every(([,scores]) => scores.length === report.vector.logprobs));
  assert.deepEqual(report.browser,report.native);
  assert.deepEqual(report.repeated,report.native);
  assert.ok(report.verifiedBytes < product.size && report.cold.sourceBytes > 0);
  assert.equal(report.warm.sourceBytes,0);
  assert.equal(report.warm.acceptedBytes,0);
  assert.ok(report.cold.gatheredBytes > 0);
  assert.equal(report.warm.gatheredBytes,0);
  assert.equal(report.warm.gathers,0);
  for (const op of ['SILU','SIGMOID','SOFTPLUS','SWIGLU']) {
    const {samples,differences} = activations.comparisons[op];
    assert.ok(samples > 0);
    assert.equal(differences,0);
  }
  const module = new WebAssembly.Module(bytes);
  const [glue] = WebAssembly.Module.customSections(module, 'wllama_js');
  const { paging } = JSON.parse(readFileSync('prism/harness-model.json')).facets.desiredState.execution;
  assert.ok(bytes.includes(paging.buffer));
  assert.match(new TextDecoder().decode(glue), /readTensorViews/);
  const worker = readFileSync('service-worker.js', 'utf8');
  assert.match(worker, /vtensor-chat-/);
  assert.match(worker, /Cross-Origin-Opener-Policy.[,].same-origin/);
  assert.match(worker, /Cross-Origin-Embedder-Policy.[,].require-corp/);
  for (const [, url] of worker.matchAll(/path:[`"']([^`"']+)/g)) {
    // The upstream cache manifest explicitly excludes the legacy sw.js.
    if (url !== 'sw.js') assert.ok(existsSync(url), url);
  }
});

test('the two hosts agree on reuse, resampling and incremental decoding', () => {
  const report = JSON.parse(readFileSync('prism/verification.json'));
  const { cold, repeat, resample, extend, extendedRepeat } = report.scenarios;
  const length = report.vector.prompt.length;
  assert.deepEqual(cold.scores,report.native);
  assert.deepEqual(repeat.scores,cold.scores);
  assert.notEqual(resample.scores[0][0],cold.scores[0][0]);
  assert.deepEqual(extendedRepeat.scores,extend.scores);
  assert.deepEqual(report.reference,[...cold.scores,...extend.scores]);
  assert.equal(cold.prefill,length);
  assert.equal(cold.cached,0);
  assert.equal(extend.prefill,extend.scores.length);
  assert.equal(extend.cached,length);
  for (const probe of [repeat,resample,extendedRepeat]) {
    assert.equal(probe.cached,probe === extendedRepeat ? length + extend.prefill : length);
    assert.equal(probe.prefill,0);
    assert.equal(probe.gatheredBytes,0);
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

test('NextN and direct execution agree for the same release and full trial', () => {
  const direct = JSON.parse(readFileSync('prism/verification.json'));
  const draft = JSON.parse(readFileSync('prism/nextn.json'));
  for (const key of ['modelKappa','weights','wasmSha256','executableSha256'])
    assert.equal(draft[key],direct[key]);
  assert.deepEqual(draft.vector,direct.control.vector);
  assert.deepEqual(draft.scores,direct.control.scores);
  assert.equal(draft.scores.length,draft.vector.max_tokens);
  assert.equal(draft.usage.generated,draft.scores.length);
  assert.deepEqual(draft.providers.native,nativeHost(draft.providers.native.available,true));
  assert.deepEqual(draft.providers.browser.prediction,draft.providers.native.prediction);
  for (const host of ['native','browser']) {
    assert.equal(direct.providers[host].prediction.enabled,false);
    assert.notEqual(direct.providers[host].providerKappa,draft.providers[host].providerKappa);
    assert.equal(draft[host].predicted_n,draft.vector.max_tokens);
    assert.ok(draft[host].draft_n>0);
    assert.ok(draft[host].draft_n_accepted>=0 && draft[host].draft_n_accepted<=draft[host].draft_n);
  }
  assert.equal(draft.usage.draft.proposed,draft.browser.draft_n);
  assert.equal(draft.usage.draft.accepted,draft.browser.draft_n_accepted);
  assert.equal(draft.usage.draft.rejected,draft.browser.draft_n-draft.browser.draft_n_accepted);
});
