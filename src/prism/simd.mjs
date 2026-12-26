// Local lowering of the MCP manifest. The portable MCP guest retains control
// of cost, transitions and final admission. No scalar substitute is installed.
import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';
import { readObjects, isLabel, formatOf } from '../../node_modules/prism-code/src/uorc.mjs';
import model from '../../prism/harness-model.json' with { type: 'json' };
import substrate from '../../prism/substrate.json' with { type: 'json' };

const { desiredState, authorization, api } = model.facets;
const binding = desiredState.execution.simd;
const bundle = Uint8Array.from(atob(substrate.uorcBase64), c => c.charCodeAt(0));

export function bindSubstrate(bytes, expected) {
  if (kappa(bytes) !== expected.bundleKappa || formatOf(bytes) !== 6) throw Error('Prism SIMD bundle mismatch');
  const [rules, kernel, extra] = readObjects(bytes);
  if (extra || kappa(rules) !== expected.snapshotKappa || kappa(kernel) !== expected.kernelKappa) {
    throw Error('Prism SIMD object mismatch');
  }
  const snapshot = JSON.parse(new TextDecoder().decode(rules));
  const { manifest } = snapshot;
  const wasm = new WebAssembly.Instance(new WebAssembly.Module(kernel)).exports;
  if (snapshot.pattern.uri !== expected.source || snapshot.version !== expected.specification ||
      manifest.type !== 'uor.simd.lowering-manifest.v1' ||
      Object.keys(manifest.predicates).some(name => typeof wasm[name] !== 'function') ||
      wasm.query_substrate_lanes() !== manifest.targetVectorLanes) throw Error('Prism SIMD contract mismatch');
  return { wasm, snapshot };
}

const { wasm, snapshot } = bindSubstrate(bundle, binding);
const { manifest, vertices, completeness } = snapshot;
const { predicates, requiredFacetMask } = manifest;
const width = predicates.evaluate_completeness_simd.maxVertices;
const digestBytes = predicates.verify_kappa_simd.bytes;
const deltaKeys = predicates.verify_graph_delta_simd.inputs;
export const facetBits = Object.freeze(manifest.facetBits);
export const lanes = wasm.query_substrate_lanes();
export const substrateKappa = binding.bundleKappa;

if (width !== Uint32Array.BYTES_PER_ELEMENT * 8 || digestBytes !== 2 * lanes * Uint32Array.BYTES_PER_ELEMENT ||
    deltaKeys.length !== lanes || requiredFacetMask !== model.facetBitmask ||
    Object.values(facetBits).reduce((mask, bit) => mask | bit, 0) !== requiredFacetMask ||
    Object.values(facetBits).some(bit => !Number.isInteger(bit) || bit <= 0 || (bit & (bit - 1)))) {
  throw Error('Prism SIMD geometry mismatch');
}

// Private to this realm. All calls are synchronous, including the worker's
// check of an incoming frame before handing its buffer to the CPU runtime.
const column = i => new Uint32Array(wasm.memory.buffer, wasm.scratch() + i * width * Uint32Array.BYTES_PER_ELEMENT, width);
const left = column(0), right = column(1), output = column(2);
const digest = col => new Uint8Array(col.buffer, col.byteOffset, digestBytes);
const a = digest(left), b = digest(right);
function decode(label, target) {
  if (!isLabel(6, label)) return false;
  const start = label.indexOf(':') + 1;
  for (let i = 0; i < target.length; i++) {
    const pos = start + 2 * i;
    target[i] = Number.parseInt(label.slice(pos, pos + 2), 16);
  }
  return true;
}

export function equalKappa(x, y) {
  return decode(x, a) && decode(y, b) && wasm.verify_kappa_simd() === 1;
}

export function bridgeIdentity(bytes) {
  const view = ArrayBuffer.isView(bytes)
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
  return equalKappa(kappa(view), binding.bridgeKappa);
}

export function graphDelta(evidence) {
  left.set(deltaKeys.map(key => Number(Object.hasOwn(evidence, key) && evidence[key] === true)));
  return wasm.verify_graph_delta_simd() === 1;
}

export function missingMasks(rows, masks) {
  const n = rows.length;
  if (!n || n > width || masks.length !== n ||
      rows.some(row => !Number.isInteger(row) || row < 0 || row >= 2 ** n) ||
      masks.some(mask => !Number.isInteger(mask) || mask < 0 || mask > requiredFacetMask)) {
    throw Error('Invalid Prism SIMD graph');
  }
  left.set(rows);
  right.set(masks);
  if (!wasm.evaluate_completeness_simd(n, requiredFacetMask)) throw Error('Invalid Prism SIMD closure');
  return output.slice(0, n);
}

// Reproduce the control plane observation using its own graph. A completed
// console vertex supplies no evidence for the local browser.
const masks = manifest.prisms.map(name => vertices.find(v => v.prism === name)?.facetBitmask);
if (!completeness.simdVerified || !completeness.verified || !completeness.complete ||
    completeness.requiredFacetMask !== requiredFacetMask || completeness.completePrisms !== masks.length ||
    missingMasks(manifest.adjacencyRows, masks).some(Boolean)) throw Error('Prism SIMD snapshot divergence');

// Intern symbols in separate domains. Exact tuple matching must use the same
// lane for both columns, including the final partial batch.
export function policyFor(grants, operations) {
  const resourceIds = new Map(operations.map((name, i) => [name, i + 1]));
  const subjects = grants.map(g => facetBits[g.subject]);
  const resources = grants.map(g => resourceIds.get(g.resource));
  if (subjects.some(v => !Number.isInteger(v)) || resources.some(v => !v)) throw Error('Invalid Prism grant');
  return (subject, resource) => {
    const id = resourceIds.get(resource);
    if (!Number.isInteger(facetBits[subject]) || !id) return false;
    for (let i = 0; i < grants.length; i += width) {
      const batch = subjects.slice(i, i + width);
      left.set(batch);
      right.set(resources.slice(i, i + width));
      if (wasm.evaluate_xacml_policy_simd(facetBits[subject], id, batch.length)) return true;
    }
    return false;
  };
}
export const granted = policyFor(authorization.browserGrants, api.browser.operations);
