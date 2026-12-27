import verifier from '../prism/verifier.json' with {type:'json'};
import { verifyExtents } from '../src/prism/extents.mjs';
import { address } from '../src/prism/admission.mjs';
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
    {key:'a.expert_used_count', raw:Buffer.from('00000000000000000400000002000000','hex')},
    {key:'a.ple.ngram_size', raw:Buffer.from('00000000000000000400000003000000','hex')},
    {key:'a.ple.heads_per_ngram', raw:Buffer.from('00000000000000000400000002000000','hex')},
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
  assert.deepEqual(pages, { context: 1048576, architecture:'a', root: undefined, indexedBytes: 3072, residentBytes: 3136, workspaceBytes: 1024, workerBytes: 1024, pageBytes: 512, routingWidth: 2, concurrency: 4, tensors: 2 });
  const options = pageOptions({ n_ctx: 0, n_threads: 2, n_batch: 16, rpc_workers: 5 }, pages);
  const plan = { pages, options, size:cached.size, jspi:true, asyncWeightReader:true, simd:true,
    ring:{ringOffset:65536, ringSlots:4, slotBytes:256}, budgets:{residentBytes:131072+2*verifier.bytes+pages.workerBytes+3136} };
  const facts = observePlan(plan);
  assert.ok(facts.pagingRuntime && facts.workerPlan && facts.pagingPlan && facts.residentBound);
  assert.equal(observePlan({ ...plan, jspi:false }).pagingRuntime,false);
  assert.equal(observePlan({ ...plan, pages:null }).pagingPlan,false);
  assert.equal(observePlan({ ...plan, options:{ ...options, rpc_workers:1 }}).pagingPlan,false);
  assert.equal(observePlan({ ...plan, budgets:{residentBytes:131072+2*verifier.bytes+pages.workerBytes+3135} }).residentBound,false);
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
  const { expert, row, bytes, sourceBytes, reusedAddressBytes } = grant.finish('cancelled').costs;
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
    const execution = reader.grant({max_tokens:1}, 128).observe(op);
    for (const offset of [3152,3168,3136,3168,3152]) await row(offset);
    execution.end('cancelled');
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

import {fixturePool} from '../tools/fixture-pool.mjs';
import {residency} from '../src/prism/residency.mjs';
import { tensorGather } from '../src/prism/gather.mjs';

test('worker executes an ordered gather, reuses immutable views and confirms physical traffic', async () => {
  const data = Uint8Array.from({length:4160},(_,i)=>i%251);
  const source = new Blob([data]);
  const pages = await planPages({size:data.length,open:async()=>[source],
    files:[{metadata:{originalURL:'weights'}}]},pageFixture());
  const reader = await createWeightReader(readFileSync('dist/harness.wasm'),
    {ringSlots:2,slotBytes:1024,ringOffset:2**21}, {}, pages, kappa(data));
  const {pool,heap:out,view,refs}=fixturePool(1024+3*16,4);
  const gather = tensorGather(async (name, offsets, stride, role) => {
    const frames = await reader.send(source,offsets,stride,name,role);
    return structuredClone(frames,{transfer:frames.map(f=>f.buffer)});
  },reader.send.confirm,pool);
  const run = async (offsets,role='expert',stride=512) => {
    await gather('weights',role==='row'?3136:64,offsets,stride,role,()=>out,0);
    for (const [i,at] of offsets.entries()) assert.deepEqual(view(i,stride),data.slice(at,at+stride));
  };
  await run([576,64]);
  assert.equal(reader.stats().sourceRuns,1);
  assert.equal(reader.stats().acceptedBytes,1024);
  const first=[...refs];
  refs.fill(0);
  await run([64,576]);
  assert.equal(reader.stats().sourceBytes,1024);
  assert.equal(reader.stats().workerHits,2);
  assert.equal(reader.stats().installedBytes,1024);
  assert.equal(reader.stats().descriptorBytes,4*Uint32Array.BYTES_PER_ELEMENT);
  assert.deepEqual([...refs],[first[1],first[0],0,0]);
  await run([64,1088]);
  assert.equal(reader.stats().acceptedBytes,1536);
  assert.equal(reader.stats().residentBytes,1024);
  await run([3168,3136,3168,3152],'row',16);
  assert.equal(reader.stats().acceptedBytes,1584);
  assert.equal(reader.stats().gatheredBytes,3136);
  assert.equal(reader.stats().sourceRuns,3);
  assert.equal(reader.stats().unconfirmed,0);
  assert.equal(reader.stats().workerHits,4);
  await run([3168,3136,3168,3152],'row',16);
  assert.equal(reader.stats().residentBytes,1024+3*16);
  assert.equal(reader.stats().acceptedBytes,1584);
  assert.equal(reader.stats().workerHits,8);
  // A full selection fits alongside the row views. Its immediate repeat
  // must be a hit regardless of the earlier measured transfer prices.
  await run([1088,576]);
  const after = reader.stats();
  await run([1088,576]);
  assert.equal(reader.stats().sourceBytes,after.sourceBytes);
  assert.equal(reader.stats().workerHits,after.workerHits+2);
  assert.equal(reader.stats().residentBytes,after.residentBytes);
});

