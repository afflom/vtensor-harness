import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory, prediction, predictionPlan, settleDraft } from '../src/prism/nextn.mjs';
import { product } from '../src/prism/qwen.mjs';
import { readConfig, loadOptions } from '../pages/startup.mjs';
import { browserHost, nativeHost } from '../src/prism/provider.mjs';
import { sequenceGrants } from '../src/prism/grant.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
function field(key, value) {
  const name = Buffer.from(key);
  const raw = Buffer.alloc(12 + name.length + (typeof value === 'string' ? 8 + value.length : 4));
  raw.writeBigUInt64LE(BigInt(name.length));
  name.copy(raw, 8);
  const at = 12 + name.length;
  raw.writeUInt32LE(typeof value === 'string' ? 8 : 4, at - 4);
  if (typeof value === 'string') {
    raw.writeBigUInt64LE(BigInt(value.length), at);
    raw.write(value, at + 8);
  } else raw.writeUInt32LE(value, at);
  return { key, raw };
}

test('NextN roles bind encoded tensor records and extents across shards', () => {
  const kvs = [
    field('general.architecture', 'test'),
    field('test.block_count', 3),
    field('test.nextn_predict_layers', 2),
  ];
  const shard = (...names) => ({
    size: 16 + names.length * 32,
    header: {
      kvs,
      dataStart: 16,
      tensors: names.map((name, i) => ({ name, offset: i * 32, raw: Buffer.from(name) })),
    },
  });
  const a = shard('blk.0.norm', 'blk.1.nextn.eh_proj.weight');
  const b = shard('blk.1.norm', 'blk.2.nextn.eh_proj.weight', 'out');
  const { digest, ...roles } = inventory([a, b]);
  assert.deepEqual(roles, { trunk: 1, nextn: 2, tensors: 3, bytes: 96 });
  b.header.tensors[0].raw[0]++;
  assert.notEqual(inventory([a, b]).digest, digest);
  assert.throws(() => inventory([a]));
  assert.throws(() => inventory([a, b, b]));
  assert.throws(() => inventory([a, b, shard('blk.0.nextn.hnorm.weight')]));
  assert.throws(() => inventory([a, b, shard('blk.3.norm')]));
  assert.throws(() => inventory([a, { ...b, size: 16 }]));
});

test('NextN activation binds the observed role partition and rejects substitutions', async () => {
  const config = (query) =>
    readConfig('https://example.org/?' + query + '#/chat', async () => Response.json({}));
  await assert.rejects(config('nextn=on&nextn=off'));
  await assert.rejects(config('nextn=auto'));
  assert.throws(() => predictionPlan('on'));
  const pages = {
    ...product,
    routingWidth: 2,
    workspaceBytes: 1024,
    pageBytes: 512,
    roles: prediction.roles,
  };
  const options = loadOptions((await config('nextn=on')).load, 2);
  const browser = browserHost(options, pages, {}, 2);
  assert.deepEqual(browser.prediction, nativeHost(2, true).prediction);
  assert.equal(options.spec_draft_n_max, prediction.roles.nextn);
  const direct = browserHost(loadOptions((await config('nextn=off')).load, 2), pages, {}, 2);
  assert.notEqual(browser.providerKappa, direct.providerKappa);
  assert.equal(direct.prediction.depth, 0);
  assert.throws(() =>
    browserHost({ ...options, spec_draft_n_max: options.spec_draft_n_max + 1 }, pages, {}, 2),
  );
  assert.throws(() => browserHost(options, { ...pages, roles: undefined }, {}, 2));
  assert.throws(() => browserHost(options, { ...pages, roles: { ...pages.roles, bytes: 1 } }, {}, 2));
});

test('draft settlement uses only confirmed counters once and leaves delivered output intact', async (t) => {
  const host = nativeHost(2, true);
  const sdk = createTelemetry();
  t.after(() => sdk.shutdown());
  const lease = sequenceGrants(
    product.root,
    undefined,
    host.provider,
    host,
  )({ max_tokens: 5 }, product.context);
  const active = lease.observe(sdk.begin('gen_ai.chat'));
  const timings = { draft_n: 3, draft_n_accepted: 2 };
  active.chunk({ choices: [{ text: 'ab' }], timings });
  active.chunk({ choices: [{ text: 'cd', finish_reason: 'stop' }], timings });
  active.chunk({ choices: [], usage: { prompt_tokens: 1, completion_tokens: 4 } });
  const { usage } = active.end();
  assert.deepEqual(usage.draft, { proposed: 3, accepted: 2, rejected: 1 });
  assert.equal(usage.remaining, 1);
  const {
    spans: [{ attributes }],
  } = await sdk.snapshot();
  for (const [key, value] of Object.entries(usage.draft))
    assert.equal(attributes['vtensor.nextn.' + key], value);
  assert.equal(attributes['vtensor.nextn.digest'], prediction.roles.digest);
  assert.equal(settleDraft(host.prediction, null, 4), null);
  assert.equal(settleDraft(host.prediction, { predicted_n: 1 }, 1).proposed, 0);
  assert.throws(() => settleDraft(predictionPlan(false), timings, 4));
  assert.throws(() => settleDraft(host.prediction, timings, 1));
  assert.throws(() => settleDraft(host.prediction, { draft_n: 1 }, 4));
  assert.throws(() => settleDraft(host.prediction, { ...timings, draft_n: 1 }, 4));
});
