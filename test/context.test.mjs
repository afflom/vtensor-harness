import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { contextEvidence, declaredContext, outputPlan } from '../src/prism/context.mjs';
import { browserDecision } from '../src/prism/admission.mjs';
import { observePlan } from '../src/prism/browser.mjs';
import { loadOptions, parseConfig } from '../pages/startup.mjs';
import model from '../prism/harness-model.json' with { type: 'json' };

function field(key, value) {
  const name = Buffer.from(key);
  const raw = Buffer.alloc(12 + name.length + (typeof value === 'string' ? 8 + value.length : 4));
  raw.writeBigUInt64LE(BigInt(name.length));
  name.copy(raw, 8);
  const at = 12 + name.length;
  raw.writeUInt32LE(typeof value === 'string' ? 8 : 4, at-4);
  if (typeof value === 'string') {
    raw.writeBigUInt64LE(BigInt(value.length), at);
    raw.write(value, at+8);
  } else raw.writeUInt32LE(value, at);
  return { key, raw };
}

test('GGUF context is architecture-specific and mandatory', () => {
  for (const [arch, n] of [['a', 3073], ['other', 1048576], ['third', 4194304]]) {
    const kvs = [field('general.architecture', arch), field(arch + '.context_length', n)];
    assert.equal(declaredContext({ kvs }), n);
    assert.throws(() => declaredContext({ kvs: [kvs[0]] }));
    assert.throws(() => declaredContext({ kvs: [...kvs, kvs[1]] }));
    assert.throws(() => declaredContext({ kvs: [kvs[0], field(arch + '.context_length', 0)] }));
  }
});

test('model admission excludes size overrides and runtime substitutions', () => {
  const catalog = JSON.parse(readFileSync('config.json'));
  assert.equal(catalog.load, undefined);
  assert.throws(() => parseConfig({ ...catalog, load: { nContext: 2048 } }, 'https://example.org/'));
  const opts = loadOptions({}, null, 0, 7);
  assert.deepEqual(opts, { n_ctx: 0, n_threads: 7, n_parallel: 1, ctx_shift: false, rpc_workers: 0, n_gpu_layers: 0 });
  assert.throws(() => loadOptions({ nThreads: 8 }, null, 0, 7));
  assert.throws(() => loadOptions({ nContext: 4096 }, null, 0, 7));
  for (const changed of [{ n_ctx: 2048 }, { ctx_shift: true }, { n_parallel: 4 }]) {
    assert.equal(contextEvidence({ ...opts, ...changed }).contextPlan, false);
  }
  assert.equal(observePlan({ jspi: false, relaxedSimd: true }).strictRuntime, false);
  assert.equal(observePlan({ jspi: true, relaxedSimd: false }).strictRuntime, false);
});

test('activation and generation refuse a runtime that silently reduced the model window', () => {
  const declared = 1048576;
  const info = { n_ctx: declared, n_ctx_train: declared, n_batch: 128, n_ubatch: 64 };
  const options = loadOptions({}, null, 0, 4);
  for (const action of ['activate','generate']) {
    const evidence = Object.fromEntries(model.facets.api.browser.contracts.flatMap(c =>
      [...(c.all ?? []), ...(c.on?.[action] ?? [])].map(k => [k,true])));
    const decide = observed => browserDecision(action, { ...evidence, ...contextEvidence(options, observed, declared) });
    assert.ok(decide(info).allowed);
    for (const changed of [{ n_ctx: 2048 }, { n_ctx_train: 4096 }, { n_ubatch: 0 }]) {
      const decision = decide({ ...info, ...changed });
      assert.equal(decision.allowed, false);
      assert.deepEqual(decision.failures, [{ facet: 'concerns', missing: ['contextIdentity'] }]);
    }
  }
});

test('generation preserves open and explicit requests and rejects conflicting limits', () => {
  for (const request of [{}, { max_tokens: -1 }]) {
    assert.deepEqual(outputPlan(request, 1048576), { units:1048576, limit:1048576, maxTokens:-1 });
  }
  assert.equal(outputPlan({ n_predict: 75000 }, 1048576).maxTokens, 75000);
  assert.throws(() => outputPlan({ max_tokens: 10, max_completion_tokens: 12 }, 1000));
  assert.throws(() => outputPlan({ max_tokens: -2 }, 1000));
});

test('published worker has no compatibility runtime, RPC retry or stale catalog path', () => {
  const dir = '_app/immutable/chunks/';
  const src = readdirSync(dir).filter(n => n.endsWith('.js')).map(n => readFileSync(dir + n, 'utf8')).join('');
  assert.ok(src.includes('Missing or invalid Prism CPU plan'));
  assert.ok(src.includes('vtensor.context.slot'));
  for (const token of ['wllama-compat@', 'vtensor-config:', 'wllama_load_params', 'Use cached ']) {
    assert.equal(src.includes(token), false, token);
  }
});
