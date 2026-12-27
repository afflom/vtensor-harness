import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { requests } from '../tools/leaf-contract.mjs';
import route from '../prism/consequences.json' with { type: 'json' };
import pressure from '../prism/leaf-pressure.json' with { type: 'json' };
import linux from '../prism/leaf-io.json' with { type: 'json' };
import packageFlow from '../prism/package-flow.json' with {type:'json'};
import pressureFlow from '../prism/pressure-flow.json' with { type: 'json' };
import report from '../prism/leaf-inference.json' with { type: 'json' };
import flow from '../prism/leaf-flow.json' with { type: 'json' };
import model from '../prism/harness-model.json' with { type: 'json' };
import product from '../prism/qwen.json' with { type: 'json' };
import fixture from '../prism/representation-comparison.json' with { type: 'json' };
import sample from '../prism/route-sample.json' with { type: 'json' };

test('Prism workflows bind every declared dependency and its payload', () => {
  for (const [key, result] of [['leaves', flow], ['conversation', pressureFlow], ['packaged', packageFlow]]) {
    const { checkpoint, verification } = result;
    const steps = checkpoint.steps.map(({ id, payloadKappa, requires }) => ({ id, payloadKappa, requires }));
    assert.deepEqual(steps, requests[key].steps);
    assert.equal(checkpoint.credits, requests[key].initialCredits);
    assert.equal(verification.verified, true);
    assert.deepEqual(verification.contradictions, []);
  }
});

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
  const {control,evidence} = model.facets.desiredState.execution.schedule.routed;
  assert.notEqual(control, model.modelKappa);
  assert.equal(report.modelKappa, control);
  for (const [file,digest] of Object.entries(evidence))
    assert.equal(kappa(readFileSync('prism/'+file+'.json')),digest,file);
  assert.equal(report.weights, product.root);
  const files = {
    program: 'prism/products/disclosed.rs',
    symbols: 'prism/products/symbols.rs',
    kernel: 'tools/leaf-x86.rs',
    adapter: 'tools/leaf-provider.rs',
    admission: 'prism/products/admission.rs',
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
  assert.equal(steps.get('quote').payloadKappa, report.admission);
  assert.equal(steps.get('observe').payloadKappa, report.admission);
  assert.equal(steps.get('source').payloadKappa, report.stage);
  assert.deepEqual(steps.get('pin').requires, ['coordinates', 'route']);
  assert.deepEqual(steps.get('quote').requires, ['plan', 'pin', 'kernel', 'probe']);
  assert.deepEqual(steps.get('admit').requires, ['pin', 'quote']);
  assert.deepEqual(steps.get('source').requires, ['pin', 'admit']);
  assert.deepEqual(steps.get('products').requires, ['plan', 'admit', 'source']);
  assert.equal(steps.get('trial').payloadKappa, report.driver);
  assert.deepEqual(steps.get('join').requires, ['gate', 'up']);
  assert.deepEqual(steps.get('observe').requires, ['join', 'quote']);
  assert.deepEqual(steps.get('publish').requires, ['join', 'observe']);
  assert.deepEqual(steps.get('retire').requires, ['publish']);
  for (const leg of ['gate', 'up']) assert.deepEqual(steps.get(leg).requires, ['products', 'admit']);
});

function checkWork(a, reference) {
  // Every selected source is either borrowed or requested, including the
  // first calibration. A resident grant triggers no original page hint.
  assert.equal(a.prefetches + a.hits, a.references);
  const source = x => x.borrowedSourceBytes + x.encodedBytes + x.quoteBytes;
  assert.equal(source(a), source(reference));
  assert.ok(a.borrowedSourceBytes > 0 && a.prefetchNs > 0);
  assert.ok(a.observations > a.quotes && a.observations + a.quotes <= a.references);
  assert.ok(a.declined <= a.contested);
  assert.equal(a.reoccupied, a.contested - a.declined);
  assert.ok(a.reoccupied <= a.retired && a.reoccupied <= a.prepared);
  assert.ok(a.promptPublications <= a.prepared);
  assert.ok(a.workerPasses > 0 && a.workerPasses <= a.projections);
  assert.ok(a.publicationCpuNs > 0 && a.allocationNs > 0);
  assert.ok(a.workerCpuNs >= a.publicationCpuNs && a.workerSpanNs > 0);
  assert.ok(a.hintCpuNs > 0 && a.allocationCpuNs > 0 && a.probeCpuNs > 0);
  assert.ok(a.wallNs >= a.allocationNs + a.quoteNs + a.prefetchNs);
}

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
    assert.equal(a.promptPublications, 0);
    checkWork(a, trials.find(t => t.arm === 'leaves').leaves);
    const operands = (layers - 1) * t.timings.prompt_n + 1 + (t.timings.predicted_n - 1) * layers;
    assert.equal(a.operands, operands);
    assert.equal(a.operandsReused, operands);
    assert.ok(a.wallNs >= a.promptNs && a.promptNs > 0 && t.promptRoutedNs > 0);
    assert.ok(a.encodedBytes > 0);
    assert.ok(a.peakPayloadBytes > 0 && a.peakPayloadBytes <= a.grantBytes);
  }
  assert.equal(new Set(backends.values()).size, 2);
});

