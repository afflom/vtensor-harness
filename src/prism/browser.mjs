import { product } from './qwen.mjs';
import { equalKappa, bridgeIdentity } from './simd.mjs';
import { contextEvidence, contextPolicy } from './context.mjs';
import { paging } from './paging.mjs';
import model from '../../prism/harness-model.json' with { type: 'json' };
import { browserDecision, debit } from './admission.mjs';

const { api, humanStakeholder, machineStakeholder, desiredState, authorization, aesthetics } = model.facets;
const { limits, bridgeExports, verificationPolicies } = api.browser;
export const browserLimits = limits;
import verifier from '../../prism/verifier.json' with {type:'json'};

// Reader and owner have independent hash memories. A routing command
// overlaps destination bytes with at most the in-flight source credits.
export function externalMemory(arenaBytes,ringBytes,pages,residentBytes) {
  const selected=pages?.workerBytes??0;
  return {arenaBytes,verificationBytes:verifier.bytes+verifier.bytes,
    transportReservedBytes:selected+Math.min(selected,ringBytes),residentBytes};
}
const addressSpace = 2 ** limits.addressBits;
const positive = n => Number.isSafeInteger(n) && n > 0;

export function needsSharedMemory(size, options) {
  return Boolean(options?.rpc_workers > 0 ||
    options?.n_threads > 1 || size >= addressSpace);
}

function publicSource(value, origin) {
  try {
    const url = new URL(value);
    return !url.username && !url.password && !url.hash &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === origin));
  } catch { return false; }
}

function validBridge(bytes) {
  try {
    const module = new WebAssembly.Module(bytes);
    const exports = WebAssembly.Module.exports(module);
    return bridgeIdentity(bytes) && bridgeExports.every(name => exports.some(e => e.kind === 'function' && e.name === name)) &&
      WebAssembly.Module.imports(module).some(e => e.kind === 'memory' && e.module === 'env' && e.name === 'memory');
  } catch { return false; }
}

// Keep probing separate from policy. A capability is never inferred from the
// browser name, approximate device RAM, or a successful previous model load.
export function observePlan({ options = {}, ring = {}, budgets = {}, size, preset, threads,
  cached, source, sidecar, origin, approved, reader, context, local, wasmBytes,
  arenaBytes, verifyPolicy, asyncWeightReader, simd, exceptions, pages, jspi, relaxedSimd, info, declared } = {}) {
  const shape = { ...desiredState.storage.ring, ...ring };
  const { ringSlots, slotBytes, ringOffset } = shape;
  const capacity = ringSlots * slotBytes;
  const end = ringOffset + capacity;
  // WebAssembly memories allocate complete 64 KiB pages.
  const arenaFootprint = Math.ceil(end / 65536) * 65536;
  const workers = options.rpc_workers;
  const indexed = options.moe_disk === true;
  const external=externalMemory(arenaFootprint,capacity,indexed?pages:null);
  const required = preset?.paging != null;
  const payload = indexed ? pages?.residentBytes : size;
  const stats = reader?.stats();
  let storageGrant = false;
  try {
    debit('storageBytes', budgets.storageBytes ?? capacity, capacity);
    storageGrant = true;
  } catch { /* report alongside all other failed contracts */ }
  return {
    ...contextEvidence(options, info, declared),
    strictRuntime: contextPolicy.runtime === 'JSPI' && contextPolicy.substitution === false && jspi === true && relaxedSimd === true,
    ringFits: [slotBytes, ringSlots, ringOffset, end].every(positive) && ringSlots <= limits.occupancyBits &&
      end <= (arenaBytes ?? end) && (arenaBytes ?? end) < addressSpace && Number.isSafeInteger(arenaBytes ?? end),
    workerPlan: (options.n_batch === undefined || positive(options.n_batch)) &&
      positive(options.n_threads) &&
      (workers === paging.rpcWorkers || (!indexed && positive(workers) && workers <= limits.maxRpcWorkers)),
    pagingRuntime: (!required || preset.paging === paging.profile) && (!(indexed || required) ||
      paging.requires.every(key => ({ JSPI: jspi, asyncWeightReader, simd })[key] === true)),
    pagingPlan: indexed ? positive(pages?.tensors) && positive(pages.indexedBytes) &&
      positive(pages.workspaceBytes) && pages.pageBytes <= capacity &&
      pages.residentBytes === size - pages.indexedBytes + pages.workspaceBytes + pages.workerBytes &&
      pages.residentBytes - pages.workspaceBytes < addressSpace && workers === paging.rpcWorkers &&
      options.n_gpu_layers === paging.gpuLayers : !required,
    residentBound: budgets.residentBytes === undefined ||
      (positive(payload) && positive(budgets.residentBytes) && payload <= budgets.residentBytes - arenaFootprint - external.verificationBytes -
        (external.transportReservedBytes-(indexed?pages?.workerBytes:0))),
    storageGrant, asyncWeightReader, simd, exceptions,
    threadMode: !needsSharedMemory(size, options) ||
      (threads === true && options.n_threads > 1),
    bridge: wasmBytes != null && validBridge(wasmBytes),
    explicitRequest: approved === true,
    publicSource: !sidecar && source === product.url && publicSource(source, origin),
    verifiedWeights: equalKappa(pages?.catalog, product.catalog) && equalKappa(pages?.root, product.root) && size === product.size &&
      pages?.architecture === product.architecture && pages.context === product.context,
    cachedSource: positive(size) && cached?.size === size && cached.url === source,
    cpuOnly: options.n_gpu_layers === authorization.gpuLayers,
    localExecution: local === true,
    addressedWeights: machineStakeholder.address === 'blake3' && positive(stats?.uniqueBytes),
    contextBound: positive(context) && context <= 0x7fffffff,
    idleRing: stats?.inFlight === 0,
    readerReady: !stats?.failed && positive(stats?.delivered) && typeof reader?.grant === 'function',
    verifiedIngest: verificationPolicies.includes(verifyPolicy),
  };
}

