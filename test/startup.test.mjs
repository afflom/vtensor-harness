import { product } from '../src/prism/qwen.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyPrompt, prepareChat, formatBytes, loadOptions, parseConfig, readConfig, startModel } from '../pages/startup.mjs';

test('chat defaults to a direct response before admission and preserves explicit reasoning', () => {
  const messages = [{role:'system', content:'custom'}, {role:'user',content:'full question'}];
  const body = {messages:structuredClone(messages), chat_template_kwargs:{other:true}};
  prepareChat(body);
  assert.deepEqual(body.messages,messages);
  assert.deepEqual(body.chat_template_kwargs,{other:true,enable_thinking:false});
  for (const setting of [
    {chat_template_kwargs:{enable_thinking:true}},
    {chat_template_kwargs:{enable_thinking:false}},
    {reasoning_effort:'high'},
    {thinking_budget_tokens:0},
  ]) {
    const request={messages:structuredClone(messages),...structuredClone(setting)};
    prepareChat(request);
    assert.deepEqual(request,{messages,...setting});
  }
  for (const chat_template_kwargs of [[], 'yes', {enable_thinking:'false'}]) {
    assert.throws(()=>prepareChat({messages,chat_template_kwargs}), /Invalid/);
  }
});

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

test('a deployment can only configure resources for the admitted Qwen identity', () => {
  for (const override of [{models:[preset]}, {defaultModel:'other'}, {url:preset.url}]) {
    assert.throws(() => parseConfig(override), /runtime configuration/);
  }
  const p = { nThreads: -1, nBatch: 16 };
  assert.deepEqual(loadOptions(p, 6), { n_threads: 6, n_gpu_layers: 0, n_ctx: 0, n_batch: 16, n_parallel: 1, ctx_shift: false, rpc_workers: 0 });
  assert.equal(loadOptions({ ...p, nThreads: 5 }, 6).n_threads, 5);
  assert.equal(formatBytes(preset.size), '1.23 MB');
  assert.equal(formatBytes(0), 'Size unknown');
});

test('reload reads runtime configuration and propagates failures', async () => {
  const config = await readConfig(origin + '#/models', async url => {
    assert.equal(url, origin + 'config.json');
    return Response.json({load: {nThreads: 3}});
  });
  assert.equal(config.load.nThreads, 3);
  assert.equal(config.telemetry.serviceName, product.id);
  await assert.rejects(readConfig(origin, async () => { throw new Error('offline'); }), /offline/);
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
  applyPrompt(conversation);
  applyPrompt(conversation);
  assert.equal(conversation.length, 2);
  assert.equal(conversation[0].content, product.systemPrompt);
  for (const role of ['system', 'developer']) {
    const custom = [{ role, content: 'Existing instructions' }];
    applyPrompt(custom);
    assert.deepEqual(custom, [{ role, content: 'Existing instructions' }]);
  }
});
