import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {address} from '../src/prism/admission.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {verifyExtents} from '../src/prism/extents.mjs';
import {receive} from '../src/prism/transport.mjs';
import {payloadReady} from '../src/prism/payload.mjs';
import {lower} from '../tools/placement/site.mjs';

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

test('the loader owns each exact extent across detach, repeats and boundaries',async()=>{
  await payloadReady;
  const data = Uint8Array.from({length:4160}, (_,i)=>i%251);
  const root = kappa(data);
  const fixed = kappa(new Uint8Array([...data.slice(0,64), ...data.slice(2112)]));
  const leaves = Buffer.concat(Array.from({length:4},(_,i)=>
    Buffer.from(kappa(data.slice(64+i*512,64+(i+1)*512)).split(':')[1],'hex'))).toString('base64');
  const catalog = {root,shards:[{fixed,entries:[{name:'blk.0.ffn_up_exps.weight',start:64,stride:512,leaves}]}]};
  const expected = {root,catalog:address(catalog),count:4};
  const intact = new Blob([data]);
  const {compiled}=await lower();
  const text=compiled['weight-reader'];
  const {createWeightReader,planPages}=await import('data:text/javascript;base64,'+Buffer.from(text).toString('base64'));
  const extents=await verifyExtents([intact],catalog,expected);
  const pages=await planPages({...extents,root,files:[{metadata:{originalURL:'weights'}}],
    size:data.length,open:async()=>[intact]},pageFixture());
  const bridge=readFileSync('dist/harness.wasm');
  const reader=await createWeightReader(bridge,{slotBytes:256,ringSlots:2,ringOffset:2**21},{},pages,root);
  async function request(offset,size,length=size){
    const msg=await reader.send(intact,offset,size,'weights',undefined);
    const delivered=structuredClone(msg,{transfer:[msg.buffer]});
    const value=receive(delivered,'weights',offset,size);
    assert.deepEqual(value,data.slice(offset,offset+length));
  }
  await request(2112,256);
  assert.equal(reader.stats().forwardedBytes,256);
  await request(2304,64);
  await request(2112,256);
  assert.equal(reader.stats().sourceBytes,256+64+256);
  assert.equal(reader.stats().addressHits,1);
  await request(2261,300);
  assert.equal(reader.stats().transportPeakBytes,300);
  assert.equal(reader.stats().sourceBytes,reader.stats().forwardedBytes);
  await request(0,256,64);
  await request(data.length-1,256,1);
  await assert.rejects(request(64,1),/Untyped expert read/);
});

test('a changed view, accounting drift or larger reservation prevents release',async()=>{
  const {validate}=await import('../tools/placement/verify.mjs');
  const rows=JSON.parse(readFileSync('prism/placement/observations.json'));
  validate(rows);
  for(const key of ['order','provider','frames','largest','exactFrames','delivered','sourceBytes','ringRuns',
    'transportPeakBytes','forwardedBytes','reusedAddressBytes']){
    const copy=structuredClone(rows);
    copy[1][key]=typeof copy[1][key]==='string'?'blake3:'+'0'.repeat(64):copy[0][key]+1;
    assert.throws(()=>validate(copy),key);
  }
  assert.throws(()=>validate(rows.toReversed()));
});

test('published loader evidence is bound to its provider and exports only aggregate costs',async()=>{
  const {placementEvidence}=await import('../.agents/skills/prism-host-performance/scripts/review.mjs');
  const evidence=await placementEvidence(file=>JSON.parse(readFileSync(file)));
  assert.equal(evidence.loader.length,2);
  assert(evidence.loader[1].sourceBytes<evidence.loader[0].sourceBytes);
  assert(evidence.pairs.length);
  for(const rows of Object.values(evidence))for(const row of rows)
    assert(Object.values(row).every(Number.isFinite));
});
