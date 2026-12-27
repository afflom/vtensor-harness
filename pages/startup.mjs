import { predictionOptions } from '../src/prism/nextn.mjs';
import { workers } from '../src/prism/provider.mjs';
import { contextPolicy } from '../src/prism/context.mjs';
import graph from '../prism/harness-model.json' with { type: 'json' };
import { product } from '../src/prism/qwen.mjs';
export { applyPrompt, verifiedSnapshot } from '../src/prism/qwen.mjs';

export const deployment = { defaultModel: product };

export function parseConfig(data) {
  if (!data || Array.isArray(data) || typeof data !== 'object' ||
      Object.keys(data).some(k => !['load','budgets','ring','telemetry'].includes(k))) {
    throw new Error('Only runtime configuration is supported');
  }
  const load = {};
  if (data.load && Object.hasOwn(data.load,'nextn')) {
    if (typeof data.load.nextn !== 'boolean') throw Error('Invalid NextN selection');
    load.nextn = data.load.nextn;
  }
  if (data.load?.nContext != null) throw new Error('Context is declared by GGUF. Remove load.nContext.');
  for (const key of ['nBatch', 'nThreads']) {
    const value = data.load?.[key];
    if (value == null) continue;
    if (!Number.isSafeInteger(value) || (value < 1 && !(key === 'nThreads' && value === -1))) {
      throw new Error('Invalid runtime setting ' + key);
    }
    load[key] = value;
  }
  const budgets = {};
  for (const key of ['storageBytes', 'transportBytes', 'outputTokens', 'residentBytes']) {
    const value = data.budgets?.[key];
    if (value == null) continue;
    if (!Number.isSafeInteger(value) || value < 1 || (key === 'outputTokens' && value > product.context)) throw new Error('Invalid budget ' + key);
    budgets[key] = value;
  }
  const ring = {};
  for (const key of ['ringOffset', 'ringSlots', 'slotBytes']) {
    const value = data.ring?.[key];
    if (value == null) continue;
    if (!Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ring setting ' + key);
    ring[key] = value;
  }
  return { load, ring, budgets, telemetry: { ...data.telemetry, serviceName: product.id } };
}

export async function readConfig(base, fetcher = fetch) {
  const url = new URL('config.json', base).href;
  const response = await fetcher(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error('Cannot read config.json');
  const config = parseConfig(await response.json());
  const selection = new URL(base).searchParams.getAll('nextn');
  if (selection.length) {
    if (selection.length !== 1 || !['on','off'].includes(selection[0])) throw Error('Invalid NextN selection');
    config.load.nextn = selection[0] === 'on';
  }
  return config;
}

export function formatBytes(bytes) {
  if (!bytes) return 'Size unknown';
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log10(bytes) / 3));
  return Number((bytes / 1000 ** index).toFixed(2)) + ' ' + units[index];
}

export function loadOptions(params, hardware = globalThis.navigator?.hardwareConcurrency) {
  const { authorization, desiredState } = graph.facets;
  if (params.nContext != null) throw new Error('Context overrides are disabled');
  const n_threads = workers(hardware,params.nThreads == null || params.nThreads === -1 ? hardware : params.nThreads);
  const options = { n_ctx: contextPolicy.modelContextArgument, ctx_shift: contextPolicy.shift,
    n_parallel: contextPolicy.parallelSequences, n_threads, n_gpu_layers: authorization.gpuLayers,
    rpc_workers: desiredState.execution.paging.rpcWorkers };
  if (params.nBatch != null) options.n_batch = params.nBatch;
  return Object.assign(options, predictionOptions(params.nextn));
}

export async function startModel(server, preset, { approved, prepare, active, storage, advise, parent }) {
  await server.getModels();
  const model = server.getModel(preset.id);
  if (!active() || !model || model.url !== preset.url || model.status !== 'unloaded' || model.downloadProgress >= 0) return;
  if (!model.cached) {
    if (!approved) return;
    // An estimate can be deliberately rounded or capped by the browser.
    const estimate = await storage?.estimate?.().catch(() => null);
    if (estimate && estimate.quota - estimate.usage < model.size) advise?.();
  }
  if (!active() || !(await prepare(!model.cached)) || !active()) return;
  if (!model.cached) await server.download(preset.id, parent, approved);
  if (!active()) return;
  if (!server.getModel(preset.id)?.cached) throw new Error('Model download incomplete. Please retry.');
  await server.load(preset.id, parent);
}