test('gather refuses misbound views before writing or claiming residency', async () => {
  const heap = new Uint8Array(64).fill(7);
  const gather = tensorGather(async () => [{buffer:new ArrayBuffer(16)}],()=>assert.fail(),residency(64));
  await assert.rejects(gather('w',32,[32],16,'row',()=>heap,0),/mismatch/);
  assert.deepEqual(heap,new Uint8Array(64).fill(7));
});

test('source latency is measured separately from actual ring backpressure',async () => {
  const reader=await createWeightReader(readFileSync('dist/harness.wasm'),{ringSlots:1,slotBytes:256,ringOffset:2**21});
  await reader.read({size:256,slice:()=>({async arrayBuffer(){
    await new Promise(resolve=>setTimeout(resolve,20));
    return new ArrayBuffer(256);
  }})},0,256);
  const {stalls,identifyMicros,waitMicros,inFlight}=reader.stats();
  assert.equal(stalls,0);
  await reader.read(new Blob([new Uint8Array(512)]),0,512);
  assert.equal(reader.stats().stalls,1);
  assert.ok(identifyMicros>0 && waitMicros>=identifyMicros);
  assert.equal(inFlight,0);
});

test('the release catalog binds each worker-local leaf before the first heap write', async () => {
  const data = Uint8Array.from({length:4160}, (_,i)=>i%251);
  const root = kappa(data);
  const fixed = kappa(new Uint8Array([...data.slice(0,64), ...data.slice(2112)]));
  const leaves = Buffer.concat(Array.from({length:4},(_,i)=>
    Buffer.from(kappa(data.slice(64+i*512,64+(i+1)*512)).split(':')[1],'hex'))).toString('base64');
  const catalog = {root,shards:[{fixed,entries:[{name:'blk.0.ffn_up_exps.weight',start:64,stride:512,leaves}]}]};
  const expected = {root,catalog:address(catalog),count:4};
  const intact = new Blob([data]);
  await assert.rejects(verifyExtents([intact], {...catalog, root:fixed},expected),/Unbound/);
  const changed = data.slice();
  changed[0] ^= 1;
  await assert.rejects(verifyExtents([new Blob([changed])],catalog,expected),/fixed extent/);
  changed[0] ^= 1;
  changed[64] ^= 1;
  async function open(blob, slotBytes) {
    const extents = await verifyExtents([blob],catalog,expected);
    assert.equal(extents.verifiedBytes, data.length-2048);
    const pages = await planPages({...extents,root,files:[{metadata:{originalURL:'weights'}}],
      size:data.length,open:async()=>[blob]},pageFixture());
    return createWeightReader(readFileSync('dist/harness.wasm'),
      {slotBytes,ringSlots:2,ringOffset:2**21},{},pages,root);
  }
  const corrupt = new Blob([changed]);
  // One physical slot forces a restoration from the same source generation.
  const r=await open(intact,1024);
  await r.read(intact,0,64);
  const single=fixturePool(512,1);
  const gather=tensorGather(async (name,offsets,stride,role)=>
    structuredClone(await r.send(intact,offsets,stride,name,role)),r.send.confirm,single.pool);
  async function run(offsets) {
    const lease=r.grant({max_tokens:1},128);
    for (const offset of offsets) {
      await gather('weights',64,[offset],512,'expert',()=>single.heap,0);
      assert.deepEqual(single.view(0,512),data.slice(offset,offset+512));
    }
    return lease.finish('cancelled').costs;
  }
  const initial=await run([64,64,576,64]);
  const repeat=await run([64,576,64]);
  const counts=(c,epoch)=>['Visit','Read','Verify','Install','Resident'].map(k=>c[epoch+k+'Count']);
  assert.deepEqual(counts(initial,'first'),[2,2,2,2,0]);
  assert.deepEqual(counts(initial,'within'),[2,1,0,1,1]);
  assert.deepEqual(counts(initial,'cross'),[0,0,0,0,0]);
  assert.deepEqual(counts(repeat,'first'),[0,0,0,0,0]);
  assert.deepEqual(counts(repeat,'cross'),[2,1,0,1,1]);
  assert.deepEqual(counts(repeat,'within'),[1,1,0,1,0]);
  assert.equal(single.pool.stats().poolPressure,0);
  assert.equal(single.pool.stats().poolAllocations,1);
  for (const slotBytes of [256,1024]) {
    const reader = await open(intact,slotBytes);
    const {pool,heap,view}=fixturePool(1024,2);
    const execute = (r,b,alter) => tensorGather(async (name,offsets,stride,role)=>{
      const proof=structuredClone(await r.send(b,offsets,stride,name,role));
      alter?.(proof);
      return proof;
    },r.send.confirm,pool)('weights',64,[576,64],512,'expert',()=>heap,0);
    await execute(reader,intact);
    assert.deepEqual(view(0,512), data.slice(576,1088));
    assert.deepEqual(view(1,512), data.slice(64,576));
    const costs = reader.stats();
    assert.equal(costs.localBytes,1024);
    assert.equal(costs.localRuns,1);
    assert.equal(costs.leafReads,2);
    assert.ok(Number.isSafeInteger(costs.hashMicros) && costs.hashMicros >= 0);
    assert.equal(costs.expertHandles,1);
    assert.equal(costs.acceptedBytes,0);
    assert.equal(costs.sourceBytes,1024);
    assert.equal(costs.residentBytes,1024);
    assert.equal(costs.unconfirmed,0);
    heap.fill(7);
    const bad = await open(corrupt,slotBytes);
    await assert.rejects(execute(bad,corrupt),/identity mismatch/);
    assert.equal(bad.stats().unconfirmed,2);
    assert.deepEqual(heap,new Uint8Array(heap.length).fill(7));
    await assert.rejects(execute(await open(intact,slotBytes),intact,b=>b.frames.reverse()),/address mismatch/);
    await assert.rejects(execute(await open(intact,slotBytes),intact,b=>b.start++),/extent/);
    assert.deepEqual(heap,new Uint8Array(heap.length).fill(7));
    await assert.rejects((await open(corrupt,slotBytes)).read(corrupt,64,512,'expert'),/identity mismatch/);
    // A matching view alone cannot settle work. The first read needs a
    // receipt for the actual catalog identity and may be charged only once.
    for (const keys of [[], [fixed]]) {
      const unconfirmed = await open(intact,slotBytes);
      const batch = await unconfirmed.send(intact,[64],512,'weights','expert');
      assert.throws(() => unconfirmed.send.confirm({
        role:'expert', stride:512, count:1, views:[batch.frames[0].view],
        capacity:512,residentBytes:512, materialized:{keys, micros:0},
      }), /Invalid expert materialization/);
      assert.equal(unconfirmed.stats().unconfirmed,1);
      assert.equal(unconfirmed.stats().localBytes,0);
      assert.equal(unconfirmed.stats().failed,true);
    }
    const input = await open(intact,slotBytes);
    assert.deepEqual(new Uint8Array(await input.read(intact,63,2)), data.slice(63,64));
    assert.equal(input.stats().sourceBytes,64);
    await assert.rejects(input.read(intact,64,1),/Untyped/);
  }
});

