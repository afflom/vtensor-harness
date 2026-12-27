import verifier from '../prism/verifier.json' with {type:'json'};
import { product } from '../src/prism/qwen.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import model from '../prism/harness-model.json' with { type: 'json' };
import emission from '../prism/emission.json' with { type: 'json' };
import { bindGuest, browserDecision } from '../src/prism/admission.mjs';
import { evaluateContracts } from '../src/prism/facets.mjs';
import { browserLimits, observePlan } from '../src/prism/browser.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { loadOptions, parseConfig } from '../pages/startup.mjs';

const { api: { browser }, health: { facetAdmission } } = model.facets;
const wasmBytes = readFileSync('dist/harness.wasm');

test('MCP guest accepts exactly one of all possible browser facet masks', () => {
  const guest = bindGuest(model, emission);
  const { requiredMask, selector, accepted, denied } = facetAdmission;
  for (let mask = 0; mask <= requiredMask; mask++) {
    assert.equal(guest.kappa_eval(selector, mask), mask === requiredMask ? accepted : denied);
  }
  assert.equal(guest.kappa_eval(selector, requiredMask + 1), denied);
  assert.equal(emission.runs.filter(r => r.executionResult.x === selector).length, browser.contracts.length + 1);
});

test('every operation requires every declared observation and rejects absent or ambiguous evidence', () => {
  assert.throws(() => browserDecision('unknown', {}), /Unknown/);
  assert.deepEqual(new Set(browser.contracts.map(c => c.facet)), new Set(Object.keys(model.facets)));
  for (const action of browser.operations) {
    const required = browser.contracts.flatMap(c =>
      [...(c.all ?? []), ...(c.on?.[action] ?? [])].map(k => [k,c.facet]));
    const observations = Object.fromEntries(required.map(([k]) => [k,true]));
    assert.equal(browserDecision(action, observations).allowed, true);
    for (const [key, facet] of required) {
      const incomplete = { ...observations };
      delete incomplete[key];
      for (const evidence of [incomplete, { ...incomplete, [key]: 'true' }]) {
        const result = evaluateContracts(browser, action, evidence);
        assert.deepEqual(result.failures, [{ facet, missing: [key] }], action + ' ' + key);
        assert.notEqual(result.mask, facetAdmission.requiredMask);
      }
    }
  }
});

test('a failed MCP semantic check, missing mask replay or divergent guest metadata halts binding', () => {
  for (const invalidate of [
    e => { e.validation.semanticChecks.controlsBound = false; },
    e => { e.validation.contradictions.push('invalid'); },
    e => { e.runs.pop(); },
    e => { e.wasm.portableOpcodesOnly = false; },
    e => { e.wasm.umlEventIndex.compute = e.wasm.umlEventIndex.transfer; },
  ]) {
    const changed = structuredClone(emission);
    invalidate(changed);
    assert.throws(() => bindGuest(model, changed), /facet contract/);
  }
});

test('load admission uses actual geometry, cached size, thread mode and vTensor ABI', () => {
  const size = product.size;
  const ring = { ringSlots: 4, slotBytes: 2 ** 20, ringOffset: 2 ** 21 };
  const options = loadOptions({ nThreads: 2, nBatch: 32 }, 4);
  const source = product.url;
  const residentBytes = size + ring.ringOffset + ring.ringSlots * ring.slotBytes + 2*verifier.bytes;
  const budgets = parseConfig({ budgets: { residentBytes } }, source).budgets;
  const plan = { options, ring, size, source, pages: product, cached: { size, url: source }, threads: true, wasmBytes, budgets };
  const facts = observePlan(plan);
  for (const key of ['publicSource','verifiedWeights','workerPlan','threadMode','ringFits','storageGrant','residentBound','bridge','cachedSource','cpuOnly']) {
    assert.equal(facts[key], true, key);
  }
  for (const [key, overrides] of [
    ['verifiedWeights', {pages:{...product,root:null}}], ['threadMode', {threads:false}], ['workerPlan', { options: {...options, rpc_workers: browserLimits.maxRpcWorkers + 1} }],
    ['ringFits', { ring: {...ring, ringSlots: browserLimits.occupancyBits + 1} }],
    ['storageGrant', { budgets: { storageBytes: ring.ringSlots * ring.slotBytes - 1 } }],
    ['ringFits', { ring: {...ring, ringOffset: 2 ** browserLimits.addressBits} }],
    ['cachedSource', { size: size - 1 }], ['residentBound', { budgets: {residentBytes: residentBytes - 1} }],
    ['bridge', { wasmBytes: Buffer.from(emission.wasm.wasmBase64, 'base64') }],
    ['cpuOnly', { options: {...options, n_gpu_layers: 1} }],
    ['publicSource', { sidecar: 'http://foreign.example.org/test.gguf' }],
    ['explicitRequest', { approved: undefined }],
  ]) assert.equal(observePlan({ ...plan, ...overrides })[key], false, key);
  assert.throws(() => parseConfig({ budgets: { residentBytes: -1 } }, source));
});

test('OTel refusal reports only facet names and unmet observations', async t => {
  const sdk = createTelemetry();
  t.after(() => sdk.shutdown());
  const op = sdk.begin('prism.browser.generate');
  const decision = browserDecision('generate', { private: 'private prompt' });
  op.facets(decision);
  op.end('error');
  const [span] = (await sdk.snapshot()).spans;
  assert.equal(span.attributes['prism.admitted'], false);
  assert.equal(span.attributes['prism.facet.mask'], decision.mask);
  assert.equal(span.attributes['prism.facet.missing'], decision.missingMask);
  assert.equal(span.attributes['prism.simd.lanes'], decision.lanes);
  assert.equal(span.attributes['prism.simd.kappa'], decision.substrateKappa);
  assert.equal(span.events.length, decision.failures.length);
  assert.doesNotMatch(JSON.stringify(span), /private prompt/);
});
