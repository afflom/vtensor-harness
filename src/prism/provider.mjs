import graph from '../../prism/harness-model.json' with {type:'json'};
import { kappa } from '../../node_modules/prism-code/src/blake3.mjs';
import { isLabel } from '../../node_modules/prism-code/src/uorc.mjs';
import { address, modelKappa, policy } from './admission.mjs';
import { predictionPlan, predictionOptions, prediction } from './nextn.mjs';
import { product } from './qwen.mjs';

const { api, desiredState: { execution } } = graph.facets;
const { BYTES_PER_ELEMENT: word } = Uint32Array;
const valid = value => Number.isSafeInteger(value) && value > 0 && value <= 2 ** (word*8-1)-1;
const admitted = new WeakSet();

export function workers(available, requested = available) {
  if (!valid(available) || !valid(requested) || requested > available)
    throw Error('Requested threads do not match the available CPU resources');
  return requested;
}

// One immutable activation per loaded host. The graph commits to the complete
// API, cost and arithmetic. The surface commits to its actual resource grant.
// The no_std representation is identical, with raw BLAKE3 words in wire order.
export function encodeHost(roots, available, count) {
  workers(available,count);
  if (roots.length !== 3 || !roots.every(x=>isLabel(6,x))) throw Error('Invalid host roots');
  const bytes = [];
  for (const root of roots) {
    const hex = root.slice(root.indexOf(':')+1);
    for (let i=0;i<hex.length;i+=2) bytes.push(Number.parseInt(hex.slice(i,i+2),16));
  }
  const result = new Uint8Array(bytes.length + 2*word);
  result.set(bytes);
  const fields = new DataView(result.buffer,bytes.length);
  fields.setUint32(0,available,true);
  fields.setUint32(word,count,true);
  return result;
}

function activate(target,available,count,resources) {
  const contract = api[target];
  const surface = address({ api:contract.uri, resources });
  const providerKappa = kappa(encodeHost([modelKappa,product.root,surface],available,count));
  const host = Object.freeze({target,providerKappa,surface,available,workers:count,
    modelKappa,weights:product.root,...resources});
  admitted.add(host);
  return host;
}

export function checkHost(host,provider,weights) {
  if (!admitted.has(host) || host.weights!==weights || execution[host.target+'Graph']!==provider)
    throw Error('Mismatched provider activation');
  return host.providerKappa;
}

export function nativeHost(available, nextn) {
  return activate('native',available,workers(available),{
    os:api.native.os, arch:api.native.arch, transport:api.native.transport,
    provider:execution.nativeGraph, context:product.context, prediction:predictionPlan(nextn)
  });
}

export function browserHost(options, pages, ring = {}, available = globalThis.navigator?.hardwareConcurrency) {
  const count = workers(available,options.n_threads);
  if (pages.root!==product.root || pages.catalog!==product.catalog || pages.context!==product.context ||
      ![pages.routingWidth,pages.workspaceBytes,pages.pageBytes].every(valid))
    throw Error('Unbound provider pages');
  const spec = Object.keys(options).filter(name=>name.startsWith('spec_'));
  const plan = predictionPlan(spec.length > 0);
  if (address(Object.fromEntries(spec.map(key=>[key,options[key]]))) !== address(predictionOptions(plan.enabled)) ||
      (plan.enabled && !pages.roles) || (pages.roles && address(pages.roles)!==address(prediction.roles))) {
    throw Error('Unbound NextN execution plan');
  }
  const limits=api.browser.limits;
  const geometry=Object.freeze({
    ringOffset:ring.ringOffset ?? execution.host.bridgeHeap,
    ringSlots:ring.ringSlots ?? Math.min(pages.routingWidth,policy.maxCredits,limits.occupancyBits),
    slotBytes:ring.slotBytes ?? pages.workspaceBytes
  });
  const {ringOffset,ringSlots,slotBytes}=geometry;
  if (![ringOffset,ringSlots,slotBytes].every(n=>Number.isSafeInteger(n)&&n>0) ||
      ringOffset < execution.host.bridgeHeap || ringSlots > limits.occupancyBits ||
      ringSlots*slotBytes < pages.pageBytes || ringOffset+ringSlots*slotBytes >= 2**limits.addressBits)
    throw Error('Invalid provider storage geometry');
  return activate('browser',available,count,{provider:execution.browserGraph,
    options:Object.freeze({...options}),ring:geometry,prediction:plan,context:pages.context});
}
