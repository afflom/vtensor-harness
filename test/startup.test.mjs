import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPrompt, formatBytes, loadOptions, parseConfig, readConfig, startModel } from '../pages/startup.mjs';

const origin = 'https://example.org/any/project/';
const preset = { id: 'example', url: origin + 'fixture.gguf', size: 1234567, systemPrompt: 'Please help.' };

function fixture(cached = false) {
  const calls = [];
  const entry = { ...preset, cached, status: 'unloaded', downloadProgress: -1 };
  const server = {
    async getModels() { return [entry]; },
    getModel(id) { assert.equal(id, preset.id); return entry; },
    async download(id) { calls.push(['download', id]); entry.cached = true; },
    async load(id) { calls.push(['load', id]); entry.status = 'loaded'; }
  };
  const start = (options = {}) => startModel(server, preset, {
    active: () => true, prepare: async () => true, ...options
  });
  return { server, entry, calls, start };
}

test('catalog supports relative weights, custom defaults and no default', () => {
  const models = [preset, { url: 'public.gguf', minThreads: 3 }];
  const { defaultModel } = parseConfig({ models, defaultModel: 'public' }, origin);
  assert.equal(defaultModel.url, origin + 'public.gguf');
  assert.equal(parseConfig({ models }, origin).defaultModel, null);
  const p = { nThreads: -1, nBatch: 16 };
  assert.deepEqual(loadOptions(p, defaultModel, 0, 6), { n_threads: 6, n_gpu_layers: 0, n_ctx: 0, n_batch: 16, n_parallel: 1, ctx_shift: false, rpc_workers: 0 });
  assert.equal(loadOptions({ ...p, nThreads: 5 }, defaultModel, 0, 6).n_threads, 5);
  assert.equal(loadOptions(p, preset).n_gpu_layers, 0);
  assert.equal(formatBytes(preset.size), '1.23 MB');
  assert.equal(formatBytes(0), 'Size unknown');
});

test('wrong defaults, duplicate presets, invalid URLs and later shards fail clearly', () => {
  assert.throws(() => parseConfig({ models: [preset], defaultModel: 'missing' }, origin), /Unknown/);
  assert.throws(() => parseConfig({ models: [preset, preset] }, origin), /Duplicate/);
  for (const url of ['file:///test.gguf', 'part-00002-of-00002.gguf', 'https://user:pass@example.org/f.gguf']) {
    assert.throws(() => parseConfig({ models: [{ url }] }, origin));
  }
});

test('reload reads changed config and rejects stale configuration on network failure', async () => {
  const map = new Map();
  const storage = { getItem: k => map.get(k), setItem: (k,v) => map.set(k,v) };
  const load = id => readConfig(origin + '#/models', async url => {
    assert.equal(url, origin + 'config.json');
    return Response.json({ models: [{ ...preset, id }], defaultModel: id });
  }, storage);
  assert.equal((await load('one')).defaultModel.id, 'one');
  assert.equal((await load('two')).defaultModel.id, 'two');
  const offline = async () => { throw new Error('offline'); };
  await assert.rejects(readConfig(origin, offline, storage), /offline/);
  await assert.rejects(readConfig(origin + 'different/', offline, storage), /offline/);
});

test('one confirmation downloads then loads the configured model', async () => {
  const { start, calls } = fixture();
  await start({ prepare: () => assert.fail('no reload before confirmation') });
  await start({ approved: true, prepare: async download => !download });
  assert.deepEqual(calls, []);
  await start({ approved: true });
  await start();
  assert.deepEqual(calls, [['download', preset.id], ['load', preset.id]]);
});

test('cached weights auto-load without quota checks', async () => {
  const { start, calls } = fixture(true);
  await start({ storage: { estimate: () => assert.fail() } });
  assert.deepEqual(calls, [['load', preset.id]]);
});

test('a low storage estimate is advisory, actual write failures prevent loading', async () => {
  const { start, server, calls } = fixture();
  const storage = { estimate: async () => ({ quota: preset.size, usage: 1 }) };
  const download = server.download;
  server.download = async () => { throw new DOMException('Storage full', 'QuotaExceededError'); };
  await assert.rejects(start({ approved: true, storage }), { name: 'QuotaExceededError' });
  assert.deepEqual(calls, []);
  server.download = download;
  await start({ approved: true, storage, advise: () => calls.push('advised') });
  assert.deepEqual(calls, ['advised', ['download', preset.id], ['load', preset.id]]);
});

test('cancellation, ongoing downloads and model switches prevent a competing load', async () => {
  const { start, server, entry, calls } = fixture();
  entry.downloadProgress = 0.1;
  await start({ approved: true });
  entry.downloadProgress = -1;
  server.download = async () => { throw new DOMException('Cancelled', 'AbortError'); };
  await assert.rejects(start({ approved: true }), { name: 'AbortError' });
  let active = true;
  server.download = async () => { entry.cached = true; active = false; };
  await start({ approved: true, active: () => active });
  assert.deepEqual(calls, []);
});

test('configured prompts apply only once and respect existing instructions', () => {
  const conversation = [{ role: 'user', content: 'Hi' }];
  applyPrompt({}, conversation);
  assert.equal(conversation.length, 1);
  applyPrompt(preset, conversation);
  applyPrompt(preset, conversation);
  assert.equal(conversation.length, 2);
  assert.equal(conversation[0].content, preset.systemPrompt);
  for (const role of ['system', 'developer']) {
    const custom = [{ role, content: 'Existing instructions' }];
    applyPrompt(preset, custom);
    assert.deepEqual(custom, [{ role, content: 'Existing instructions' }]);
  }
});

test('worker count uses actual cache size', () => {
  const params = { nThreads: 2, nBatch: 16 };
  const workerPreset = { ...preset, workerTargetMiB: 256 };
  assert.equal(loadOptions(params, workerPreset, 512 * 1024 ** 2, 2).rpc_workers, 2);
  assert.equal(loadOptions(params, workerPreset, 512 * 1024 ** 2 + 1, 2).rpc_workers, 3);
  assert.equal(loadOptions(params, preset, 0, 2).rpc_workers, 0);
  assert.throws(() => parseConfig({ models: [{ ...preset, workerTargetMiB: -1 }] }, origin));
});

test('imports and stale catalog overrides cannot enable GPU execution', () => {
  for (const model of [undefined, { gpuLayers: 8, expertCacheMiB: 16 }]) {
    const options = loadOptions({ nThreads: -1 }, model);
    assert.equal(options.n_gpu_layers, 0);
    assert.equal(options.moe_disk, undefined);
  }
});
