import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory, prediction } from '../src/prism/nextn.mjs';
import { product } from '../src/prism/qwen.mjs';
import { readConfig, loadOptions, parseConfig } from '../pages/startup.mjs';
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

test('only the verified target partition can activate', async () => {
  const config = query => readConfig('https://example.org/?'+query+'#/chat', async () => Response.json({}));
  const pages = {...product,routingWidth:2,workspaceBytes:1024,pageBytes:512,roles:prediction.roles};
  const options = loadOptions((await config('')).load,2);
  assert.deepEqual(loadOptions((await config('nextn=on')).load,2),options);
  assert.throws(()=>parseConfig({load:{nextn:true}}));
  assert.ok(!Object.keys(options).some(key=>key.startsWith('spec_')));
  const browser = browserHost(options,pages,{},2);
  assert.deepEqual(browser.prediction,nativeHost(2).prediction);
  assert.deepEqual(browser.prediction,{...prediction.roles,role:'deferred'});
  assert.throws(()=>browserHost({...options,spec_type:'draft-mtp'},pages,{},2));
  assert.throws(()=>browserHost(options,{...pages,roles:undefined},{},2));
  assert.throws(()=>browserHost(options,{...pages,roles:{...pages.roles,bytes:1}},{},2));
});

test('OpenTelemetry records verified tensor roles and delivered output', async t=>{
  const host = nativeHost(2);
  const sdk = createTelemetry();
  t.after(()=>sdk.shutdown());
  const lease = sequenceGrants(product.root,undefined,host.provider,host)({max_tokens:5},product.context);
  const active = lease.observe(sdk.begin('gen_ai.chat'));
  active.chunk({choices:[{text:'ab',finish_reason:'stop'}]});
  active.chunk({choices:[],usage:{prompt_tokens:1,completion_tokens:2}});
  const {usage} = active.end();
  assert.equal(usage.remaining,3);
  assert.ok(!Object.hasOwn(usage,'draft'));
  const {spans:[{attributes}]} = await sdk.snapshot();
  assert.equal(attributes['vtensor.nextn.digest'],prediction.roles.digest);
  assert.equal(attributes['vtensor.nextn.blocks'],prediction.roles.nextn);
});
