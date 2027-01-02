import test from 'node:test';
import assert from 'node:assert/strict';
import {scope,scopedManifest} from '../tools/image-grant/scope.mjs';
import {manifest,related} from '../tools/family-grant/views.mjs';
import {compile,verify} from '../tools/image-grant/site.mjs';
import {address} from '../src/prism/admission.mjs';
import {payloadReady,payloadKappa} from '../src/prism/payload.mjs';
import {viewAddress} from '../src/prism/transport.mjs';

const {compiled}=await compile();
const code=compiled['weight-reader'];
const start=code.indexOf('const dictionaries=(function receipts(');
const end=code.indexOf(')(pages,addresses,debit,payloadKappa,viewAddress);',start);
assert(start>=0&&end>start);
const make=Function('pages','addresses','debit','payloadKappa','viewAddress','address',
  code.slice(start,end)+')(pages,addresses,debit,payloadKappa,viewAddress);return dictionaries;');
const admit=Function('return '+verify)();
const digest=(n,o,f)=>scopedManifest(n,o,f,manifest);
await payloadReady;
const span=index=>({start:0,end:8,bytes:8,stride:4,retention:2,kind:'expert',leaf:()=>{},
  pack:()=>new Uint8Array([index]),projection:{index,family:'group',consumers:3,operand:{definition:'op',units:2}}});
const file=i=>new Blob([new Uint8Array(8).fill(i)]);

test('equal offsets on separate sources retain their owners and independent selection receipts',async()=>{
  const selected=[];
  const record=make({routingWidth:2,workspaceBytes:8},{resolve(t,name,offset){
    selected.push([t.projection.index,name,offset]);
    return {payload:String(offset),view:String(offset)};
  }},()=>{},payloadKappa,viewAddress,address);
  const spans=[0,1,2].map(span),files=[0,1,2].map(file);
  const index=b=>[spans[files.indexOf(b)]];
  for(const i of [2,1])await record.register(String(i),files[i],index);
  const {frames,pending}=await record.disclose(spans[0],'0',files[0],[0],4,index);
  assert.deepEqual(selected,[[0,'0',0]]);
  assert.equal(pending.handles,spans.length);
  frames[0].capacity=8;
  const packet=structuredClone(frames,{transfer:frames.map(f=>f.buffer)});
  const validate=batch=>admit(batch,'0',[0],0,4,address,digest,related);
  validate(packet);
  for(const [i,g] of packet.entries()){
    assert.equal(g.name,String(i));
    assert.equal(g.seal,viewAddress(payloadKappa(g.table),g.name,0,4,'expert-catalog',8));
    assert.deepEqual(await g.source.bytes(),await files[i].bytes());
  }
  assert.throws(()=>record.accept(pending,{authority:1,offsets:[0]},4));
  record.accept(pending,{authority:0,offsets:[0]},4);
  record.accept(null,{authority:1,offsets:[4]},4);
  assert.deepEqual(selected.at(-1),[1,'1',4]);
  for(const patch of [{name:'0'},{seal:'bad'},{authority:0},{name:''}]){
    const batch=structuredClone(packet);
    Object.assign(batch[1],patch);
    assert.throws(()=>validate(batch));
    if(!patch.seal){
      batch[0].binding=address(digest('0',[0],batch));
      assert.throws(()=>validate(batch));
    }
  }
  const reordered=[packet[0],packet[2],packet[1]];
  assert.throws(()=>validate(reordered));
});

test('readers cannot rebind sources, alias coordinates, or disclose unauthorized spans',async()=>{
  const registry=scope(),root=span(0),source=file(0);
  const deferred={...span(1),deferred:true},other=span(2);
  other.projection.family='unrelated';
  await registry.register('a',source,()=>[root,deferred,other]);
  await registry.register('a',source,()=>assert.fail('reindexed'));
  assert.deepEqual(registry.resolve(root,'a',source),[root]);
  assert.throws(()=>scope().resolve(root,'a',source));
  assert.throws(()=>registry.resolve(root,'b',source));
  await assert.rejects(registry.register('a',file(0),()=>[]));
  await assert.rejects(registry.register('b',source,()=>[]));
  await assert.rejects(registry.register('b',file(1),()=>[span(0)]));
});