test('a free Prism credit advances a later extent while an earlier read waits',async ()=>{
  const reader=await createWeightReader(readFileSync('dist/harness.wasm'),
    {ringSlots:2,slotBytes:256,ringOffset:2**21});
  const first = Promise.withResolvers();
  const order=[];
  const bytes=Uint8Array.from({length:768},(_,i)=>i%251);
  const blob={size:bytes.length,slice(start,end){ return {async arrayBuffer(){
    order.push(start);
    if (!start) await first.promise;
    return bytes.slice(start,end).buffer;
  }};}};
  const delivery=reader.read(blob,0,blob.size);
  await new Promise(resolve=>setImmediate(resolve));
  const issued=order.slice();
  first.resolve();
  assert.deepEqual(new Uint8Array(await delivery),bytes);
  assert.deepEqual(issued,[0,256,512]);
  assert.equal(reader.stats().inFlight,0);
});

test('a failed window drains other reads and refuses further transfers',async ()=>{
  const reader=await createWeightReader(readFileSync('dist/harness.wasm'),
    {ringSlots:2,slotBytes:256,ringOffset:2**21});
  const pending=Promise.withResolvers(), issued=[];
  const blob={size:768,slice(start,end){return {async arrayBuffer(){
    issued.push(start);
    if (!start) throw Error('bad extent');
    await pending.promise;
    return new ArrayBuffer(end-start);
  }};}};
  const delivery=assert.rejects(reader.read(blob,0,blob.size),/bad extent/);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reader.stats().inFlight,1);
  pending.resolve();
  await delivery;
  assert.deepEqual(issued,[0,256]);
  assert.equal(reader.stats().inFlight,0);
  await assert.rejects(reader.read(blob,0,1),/closed/);
});

