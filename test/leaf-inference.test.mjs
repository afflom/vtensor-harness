import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import report from '../prism/leaf-inference.json' with { type: 'json' };
import flow from '../prism/leaf-flow.json' with { type: 'json' };
import model from '../prism/harness-model.json' with { type: 'json' };
import product from '../prism/qwen.json' with { type: 'json' };
import fixture from '../prism/representation-comparison.json' with { type: 'json' };
import sample from '../prism/route-sample.json' with { type: 'json' };

test('recorded route overlap distinguishes whole selections from individual leaves', () => {
  const { tensors, width } = fixture.routed;
  const groups = sample.groups.slice(-(fixture.candidate.mean.outputTokens - 1) * tensors);
  let consecutive = 0,
    carried = 0,
    previouslySeen = 0;
  const seen = new Set();
  for (const [i, row] of groups.entries()) {
    assert.equal(row.length, width);
    if (i >= tensors) {
      const previous = groups[i - tensors];
      if (row.every((id, j) => id === previous[j])) consecutive++;
      carried += row.filter((id) => previous.includes(id)).length;
    }
    previouslySeen += row.filter((id) => seen.has(id)).length;
    for (const id of row) seen.add(id);
  }
  assert.deepEqual([groups.length, consecutive, carried, previouslySeen], [2400, 12, 6822, 13203]);
});

test('native changing-route trial binds program, admission, ordered consumers and observations', () => {
  assert.equal(report.modelKappa, model.modelKappa);
  assert.equal(report.weights, product.root);
  const files = {
    program: 'prism/products/disclosed.rs',
    symbols: 'prism/products/symbols.rs',
    kernel: 'tools/leaf-x86.rs',
    adapter: 'tools/leaf-provider.rs',
    driver: 'tools/measure-leaves.mjs',
    stage: 'tools/stage-leaves.mjs',
    catalog: 'prism/experts.json',
  };
  for (const [key, file] of Object.entries(files))
    assert.equal(report[key], kappa(readFileSync(file)), file);
  assert.equal(flow.verification.verified, true);
  assert.deepEqual(flow.verification.contradictions, []);
  const steps = new Map(flow.checkpoint.steps.map((s) => [s.id, s]));
  assert.equal(
    steps.get('observations').payloadKappa,
    kappa(readFileSync('prism/leaf-inference.json')),
  );
  assert.equal(steps.get('coordinates').payloadKappa, report.program);
  assert.equal(steps.get('admit').payloadKappa, report.adapter);
  assert.equal(steps.get('symbols').payloadKappa, report.symbols);
  assert.equal(steps.get('kernel').payloadKappa, report.kernel);
  assert.equal(steps.get('basis').payloadKappa, model.facets.desiredState.execution.rowProgram.grid);
  assert.equal(steps.get('catalog').payloadKappa, report.catalog);
  assert.deepEqual(steps.get('coordinates').requires, ['basis', 'catalog']);
  assert.deepEqual(steps.get('plan').requires, ['activation', 'basis', 'route']);
  assert.deepEqual(steps.get('quote').requires, ['plan', 'coordinates', 'kernel']);
  assert.deepEqual(steps.get('admit').requires, ['coordinates', 'route', 'quote']);
  assert.deepEqual(steps.get('products').requires, ['plan', 'admit']);
  assert.equal(steps.get('trial').payloadKappa, report.driver);
  assert.deepEqual(steps.get('retire').requires, ['gate', 'up']);
  for (const leg of ['gate', 'up']) assert.deepEqual(steps.get(leg).requires, ['products', 'admit']);
});

test('fresh native inference preserves every visible score across changing selections', () => {
  const { trials, request } = report;
  assert.equal(request.cache_prompt, false);
  assert.deepEqual(request.messages, fixture.request.messages);
  assert.deepEqual(
    trials.map((t) => t.arm),
    ['control', 'leaves', 'leaves', 'control'],
  );
  const backends = new Map();
  for (const t of trials) {
    if (backends.has(t.arm)) assert.equal(t.backend, backends.get(t.arm));
    backends.set(t.arm, t.backend);
    assert.ok(t.firstMs > 0 && t.firstMs < t.totalMs && t.routedNs > 0);
    assert.equal(t.timings.cache_n, 0);
    assert.equal(t.answer, trials[0].answer);
    assert.ok(t.scoredTokens > 0 && t.scoredTokens <= t.timings.predicted_n);
    assert.equal(t.scoredTokens, trials[0].scoredTokens);
    assert.equal(t.scoreKappa, trials[0].scoreKappa);
    if (t.arm === 'control') {
      assert.equal(t.leaves, undefined);
      continue;
    }
    const a = t.leaves;
    const layers = fixture.routed.tensors / 3;
    const pairs = t.timings.predicted_n * layers;
    // All prompt layers except the logits-only final layer process
    // multiple positions. The single-output plan covers that last layer.
    assert.equal(a.promptProjections, 2 * (layers - 1));
    assert.equal(a.projections, 2 * pairs);
    assert.equal(a.plans, pairs);
    assert.equal(a.plansReused, pairs);
    assert.equal(a.prepared + a.hits + a.direct + a.indexed, a.references);
    assert.ok(a.references > a.projections * product.geometry.expert_used_count);
    assert.ok(a.prepared >= a.retired && a.prepared < a.references);
    assert.equal(a.grantBytes, report.grantBytes);
    assert.ok(a.quotes <= a.references);
    assert.equal(a.quotes === 0, a.quoteBytes === 0);
    assert.equal(a.quotes === 0, a.quoteNs === 0);
    assert.ok(a.quotes > 0 && a.prepared > 0 && a.hits > 0);
    assert.ok(a.publicationWallNs > 0 && a.wallNs >= a.publicationWallNs + a.quoteNs);
    const operands = (layers - 1) * t.timings.prompt_n + 1 + (t.timings.predicted_n - 1) * layers;
    assert.equal(a.operands, operands);
    assert.equal(a.operandsReused, operands);
    assert.ok(a.wallNs >= a.promptNs && a.promptNs > 0 && t.promptRoutedNs > 0);
    assert.ok(a.encodedBytes > 0);
    assert.ok(a.peakPayloadBytes > 0 && a.peakPayloadBytes <= a.grantBytes);
  }
  assert.equal(new Set(backends.values()).size, 2);
});