// A sync access handle is a dedicated worker API. Test it there, without
// opening a slab, creating a file or exposing a model to the probe.
async function workerCapabilities() {
  const url = URL.createObjectURL(new Blob([`
    (async () => {
      let opfs = false;
      try { opfs = (await navigator.storage.getDirectory()).kind === 'directory'; } catch {}
      postMessage({ worker: true, opfs, indexedDB: typeof indexedDB !== 'undefined',
        syncAccess: typeof self.FileSystemFileHandle?.prototype.createSyncAccessHandle === 'function' });
    })();
  `], { type: 'text/javascript' }));
  let worker;
  try {
    worker = new Worker(url);
    return await new Promise(resolve => {
      worker.onmessage = event => resolve(event.data);
      worker.onerror = () => resolve({});
      worker.onmessageerror = () => resolve({});
    });
  } finally {
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}

let probe;
function statusSurface() {
  let status = document.getElementById('prism-status');
  if (!status) {
    status = document.createElement('div');
    status.id = 'prism-status';
    status.setAttribute('role', humanStakeholder.status.role);
    status.setAttribute('aria-live', humanStakeholder.status.live);
    status.style.cssText = 'position:fixed;bottom:1rem;left:1rem;right:1rem;z-index:9999;pointer-events:none;text-align:center';
    document.body.append(status);
  }
  return status;
}

export async function admitBrowser(action, plan, sdk, parent) {
  return sdk.run('prism.browser.' + action, async op => {
    const status = statusSurface();
    const capabilities = await (probe ??= workerCapabilities().catch(() => ({})));
    if (!capabilities.opfs) probe = undefined;
    const decision = browserDecision(action, {
      ...observePlan(plan), ...capabilities,
      statusSurface: status.isConnected && status.getAttribute('role') === humanStakeholder.status.role,
      liveStatus: status.getAttribute('aria-live') === humanStakeholder.status.live,
      canvasTokens: [aesthetics.lightCanvas, aesthetics.darkCanvas].every(color => CSS.supports('color', color)),
      wasm: typeof WebAssembly?.validate === 'function',
      secureContext: globalThis.isSecureContext,
      fetch: typeof fetch === 'function',
      exportOptIn: !sdk.exporting || Boolean(plan.endpoint),
      telemetry: desiredState.observability.signals.every(signal => sdk.signals.includes(signal)),
    });
    op.facets(decision);
    if (!decision.allowed) {
      const details = decision.failures.map(f => f.facet + ' (' + f.missing.join(', ') + ')').join(', ');
      const missing = new Set(decision.failures.flatMap(f => f.missing));
      let reason = 'Required browser capabilities are unavailable.';
      if (missing.has('contextIdentity')) reason = 'The loaded slot and training context must both match the GGUF context.';
      else if (missing.has('contextPlan')) reason = 'Prism requires the model context with context shifting disabled.';
      else if (missing.has('strictRuntime')) reason = 'The CPU kernel requires WebAssembly JSPI and relaxed SIMD.';
      else if (missing.has('pagingRuntime')) reason = 'Indexed CPU paging requires the matching runtime with WebAssembly JSPI, SIMD and asynchronous file access.';
      else if (missing.has('pagingPlan')) reason = 'The indexed tensor layout or working set does not fit this CPU runtime.';
      else if (missing.has('residentBound')) reason = 'The model and staging memory exceed the configured budget, or the model size is unknown. Review budgets.residentBytes.';
      else if (missing.has('threadMode')) reason = 'This model needs shared memory and multiple threads. Check browser isolation and the thread setting.';
      else if (missing.has('workerPlan')) reason = 'The worker plan exceeds the runtime limits. Check the context, batch and worker settings.';
      else if (missing.has('opfs')) reason = 'This browser cannot open local storage. Enable site storage and reload.';
      else if (missing.has('storageGrant') || missing.has('ringFits')) reason = 'The staging ring does not fit. Check the ring geometry and storage budget.';
      const message = reason + ' Prism ' + action + ' · ' + details;
      status.style.backgroundColor = matchMedia('(prefers-color-scheme: dark)').matches ?
        aesthetics.darkCanvas : aesthetics.lightCanvas;
      status.style.color = matchMedia('(prefers-color-scheme: dark)').matches ? aesthetics.lightCanvas : aesthetics.darkCanvas;
      // Other operations have an existing inline error, toast or benchmark
      // result. Cache startup can fail before any of those surfaces mount.
      if (action === 'cache') status.textContent = message;
      throw new Error(message);
    }
    if (action === 'cache') status.textContent = '';
    return decision;
  }, parent);
}