test('two-turn pressure comparison binds the admitted backends, conversation and capacity', () => {
  const digest = (file) => kappa(readFileSync(file));
  assert.equal(pressure.driver, digest('tools/check-leaf-pressure.mjs'));
  assert.equal(pressure.comparison, digest('prism/leaf-inference.json'));
  assert.equal(pressure.grantBytes, fixture.routed.expertBytesPerDecode);
  assert.ok(pressure.grantBytes < report.grantBytes);
  assert.equal(pressure.request.cache_prompt, true);
  assert.equal(pressure.request.stream, false);
  assert.equal(pressure.request.model, report.request.model);
  const steps = new Map(pressureFlow.checkpoint.steps.map((s) => [s.id, s]));
  assert.equal(pressureFlow.verification.verified, true);
  assert.deepEqual(pressureFlow.verification.contradictions, []);
  assert.equal(steps.get('provider').payloadKappa, pressure.comparison);
  assert.equal(steps.get('trace').payloadKappa, digest('prism/representation-comparison.json'));
  assert.equal(steps.get('grant').payloadKappa, pressure.driver);
  assert.deepEqual(steps.get('grant').requires, ['trace', 'provider']);
  assert.equal(steps.get('request').payloadKappa, kappa(Buffer.from(JSON.stringify(pressure.request))));
  assert.equal(steps.get('observations').payloadKappa, digest('prism/leaf-pressure.json'));
  assert.deepEqual(steps.get('observations').requires, pressure.prompts.map((_, i) => 'scores-' + i));
  for (const [i, prompt] of pressure.prompts.entries()) {
    const step = steps.get('prompt-' + i);
    assert.equal(step.payloadKappa, kappa(Buffer.from(prompt)));
    assert.deepEqual(step.requires, i ? ['request', 'scores-' + (i - 1)] : ['request']);
    assert.equal(steps.get('scores-' + i).payloadKappa, pressure.trials[0].turns[i].scoreKappa);
  }
  assert.deepEqual(pressure.trials.map(t => t.arm), report.trials.map(t => t.arm));
  const layers = fixture.routed.tensors / 3;
  const ranks = Object.fromEntries(route.traversals.map(t => [t.order, t.bytes]));
  const bytesPerLeaf = (ranks.Prepared - ranks.Mirrored) / (route.indices.length * route.operands.length);
  assert.ok(Number.isSafeInteger(bytesPerLeaf) && bytesPerLeaf > 0);
  for (const [index, trial] of pressure.trials.entries()) {
    assert.equal(trial.backend, report.trials[index].backend);
    assert.equal(trial.turns.length, pressure.prompts.length);
    let plans = 0;
    let operands = 0;
    for (const [i, turn] of trial.turns.entries()) {
      const oracle = pressure.trials[0].turns[i];
      assert.ok(turn.totalMs > 0 && turn.answer.length > 0 && turn.timings.prompt_n > 0);
      assert.equal(turn.answer, oracle.answer);
      assert.equal(turn.scoreKappa, oracle.scoreKappa);
      for (const key of ['prompt_n', 'predicted_n', 'cache_n'])
        assert.equal(turn.timings[key], oracle.timings[key]);
      assert.equal(turn.timings.cache_n > 0, i > 0);
      if (trial.arm === 'control') {
        assert.equal(turn.leaves, undefined);
        continue;
      }
      const a = turn.leaves;
      checkWork(a, pressure.trials.find(t => t.arm === 'leaves').turns[i].leaves);
      assert.equal(a.grantBytes, pressure.grantBytes);
      assert.ok(a.peakPayloadBytes <= a.grantBytes && a.peakPayloadBytes > 0);
      plans += layers * turn.timings.predicted_n;
      operands += (layers - 1) * turn.timings.prompt_n + 1 + layers * (turn.timings.predicted_n - 1);
      assert.equal(a.plans, plans);
      assert.equal(a.projections, 2 * plans);
      assert.equal(a.promptProjections, 2 * (layers - 1) * (i + 1));
      assert.equal(a.operands, operands);
      assert.equal(a.plans, a.plansReused);
      assert.equal(a.operands, a.operandsReused);
      assert.equal(a.references, a.hits + a.prepared + a.indexed + a.direct);
      assert.ok(a.prepared >= a.retired);
      assert.ok((a.prepared - a.retired) * bytesPerLeaf <= a.peakPayloadBytes);
      if (!i) assert.equal(a.promptPublications, 0);
      if (i) {
        // Pressure must exercise exclusive storage reuse. Whether a
        // particular offer wins depends on the measured displacement price.
        assert.ok(a.reoccupied > 0 && a.contested >= a.reoccupied);
        const before = trial.turns[i - 1].leaves;
        assert.ok(a.hits > before.hits && a.retired > before.retired);
        assert.ok(a.plans > before.plans && a.promptProjections > before.promptProjections);
      }
    }
  }
});

test('Linux read counters cover each private comparison process in execution order', () => {
  assert.equal(linux.pressure, kappa(readFileSync('prism/leaf-pressure.json')));
  assert.equal(linux.trials.length, pressure.trials.length);
  for (const [i, row] of linux.trials.entries()) {
    assert.equal(row.arm, pressure.trials[i].arm);
    assert.equal(row.backend, pressure.trials[i].backend);
    assert.ok(row.samples > 0 && row.sampledSeconds > 0);
    for (const key of ['lastReadBytes', 'lastMajorFaults', 'lastMinorFaults', 'maxObservedRssBytes'])
      assert.ok(Number.isSafeInteger(row[key]) && row[key] >= 0);
  }
});
