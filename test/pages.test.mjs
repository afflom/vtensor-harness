import {publishedWorker} from '../tools/worker-identity.mjs';
import { checkLocality } from '../tools/check-locality.mjs';
import { createHash } from 'node:crypto';
import equations from '../prism/extent-team/lifecycle.json' with {type:'json'};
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
  const manifest = JSON.parse(readFileSync('manifest.webmanifest'));
  assert.equal(product.title, 'Prism');
  assert.equal(manifest.name, product.title);
  assert.equal(manifest.short_name, product.title);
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
  const published=JSON.parse(readFileSync('prism/worker.json'));
  assert.equal(published.modelKappa,modelKappa);
  assert.equal(JSON.parse(readFileSync('prism/segments/lifecycle.json')).worker.moduleSha256,report.workerSha256);
  assert.equal(published.moduleSha256,equations.worker.moduleSha256);
  assert.equal(published.workerSha256,publishedWorker());
  assert.equal(activations.modelKappa,modelKappa);
  assert.equal(report.weights,product.root);
  const {native,browser}=report.providers;
  assert.deepEqual(native,nativeHost(native.available));
  assert.equal(browser.target,'browser');
  assert.equal(browser.workers,browser.options.n_threads);
  assert.equal(browser.providerKappa,kappa(encodeHost(
    [modelKappa,product.root,browser.surface],browser.available,browser.workers)));
  assert.notEqual(browser.providerKappa,native.providerKappa);
  // Check the live arithmetic image independently from the archived comparison.
  const active=equations.activation;
  assert.equal(equations.wasmSha256,createHash('sha256').update(bytes).digest('hex'));
  assert.equal(equations.weights,product.root);
  assert.deepEqual(equations.worker,published);
  assert.equal(active.providerKappa,kappa(encodeHost(
    [modelKappa,product.root,active.surface],active.available,active.workers)));
  assert.deepEqual(equations.runs.cold.scores,report.native);
  assert.deepEqual(equations.runs.trial.scores,report.control.scores);
  assert.deepEqual(equations.runs.prefill.scores,report.coding.native);
  assert.ok(report.browser.length && report.browser.every(([,scores]) => scores.length === report.vector.logprobs));
  assert.deepEqual(report.browser,report.native);
  assert.deepEqual(report.repeated,report.native);
  assert.ok(report.verifiedBytes < product.size && report.cold.sourceBytes > 0);
  checkLocality(report);
  assert.ok(report.cold.forwardedBytes>0 && report.cold.forwardedBytes <= report.cold.acceptedBytes);
  assert.equal(report.warm.forwardedBytes,0);
  assert.equal(report.warm.sourceBytes,0);
  assert.equal(report.warm.acceptedBytes,0);
  assert.ok(report.cold.gatheredBytes > 0);
  assert.equal(report.warm.gatheredBytes,0);
  assert.equal(report.warm.gathers,0);
  for (const op of ['SILU','SIGMOID','SOFTPLUS','SWIGLU','GATE','BROADCAST','CONV',
    'ADD','REPEAT','CONCAT','SCALE','POST','MIX','ATTENTION']) {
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

test('the browser agrees with native prefill for a tokenized coding task',()=>{
  const {coding,vector} = JSON.parse(readFileSync('prism/verification.json'));
  assert.equal(coding.usage.prefill,coding.prompt.length);
  const {distinctTokens, heads, orders, lookups, distinctRows, repeatedRows} = coding.embeddings;
  assert.equal(distinctTokens,new Set(coding.prompt).size);
  assert.ok(coding.prompt.length>distinctTokens);
  assert.equal(lookups,coding.prompt.length*heads*(orders-1));
  assert.equal(coding.costs.row,lookups);
  assert.equal(repeatedRows,lookups-distinctRows);
  assert.ok(repeatedRows>0 && coding.costs.workerHits>=repeatedRows);
  assert.equal(coding.native.length,vector.max_tokens);
  assert.equal(coding.native[0][1].length,vector.logprobs);
  assert.deepEqual(coding.native,coding.browser);
  assert.equal(coding.costs.unconfirmed,0);
  assert.ok(coding.costs.sourceBytes>0 && coding.costs.workerHits>0);
});

test('the active graph uses executable leaves without a second weight copy', () => {
  const {coding,cold,warm}=JSON.parse(readFileSync('prism/verification.json'));
  for (const c of [coding.costs,cold,warm]) {
    assert.equal(c.descriptorBytes,(2*c.expert+c.row)*Uint32Array.BYTES_PER_ELEMENT);
    assert.ok(c.installedBytes<=c.sourceBytes);
    assert.equal(c.poolLiveBytes,c.kvResidentBytes+c.residentBytes);
    assert.ok(c.poolLiveBytes<=c.poolReservedBytes && c.poolReservedBytes<=c.poolCapacityBytes);
    assert.equal(c.poolPressure,0);
    assert.equal(c.wasmCommittedBytes,c.runtimeBytes+c.poolReservedBytes);
    assert.ok(c.runtimePeakBytes>=c.runtimeBytes && c.runtimeBytes>0);
    assert.ok(c.graphOutputBytes>0 && c.graphOutputBytes<=c.graphFixedBytes);
    assert.ok(c.arenaBytes>0 && c.verificationBytes>0);
    assert.ok(c.transportPeakBytes<=c.transportReservedBytes);
    for (const unit of ['Bytes','Count']) {
      let read=0,visits=0;
      for (const epoch of ['first','within','cross']) {
        const value=action=>c[epoch+action+unit];
        assert.equal(value('Visit'),value('Read')+value('Resident'));
        assert.equal(value('Install'),value('Read'));
        assert.equal(value('Verify'),epoch==='first'?value('Read'):0);
        read+=value('Read');
        visits+=value('Visit');
      }
      assert.equal(read,unit==='Bytes'?c.localBytes:c.leafReads);
      if (unit==='Count') assert.equal(visits,c.expert);
    }
    assert.equal(c.poolCapacityBytes+c.graphBytes+c.graphScratchBytes+c.graphSamplerBytes+c.graphExtraBytes,c.graphCapacityBytes);
  }
  assert.equal(warm.installedBytes,0);
  assert.ok(coding.costs.installedBytes>0 && coding.costs.installedBytes<coding.costs.gatheredBytes);
  const prior=JSON.parse(readFileSync('prism/release-0.7.18.json')).coding;
  assert.deepEqual(coding.prompt,prior.prompt);
  assert.deepEqual(coding.browser,prior.browser);
  assert.equal(coding.costs.gatheredBytes,prior.costs.gatheredBytes);
});

test('the historical v0.7.18 route comparison held the resident budget constant', () => {
  const {pilot, release} = JSON.parse(readFileSync('prism/locality-comparison.json'));
  const report = JSON.parse(readFileSync('prism/verification.json'));
  assert.equal(release.weights, report.weights);
  assert.deepEqual(release.prompt, report.coding.prompt);
  assert.deepEqual(release.browser, report.coding.browser);
  assert.equal(release.workers, report.providers.browser.workers);
  for (const key of ['weights','wasmSha256','workers','prompt','browser']) {
    assert.deepEqual(pilot[key], release[key]);
  }
  for (const key of ['sourceBytes','sourceRuns','acceptedBytes','localBytes','localRuns','workerHits']) {
    assert.equal(pilot.costs[key], release.costs[key]);
  }
  const historical=JSON.parse(readFileSync('prism/release-0.7.18.json'));
  assert.deepEqual(historical.coding.browser,release.browser);
  const current = historical.coding.costs;
  for (const key of ['sourceRuns','acceptedBytes','localRuns','gatheredBytes','localUniqueBytes','residentBytes','expert','row']) {
    assert.equal(current[key],release.costs[key]);
  }
  const saved = release.costs.localBytes - current.localBytes;
  assert.ok(saved > 0);
  assert.equal(release.costs.sourceBytes - current.sourceBytes,saved);
  assert.ok(current.workerHits > release.costs.workerHits);
  assert.equal(current.leafReads + current.workerHits, current.expert + current.row - report.coding.embeddings.distinctRows);
  assert.equal(current.workerHits - release.costs.workerHits,release.costs.localAddressHits - current.localAddressHits);
});

test('the two browser profiles execute identical graph work and the release omits instrumentation', () => {
  const {weights, tokens, before, after} = JSON.parse(readFileSync('prism/visit-comparison.json'));
  const report = JSON.parse(readFileSync('prism/verification.json'));
  assert.equal(weights, report.weights);
  assert.deepEqual(tokens, report.coding.prompt);
  assert.notEqual(before.diagnosticSha256, after.diagnosticSha256);
  const counts = trace => Object.fromEntries(Object.entries(trace.operations).map(([name, op]) => [name, op.count]));
  assert.deepEqual(counts(before), counts(after));
  for (const t of [before, after]) {
    assert.notEqual(t.diagnosticSha256, report.wasmSha256);
    assert.deepEqual(t.scores, report.coding.native);
    assert.equal(t.workers, report.providers.browser.workers);
    assert.ok(t.operations.MUL_MAT.micros > 0);
    assert.ok(t.operations.MUL_MAT_ID.micros >= t.costs.localMicros);
    assert.equal(t.costs.unconfirmed, 0);
    assert.equal(t.costs.gatheredBytes, report.coding.costs.gatheredBytes);
    assert.equal(t.costs.sourceBytes, before.costs.sourceBytes);
    assert.equal(t.costs.acceptedBytes, before.costs.acceptedBytes);
  }
  const assets = '_app/immutable/assets';
  const wasm = readdirSync(assets).find(file => file.endsWith('.wasm'));
  assert.equal(readFileSync(join(assets, wasm)).includes('QPERF'), false);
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
  for(const file of ['capabilities','fulfillment','computation']){
    const evidence=JSON.parse(readFileSync('prism/'+file+'.json'));
    assert.ok(sources.some(js=>js.includes(evidence.wasm.wasmBase64)&&js.includes(evidence.prismModel.modelKappa)),file);
  }
  assert.ok(sources.some(js=>js.includes('prism.answer.state')&&js.includes('prism.admission.kappa')));
  assert.ok(sources.some(js => js.includes('PrismFrame.receive') && js.includes('Weight frame address mismatch')));
  const { facets } = JSON.parse(readFileSync('prism/harness-model.json'));
  assert.ok(sources.some(js => js.includes('prism.browser.') && js.includes('prism.facet.mask') &&
    js.includes(facets.api.browser.uri) && js.includes('prism.refused')));
  const bridge = readFileSync('dist/harness.wasm').toString('base64');
  assert.ok(sources.some(js => js.includes('data:application/wasm;base64,' + bridge)));
  assert.ok(sources.some(js => js.includes('Download & start') && js.includes('Download local API')));
});

test('one target preserves the selected score outside a narrower ranking', () => {
  const {control,providers,scenarios} = JSON.parse(readFileSync('prism/verification.json'));
  assert.deepEqual(providers.native.prediction,providers.browser.prediction);
  assert.equal(providers.native.prediction.role,'deferred');
  assert.equal(control.scores.length,control.vector.max_tokens);
  assert.equal(control.usage.generated,control.vector.max_tokens);
  assert.deepEqual(control.scores[0],scenarios.cold.scores[0]);
  assert.deepEqual(control.scores[1],scenarios.extend.scores[0]);
  for (const host of ['native','browser']) {
    assert.equal(control[host].predicted_n,control.vector.max_tokens);
    assert.ok(!Object.hasOwn(control[host],'draft_n'));
  }
  const [chosen,ranked] = scenarios.resample.scores[0];
  assert.notEqual(chosen,ranked[0][0]);
  assert.deepEqual(scenarios.narrow.scores,[[chosen,ranked.slice(0,1)]]);
  assert.equal(scenarios.narrow.prefill,0);
  assert.equal(scenarios.narrow.gatheredBytes,0);
});
