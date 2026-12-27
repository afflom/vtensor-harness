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
  assert.equal(steps.get('basis').payloadKappa, model.facets.desiredState.execution.rowProgram.grid);
  assert.equal(steps.get('catalog').payloadKappa, report.catalog);
  assert.deepEqual(steps.get('coordinates').requires, ['basis', 'catalog']);
  assert.deepEqual(steps.get('retire').requires, ['gate', 'up']);
  for (const leg of ['gate', 'up']) assert.deepEqual(steps.get(leg).requires, ['products', 'admit']);
});

test('fresh native inference preserves every visible score across changing selections', () => {
  const { trials, request } = report;
  assert.equal(request.cache_prompt, false);
  assert.deepEqual(request.messages, fixture.request.messages);
  assert.deepEqual(
    trials.map((t) => t.arm),
    ['control', 'selection', 'leaves', 'leaves', 'selection', 'control'],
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
    const positions = t.timings.predicted_n - 1;
    // The last prompt layer projects only the position that feeds logits.
    // Subsequent decode positions each traverse the complete layer set.
    const pairs = 1 + (positions * fixture.routed.tensors) / 3;
    assert.equal(a.projections, 2 * pairs);
    assert.equal(a.columnsReused, pairs);
    assert.equal(a.prepared + a.hits, a.projections * product.geometry.expert_used_count);
    assert.ok(a.prepared > a.retired);
    assert.equal(a.grantBytes, report.grantBytes);
    assert.ok(a.preparationWorkerNs > 0 && a.wallNs > 0 && a.encodedBytes > 0);
    assert.ok(a.peakPayloadBytes > 0 && a.peakPayloadBytes <= a.grantBytes);
  }
  assert.equal(new Set(backends.values()).size, 2);
  assert.equal(backends.get('selection'), backends.get('leaves'));
  const totals = (arm, key) =>
    trials.filter((t) => t.arm === arm).reduce((n, t) => n + t.leaves[key], 0);
  assert.ok(totals('leaves', 'hits') > totals('selection', 'hits'));
  assert.ok(totals('leaves', 'encodedBytes') < totals('selection', 'encodedBytes'));
});
