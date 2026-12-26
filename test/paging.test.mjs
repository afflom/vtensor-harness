import { product } from '../src/prism/qwen.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { kappa } from '../node_modules/prism-code/src/blake3.mjs';
import { payloadKappa, payloadReady } from '../src/prism/payload.mjs';
import { planPages, pageOptions, paging, checkPage } from '../src/prism/paging.mjs';
import { observePlan } from '../src/prism/browser.mjs';
import { receive } from '../src/prism/transport.mjs';
import { createTelemetry } from '../src/telemetry.mjs';
import { createWeightReader } from '../src/host/weight-reader.mjs';

function tensor(name, offset, shape) {
  const raw = Buffer.alloc(16 + name.length + 8 * shape.length);
  raw.writeBigUInt64LE(BigInt(name.length));
  raw.write(name, 8);
  raw.writeUInt32LE(shape.length, 8 + name.length);
  shape.forEach((v,i) => raw.writeBigUInt64LE(BigInt(v), 12 + name.length + i*8));
  return { name, offset, raw };
}

function pageFixture() {
  const kvs = [{key:'general.architecture', raw:Buffer.from('000000000000000008000000010000000000000061','hex')},
    {key:'a.context_length', raw:Buffer.from('00000000000000000400000000001000','hex')}];
  const header = { kvs, dataStart: 64, alignment: 32, tensors: [
    tensor('blk.0.ffn_up_exps.weight', 0, [32,4,4]),
    tensor('output.weight', 2048, [16,16]),
    tensor('per_layer_token_embd.weight', 3072, [4,64]),
  ] };
  const gguf = { readHeader: async () => header };
  return gguf;
}

test('index derives bounded expert and row memory without opening payloads', async () => {
  const files = [{ size: 4160, metadata: { originalURL: 'weights' } }];
  const cached = { files, open: async () => files, size: 4160 };
  const gguf = pageFixture();
  const pages = await planPages(cached, gguf);
  assert.deepEqual(pages, { context: 1048576, architecture:'a', root: undefined, indexedBytes: 3072, residentBytes: 1600, workspaceBytes: 512, tensors: 2 });
  const options = pageOptions({ n_ctx: 0, n_threads: 2, n_batch: 16, rpc_workers: 5 }, pages);
  const plan = { pages, options, size:cached.size, jspi:true, asyncWeightReader:true, simd:true,
    ring:{ringOffset:65536, ringSlots:4, slotBytes:256}, budgets:{residentBytes:131072+1600} };
  const facts = observePlan(plan);
  assert.ok(facts.pagingRuntime && facts.workerPlan && facts.pagingPlan && facts.residentBound);
  assert.equal(observePlan({ ...plan, jspi:false }).pagingRuntime,false);
  assert.equal(observePlan({ ...plan, pages:null }).pagingPlan,false);
  assert.equal(observePlan({ ...plan, options:{ ...options, rpc_workers:1 }}).pagingPlan,false);
  assert.equal(observePlan({ ...plan, budgets:{residentBytes:131072+1599} }).residentBound,false);
  const [blob] = files;
  await checkPage('expert',64,512,blob,pages);
  for (const [role,offset,size] of [['expert',65,512],['expert',64,256],['row',64,16],['row',2112,16]]) {
    await assert.rejects(checkPage(role,offset,size,blob,pages),/admitted tensor/);
  }
  const header = await gguf.readHeader();
  header.tensors.push(header.tensors[0]);
  await assert.rejects(planPages(cached,gguf),/extent|Duplicate/);
});

test('selected CPU pages travel through vTensor with exact extents and authenticated roles', async () => {
  const data = Uint8Array.from({length:4160},(_,i)=>i%251);
  const source = new Blob([data]);
  const pages = await planPages({ size:data.length, open:async()=>[source],
    files:[{metadata:{originalURL:'weights'}}] },pageFixture());
  const reader = await createWeightReader(readFileSync('dist/harness.wasm'),
    { ringSlots:2, slotBytes:256, ringOffset:2**21 }, {}, pages, kappa(data));
  await reader.read(source,0,8);
  const grant = reader.grant({max_tokens:1}, 128);
  const before = reader.stats().sourceBytes;
  for (const [role, size, offset] of [['expert',512,576],['row',16,3136]]) {
    const msg = await reader.send(source, offset, size, 'weights',role);
    assert.deepEqual(receive(msg,'weights',offset,size,role), data.slice(offset,offset+size));
    assert.throws(() => receive(msg,'weights',offset,size,role==='row'?'expert':'row'), /mismatch/);
  }
  assert.equal(reader.stats().sourceBytes-before,528);
  assert.equal(reader.stats().reusedAddressBytes, 16);
  const { expert, row, bytes, sourceBytes, reusedAddressBytes } = grant.release();
  assert.deepEqual({expert,row,bytes,sourceBytes,reusedAddressBytes},
    {expert:1,row:1,bytes:528,sourceBytes:528,reusedAddressBytes:16});
  await assert.rejects(reader.send(source,0,513,'weights','expert'),/storageBytes/);
});

test('accelerated payload addressing agrees with Prism for empty, unaligned and multi-chunk ranges', async () => {
  await payloadReady;
  const data = Uint8Array.from({length:1048577}, (_,i) => (i*17)%257);
  for (const length of [0,1,64,1023,1024,1025,65536,1048576]) {
    const view=data.subarray(1, length+1);
    assert.equal(payloadKappa(view), kappa(view));
  }
});

test('Pages bundles the CPU paging kernel and a matching deployment profile', () => {
  const path = '_app/immutable/assets/';
  const runtime = readdirSync(path).filter(f=>f.endsWith('.wasm')).map(f=>readFileSync(path+f))
    .find(bytes=>bytes.includes(paging.buffer));
  assert.ok(runtime && runtime.includes('vtensor_page'));
  assert.equal(product.paging,paging.profile);
});

test('indexed pages reuse addressed subranges without another source read', async t => {
  const bytes = Uint8Array.from({length:4160}, (_,i)=>i%251);
  const source = new Blob([bytes]);
  const pages = await planPages({ size:bytes.length, open:async()=>[source],
    files:[{metadata:{originalURL:'weights'}}] },pageFixture());
  const reader = await createWeightReader(readFileSync('dist/harness.wasm'),
    {ringSlots:1, slotBytes:512, ringOffset:2**21}, {}, pages, kappa(bytes));
  const telemetry = createTelemetry();
  t.after(() => telemetry.shutdown());
  const row = async offset => {
    const msg = await reader.send(source, offset, 16, 'weights', 'row');
    assert.deepEqual(receive(msg,'weights',offset,16,'row'),bytes.slice(offset,offset+16));
  };
  await row(3136);
  await telemetry.run('inference.chat', async op => {
    op.grant(reader.grant({max_tokens:1}, 128));
    for (const offset of [3152,3168,3136,3168,3152]) await row(offset);
  });
  const { spans: [{ attributes }] } = await telemetry.snapshot();
  assert.equal(attributes['vtensor.paging.rows'], 5);
  assert.equal(attributes['vtensor.storage.source_bytes'], 32);
  assert.equal(attributes['vtensor.transport.reused_address_bytes'], 80);
  assert.equal(attributes['vtensor.ring.packed_tiles'], 2);
  assert.equal(attributes['vtensor.ring.hits'], 3);
  const stats = reader.stats();
  assert.equal(stats.packedTiles, 2);
  assert.equal(stats.sourceBytes, 48);
  assert.equal(stats.reusedAddressBytes, 96);
  assert.equal(stats.hits, 3);
  assert.equal(stats.inFlight, 0);
});
