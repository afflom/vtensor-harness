import test from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import {payloadKappa,payloadReady} from '../src/prism/payload.mjs';
import {equalKappa} from '../src/prism/simd.mjs';
import {addressedFrame,receive} from '../src/prism/transport.mjs';
import {verify} from '../tools/loader/proof.mjs';
import {coordinate,directory} from '../tools/loader/directory.mjs';
import {lower} from '../tools/loader/site.mjs';
import proof from '../prism/loader/coordinates.json' with {type:'json'};
import catalog from '../prism/loader/catalog.json' with {type:'json'};
await payloadReady;
test('every fixed payload and ordered view reproduces an independent release commitment',()=>{
  assert.equal(verify(proof),catalog.layout);
  for(const mutate of [
    p=>p.sources[0][1]++,
    p=>p.sources[0][0]+='x',
    p=>p.requests.shift(),
    p=>p.requests.reverse(),
    p=>p.requests[0][1]++,
    p=>p.requests[0][2]++,
    p=>p.requests[0][3]--
  ]){
    const copy=structuredClone(proof);mutate(copy);
    assert.throws(()=>verify(copy));
  }
});

test('a directory cannot cross model, checkpoint or source boundaries',()=>{
  const [id,start,,length]=proof.requests[0], [name,size]=proof.sources[id];
  const get=directory(catalog,payloadKappa);
  const args=[catalog.modelKappa,catalog.weights,name,size,start,length];
  assert(get(coordinate(identity,...args)));
  for(const i of args.keys()){
    const inputs=args.slice();
    inputs[i]+=typeof inputs[i]==='string'?'x':1;
    assert.equal(get(coordinate(identity,...inputs)),undefined);
  }
  const altered=Buffer.from(catalog.encoded,'base64');
  altered[altered.length-1]^=1;
  const corrupt={...catalog,encoded:altered.toString('base64')};
  assert.throws(()=>directory(corrupt,payloadKappa),/Unbound/);
  const {key,encoded,...binding}=corrupt;
  binding.seal=payloadKappa(altered);
  assert.throws(()=>verify(proof,{...binding,encoded,key:identity(binding)}));
});

async function fixture(){
  const {compiled}=await lower();
  const text=compiled['weight-reader'];
  const section=text.slice(text.indexOf('var KappaStore = class'),text.indexOf('function frame(buffer,'));
  assert(section.includes('async issue('));
  const Store=Function('payloadKappa','equalKappa',section+';return KappaStore;')(payloadKappa,equalKappa);
  return new Store();
}

test('an expectation never authorizes storage, forwarding or consumption of a different payload',async()=>{
  const store=await fixture();
  const bytes=Uint8Array.of(1,2,3),key=payloadKappa(bytes);
  const bad=new Blob([Uint8Array.of(3,2,1)]);
  const issued=await store.issue(bad,0,bad.size,key);
  const frame=addressedFrame(issued.bytes.buffer,issued.key,'file',0,bad.size);
  assert.throws(()=>receive(frame,'file',0,bad.size),/mismatch/);
  assert.equal(store.lookup(bad,0,bad.size),undefined);
  await assert.rejects(store.resolve(key),/Unknown/);
  const good=new Blob([bytes]);
  const confirmed=await store.identify(good,0,good.size);
  assert.equal(confirmed.key,key);
  assert.deepEqual(await store.resolve(key),bytes);
  assert.equal(store.stats().uniqueBytes,bytes.length);
  assert.equal(store.stats().uniqueTiles,1);
  const result=await store.issue(good,0,good.size,key);
  const sent=addressedFrame(result.bytes.buffer,key,'file',0,good.size);
  assert.deepEqual(receive(sent,'file',0,good.size),bytes);
  assert.throws(()=>receive(sent,'file',1,good.size),/mismatch/);
  assert.throws(()=>receive(sent,'file',0,good.size,'row'),/mismatch/);
});

test('a stale executable or fixed proof cannot rebind a directory even with a new local seal',()=>{
  const {key,encoded,...record}=catalog;
  for(const property of ['modelKappa','wasmSha256','weights','fixedProof']){
    const altered={...record,[property]:record.seal};
    assert.throws(()=>verify(proof,{...altered,key:identity(altered),encoded}));
  }
  const altered={...record,worker:{...record.worker,workerSha256:record.wasmSha256}};
  assert.throws(()=>verify(proof,{...altered,key:identity(altered),encoded}));
});

test('swapping two payloads and resealing the lookup fails the previous ordered commitment',()=>{
  const {key,encoded,...record}=catalog;
  const bytes=Buffer.from(encoded,'base64'),w=record.width;
  const a=bytes.subarray(w,w*2),b=bytes.subarray(w*3,w*4);
  assert.notDeepEqual(a,b);
  const first=Buffer.from(a);
  b.copy(a);first.copy(b);
  record.seal=payloadKappa(bytes);
  assert.throws(()=>verify(proof,{...record,key:identity(record),encoded:bytes.toString('base64')}));
});

test('the same logical frame can transfer twice without aliasing a detached buffer',async()=>{
  const store=await fixture();
  const bytes=Uint8Array.of(1,2,3),blob=new Blob([bytes]),key=payloadKappa(bytes);
  for(const length of [bytes.length,bytes.length+1]){
    const entry=await store.issue(blob,0,bytes.length,key);
    const frame=addressedFrame(entry.bytes.buffer,key,'file',0,length);
    const received=structuredClone(frame,{transfer:[frame.buffer]});
    assert.equal(frame.buffer.byteLength,0);
    assert.deepEqual(receive(received,'file',0,length),bytes);
  }
  assert.equal(store.stats().uniqueTiles,1);
  const sub=await store.identify(blob,1,bytes.length-1);
  assert.equal(sub.key,payloadKappa(bytes.subarray(1)));
  assert.deepEqual(await store.resolve(sub.key),bytes.subarray(1));
  await assert.rejects(store.resolve(key),/Unknown/);
});
