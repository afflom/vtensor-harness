import test from 'node:test';
import assert from 'node:assert/strict';
import { QWEN, QWEN_ID, applyCodingDefault, downloadSize, startQwen } from '../pages/startup.mjs';

function fixture(cached = false) {
  const calls = [];
  const entry = { cached, status: 'unloaded', downloadProgress: -1 };
  const server = {
    async getModels() { return [entry]; },
    getModel(id) { assert.equal(id, QWEN_ID); return entry; },
    async download(id) { calls.push(['download', id]); entry.cached = true; },
    async load(id) { calls.push(['load', id]); entry.status = 'loaded'; }
  };
  const start = (options = {}) => startQwen(server, {
    active: () => true, prepare: async () => true, ...options
  });
  return { server, entry, calls, start };
}

test('new visits do not start a transfer and one confirmation downloads and loads Qwen', async () => {
  assert.match(QWEN.url, /resolve\/[a-f0-9]{40}\/.*-00001-of-00002\.gguf$/);
  assert.equal(downloadSize, '18.54 GB');
  const { start, calls } = fixture();
  await start({ prepare: () => assert.fail('should not reload before confirmation') });
  assert.deepEqual(calls, []);
  await start({ approved: true });
  await start();
  assert.deepEqual(calls, [['download', QWEN_ID], ['load', QWEN_ID]]);
});

test('cached Qwen starts automatically without a download or free space check', async () => {
  const { start, calls } = fixture(true);
  await start({ storage: { estimate: () => assert.fail() } });
  assert.deepEqual(calls, [['load', QWEN_ID]]);
});

test('low quota or a pending isolation reload prevents transfer', async () => {
  const { start, calls } = fixture();
  const storage = { estimate: async () => ({ quota: QWEN.size, usage: 1 }) };
  await assert.rejects(start({ approved: true, storage }), /free browser storage/);
  await start({ approved: true, prepare: async download => !download });
  assert.deepEqual(calls, []);
});

test('cancel, ongoing downloads and switching models never trigger a competing load', async () => {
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

test('coding prompt applies once to Qwen and respects custom instructions', () => {
  const conversation = [{ role: 'user', content: 'Hi' }];
  applyCodingDefault('other', conversation);
  assert.equal(conversation.length, 1);
  applyCodingDefault(QWEN_ID, conversation);
  applyCodingDefault(QWEN_ID, conversation);
  assert.equal(conversation.length, 2);
  assert.match(conversation[0].content, /coding assistant/);
  for (const role of ['system', 'developer']) {
    const custom = [{ role, content: 'Existing instructions' }];
    applyCodingDefault(QWEN_ID, custom);
    assert.deepEqual(custom, [{ role, content: 'Existing instructions' }]);
  }
});
