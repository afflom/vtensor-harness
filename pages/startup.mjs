import { contextPolicy } from '../src/prism/context.mjs';
import graph from '../prism/harness-model.json' with { type: 'json' };
// The SvelteKit client hook finishes loading this before creating the router.
export const deployment = { models: [], defaultModel: null };

function modelUrl(value, base) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing model URL');
  const url = new URL(value, base);
  if (url.username || url.password || url.hash || !/\.gguf$/i.test(url.pathname) ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === new URL(base).origin))) {
    throw new Error('Expected a public GGUF URL');
  }
  const shard = url.pathname.match(/-(\d{5})-of-(\d{5})\.gguf$/i);
  if (shard && (+shard[1] !== 1 || +shard[2] < 1)) throw new Error('Use the first GGUF shard');
  return url.href;
}

export function fileId(url) {
  const { pathname, hostname } = new URL(url);
  const file = pathname.split('/').pop().replace(/\.gguf$/i, '').replace(/-\d{5}-of-\d{5}$/, '');
  return ['hf.co', 'huggingface.co'].includes(hostname) ? pathname.split('/')[1] + '/' + file : file;
}

export function parseConfig(data, base) {
  if (!Array.isArray(data?.models)) throw new Error('Missing model catalog');
  const load = {};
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
    if (!Number.isSafeInteger(value) || value < 1 || (key !== 'residentBytes' && value > 0x7fffffff)) throw new Error('Invalid budget ' + key);
    budgets[key] = value;
  }
  const ring = {};
  for (const key of ['ringOffset', 'ringSlots', 'slotBytes']) {
    const value = data.ring?.[key];
    if (value == null) continue;
    if (!Number.isSafeInteger(value) || value < 1) throw new Error('Invalid ring setting ' + key);
    ring[key] = value;
  }
  const models = data.models.map(m => {
    const url = modelUrl(m.url, base);
    const id = m.id ?? fileId(url);
    if ((m.paging != null && (typeof m.paging !== 'string' || !m.paging)) || typeof id !== 'string' || !id.trim() || id.trim() !== id ||
        (m.size != null && (!Number.isSafeInteger(m.size) || m.size <= 0)) ||
        (m.minThreads != null && (!Number.isSafeInteger(m.minThreads) || m.minThreads < 1)) ||
        (m.workerTargetMiB != null && (!Number.isSafeInteger(m.workerTargetMiB) || m.workerTargetMiB < 1)) ||
        (m.modalities && (!Array.isArray(m.modalities) || m.modalities.some(x => !['audio', 'image'].includes(x)))) ||
        ['systemPrompt', 'heading', 'label'].some(k => m[k] != null && typeof m[k] !== 'string')) {
      throw new Error('Invalid model configuration');
    }
    return { ...m, url, id, size: m.size ?? 0, modalities: m.modalities ?? [],
      mmprojUrl: m.mmprojUrl ? modelUrl(m.mmprojUrl, base) : undefined };
  });
  if (['id', 'url'].some(key => new Set(models.map(m => m[key])).size !== models.length)) {
    throw new Error('Duplicate model ID or URL');
  }
  const selected = models.find(m => m.id === data.defaultModel);
  if (data.defaultModel != null && !selected) throw new Error('Unknown default model');
  return { models, defaultModel: selected ?? null, load, ring, budgets, telemetry: data.telemetry };
}

export async function readConfig(base, fetcher = fetch) {
  const url = new URL('config.json', base).href;
  const response = await fetcher(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error('Cannot read config.json');
  return parseConfig(await response.json(), url);
}

export function formatBytes(bytes) {
  if (!bytes) return 'Size unknown';
  const units = ['B', 'kB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log10(bytes) / 3));
  return Number((bytes / 1000 ** index).toFixed(2)) + ' ' + units[index];
}

export function applyPrompt(model, messages) {
  if (!model?.systemPrompt || !Array.isArray(messages) ||
      messages.some(m => m.role === 'system' || m.role === 'developer')) return;
  messages.unshift({ role: 'system', content: model.systemPrompt });
}

export function loadOptions(params, preset, bytes = preset?.size, hardware = globalThis.navigator?.hardwareConcurrency) {
  const { authorization, desiredState } = graph.facets;
  if (params.nContext != null) throw new Error('Context overrides are disabled');
  const n_threads = params.nThreads == null || params.nThreads === -1 ? hardware : params.nThreads;
  if (!Number.isSafeInteger(n_threads) || n_threads < 1 || n_threads > hardware || n_threads < preset?.minThreads)
    throw new Error('Requested threads do not match the available CPU resources');
  const options = { n_ctx: contextPolicy.modelContextArgument, ctx_shift: contextPolicy.shift,
    n_parallel: contextPolicy.parallelSequences, n_threads, n_gpu_layers: authorization.gpuLayers,
    rpc_workers: desiredState.execution.paging.rpcWorkers };
  if (params.nBatch != null) options.n_batch = params.nBatch;
  if (preset?.workerTargetMiB) {
    if (!bytes) throw new Error('Explicit worker placement requires a measured model size');
    options.rpc_workers = Math.ceil(bytes / (preset.workerTargetMiB * 1024 ** 2));
  }
  return options;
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
