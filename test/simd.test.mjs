import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { address, browserDecision } from '../src/prism/admission.mjs';
import { evaluateContracts } from '../src/prism/facets.mjs';
import { bindSubstrate, bridgeIdentity, equalKappa, facetBits, graphDelta, lanes,
  missingMasks, policyFor, substrateKappa } from '../src/prism/simd.mjs';
import packed from '../prism/substrate.json' with { type: 'json' };
import snapshot from '../prism/simd.json' with { type: 'json' };
import model from '../prism/harness-model.json' with { type: 'json' };

const { api: { browser }, desiredState: { execution } } = model.facets;
const { manifest } = snapshot;
const full = manifest.requiredFacetMask;
const bridge = readFileSync('dist/harness.wasm');

test('the sealed UORC objects, projection bridge and MCP snapshot agree with the graph', () => {
  const bundle = Buffer.from(packed.uorcBase64, 'base64');
  const { wasm, snapshot: bound } = bindSubstrate(bundle, execution.simd);
  assert.deepEqual(bound, snapshot);
  assert.equal(address(snapshot), execution.simd.snapshotKappa);
  assert.equal(lanes, manifest.targetVectorLanes);
  assert.equal(substrateKappa, execution.simd.bundleKappa);
  for (const name of Object.keys(manifest.predicates)) assert.equal(typeof wasm[name], 'function');
  for (const key of ['kernelKappa', 'snapshotKappa', 'bundleKappa']) {
    assert.throws(() => bindSubstrate(bundle, { ...execution.simd, [key]: address(key) }), /mismatch/);
  }
  bundle[bundle.length - 1] ^= 1;
  assert.throws(() => bindSubstrate(bundle, execution.simd), /bundle/);
  assert.ok(bridgeIdentity(bridge));
  // Append a valid custom section. The ABI still matches, the identity must not.
  const changed = Buffer.concat([bridge, Buffer.from([0, 1, 0])]);
  assert.ok(WebAssembly.validate(changed));
  assert.equal(bridgeIdentity(changed), false);
});

test('every evidence subset follows the MCP facet dictionary regardless of list order', () => {
  const contracts = browser.contracts.toReversed().map(({ facet }) => ({ facet, all: [facet] }));
  for (let bits = 0; bits <= full; bits++) {
    const facts = Object.fromEntries(Object.entries(facetBits).map(([f,b]) => [f, !!(bits & b)]));
    const { mask } = evaluateContracts({ ...browser, contracts }, browser.operations[0], facts);
    assert.equal(mask, bits);
    assert.equal(missingMasks([0], [mask])[0], full ^ bits);
  }
});

test('reachable missing evidence propagates through cycles, partial vectors and bit 31', () => {
  const limit = manifest.predicates.evaluate_completeness_simd.maxVertices;
  for (let n = 1; n <= limit; n++) {
    const rows = Array.from({ length: n }, (_, i) => i === n - 1 ? 0 : 2 ** (i + 1));
    const masks = rows.map(() => full);
    masks[n - 1] ^= facetBits.api;
    masks[0] ^= facetBits.health;
    const expected = rows.map((_, i) => facetBits.api | (i ? 0 : facetBits.health));
    assert.deepEqual([...missingMasks(rows, masks)], expected);
    rows[n - 1] = 1;
    assert.deepEqual([...missingMasks(rows, masks)], expected.fill(facetBits.api | facetBits.health));
  }
  assert.throws(() => missingMasks([2], [full]), /graph/);
  assert.throws(() => missingMasks([0], [full + 1]), /graph/);
  assert.throws(() => missingMasks(Array(limit + 1).fill(0), Array(limit + 1).fill(full)), /graph/);
});

test('authorization never joins different lanes or reuses stale tail entries', () => {
  const operations = Array.from({length: 2 * manifest.predicates.evaluate_completeness_simd.maxVertices + 1},
    (_,i) => 'op' + i);
  const grants = operations.map((resource,i) => ({ subject: i % 2 ? 'machineStakeholder' : 'humanStakeholder', resource }));
  const allows = policyFor(grants, operations);
  const single = policyFor(grants.slice(-1), operations);
  for (const {subject, resource} of grants) {
    assert.ok(allows(subject, resource));
    assert.equal(allows(subject === 'machineStakeholder' ? 'humanStakeholder' : 'machineStakeholder', resource), false);
    assert.equal(single(subject, resource), resource === operations.at(-1));
  }
  const denied = browserDecision('download', { operationGrant: true });
  assert.ok(denied.failures.some(f => f.missing.includes('operationGrant')));
});

test('all four graph witnesses are mandatory and every digest byte participates', () => {
  const keys = manifest.predicates.verify_graph_delta_simd.inputs;
  const evidence = Object.fromEntries(keys.map(k => [k,true]));
  assert.ok(graphDelta(evidence));
  for (const key of keys) {
    for (const v of [undefined, false, 1, 'true']) assert.equal(graphDelta({ ...evidence, [key]: v }), false);
  }
  const id = address(evidence);
  assert.ok(equalKappa(id,id));
  for (let i = id.indexOf(':') + 1; i < id.length; i++) {
    assert.equal(equalKappa(id, id.slice(0,i) + (id[i] === '0' ? '1' : '0') + id.slice(i+1)), false);
  }
  for (const bad of [null, 1, id.toUpperCase(), id.slice(1), id + '0', id.replace('blake3','sha256')]) {
    assert.equal(equalKappa(bad, bad), false);
  }
});

test('SIMD projection preserves signed vRAM samples, quotes and ticks at the last byte of memory', async () => {
  const memory = new WebAssembly.Memory({ initial: 32 });
  const { instance: { exports: kernels } } = await WebAssembly.instantiate(bridge, { env: { memory } });
  for (const length of [...Array.from({length: 1025}, (_, i) => i + 1), 4095, 4096, 65537]) {
    const base = memory.buffer.byteLength - length;
    const view = new Uint8Array(memory.buffer, base, length);
    for (let i = 0; i < length; i++) view[i] = (i * 71 + length) % 256;
    let checksum = 0, work = 0;
    for (let i = 0; i < length; i += Math.max(1, Math.floor(length / 256)) * 64) {
      for (let c = 0; c < 64 && i + c < length; c++) checksum += (c % 2 ? -1 : 1) * view[i+c];
      work++;
    }
    const before = kernels.vtensor_work_units();
    assert.equal(kernels[execution.projectionQuote](length), work);
    assert.equal(kernels[execution.benchmark](base, length, 1, 0, length), checksum);
    assert.equal(kernels.vtensor_work_units() - before, BigInt(work));
  }
});