test('equal expert leaf addresses can serve distinct coordinates from one placement',async ()=>{
  const bytes=new Uint8Array(4160).fill(13);
  const source=new Blob([bytes]);
  const root=kappa(bytes), digest=kappa(bytes.subarray(64,576));
  const catalog={root,shards:[{fixed:kappa(bytes.subarray(2048)),entries:[
    {name:'blk.0.ffn_up_exps.weight',start:64,stride:512,
      leaves:Buffer.from(digest.split(':')[1].repeat(4),'hex').toString('base64')}
  ]}]};
  const verified=await verifyExtents([source],catalog,{root,catalog:address(catalog),count:4});
  const pages=await planPages({...verified,root,files:[{metadata:{originalURL:'weights'}}],
    size:bytes.length,open:async()=>[source]},pageFixture());
  const reader=await createWeightReader(readFileSync('dist/harness.wasm'),
    {ringSlots:1,slotBytes:512,ringOffset:2**21}, {},pages,root);
  const views=[];
  const {pool,heap,view,refs}=fixturePool(512,1);
  const gather=tensorGather(async (name,offsets,stride,role)=>{
    const frames=await reader.send(source,offsets,stride,name,role);
    assert.equal(frames.source instanceof Blob, !views.length);
    views.push(frames.frames[0].view);
    return structuredClone(frames);
  },reader.send.confirm,pool);
  for (const off of [64,576]) {
    refs.fill(0);
    await gather('w',64,[off],512,'expert',()=>heap,0);
    assert.deepEqual(view(0,512),bytes.slice(off,off+512));
  }
  assert.notEqual(views[0],views[1]);
  assert.equal(reader.stats().sourceRuns,1);
  assert.equal(reader.stats().forwardedBytes,0);
  assert.equal(reader.stats().acceptedBytes,0);
  assert.equal(reader.stats().workerHits,1);
  assert.equal(reader.stats().residentBytes,512);
  assert.equal(reader.stats().localBytes,512);
  assert.equal(reader.stats().expertHandles,1);
});

test('the routed matrix protects future dependencies independently of past visit counts', async () => {
  const data = Uint8Array.from({length:4160}, (_,i) => i%251);
  const source = new Blob([data]);
  const pages = await planPages({size:data.length,open:async()=>[source],
    files:[{metadata:{originalURL:'weights'}}]},pageFixture());
  const reader = await createWeightReader(readFileSync('dist/harness.wasm'),
    {ringSlots:2,slotBytes:1024,ringOffset:2**21}, {}, pages, kappa(data));
  const missing = [];
  const {pool,heap:out,view}=fixturePool(3*512,2);
  const gather = tensorGather(async (name,offsets,stride,role) => {
    missing.push(offsets);
    return structuredClone(await reader.send(source,offsets,stride,name,role));
  },reader.send.confirm,pool);
  const run = async (offsets,route) => {
    await gather('weights',64,offsets,512,'expert',()=>out,0,route);
    for (const [i, at] of offsets.entries())
      assert.deepEqual(view(i,512),data.slice(at,at+512));
    assert.ok(reader.stats().residentBytes <= 3*512);
  };
  await run([1600],[0,0,0,1]);
  await run([576,1088],[0,9,9,0]);
  const route = [9,1,0,1];
  await run([64,576],route);
  await run([1600],route);
  assert.deepEqual(missing,[[1600],[576,1088],[64]]);
  await assert.rejects(run([64],[0,1,0,0]),/multiplicity/);
  await assert.rejects(run([1088,64],route),/multiplicity/);
});

test('one disclosed gate route protects executable up and down siblings from displacement', async()=>{
  const {viewAddress}=await import('../src/prism/transport.mjs');
  const width=Uint32Array.BYTES_PER_ELEMENT;
  const {pool,heap,view}=fixturePool(paging.projections.length*width,1);
  const reads=[],receipts=[];
  const gather=tensorGather(async (name,[at],stride,role)=>{
    reads.push(name);
    const [family,projection]=name.split('.');
    const data=new Uint8Array(stride).fill(reads.length);
    const payload=kappa(data);
    return {source:new Blob([data]),start:at,length:stride,retention:1,
      projection:{family,index:paging.projections.indexOf(projection),consumers:paging.projections.length},
      frames:[{payload,view:viewAddress(payload,name,at,stride,role)}]};
  },receipt=>receipts.push(receipt),pool);
  const run=name=>gather(name,0,[0],width,'expert',()=>heap,0,[1]);
  await run('current.up');
  await run('current.down');
  await run('other.down');
  await run('current.gate');
  await run('current.up');
  assert.equal(view(0,width)[0],1);
  await run('current.down');
  assert.equal(view(0,width)[0],2);
  assert.deepEqual(reads,['current.up','current.down','other.down','current.gate']);
  for(const receipt of receipts.slice(-2)) assert.equal(receipt.installedBytes,0);
});
