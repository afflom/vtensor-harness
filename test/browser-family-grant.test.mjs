import test from 'node:test';
import assert from 'node:assert/strict';
import {admit,manifest,related,family} from '../tools/family-grant/views.mjs';
import {compile} from '../tools/family-grant/site.mjs';
import {witness} from '../tools/family-grant/observe.mjs';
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
const fixture=()=>{
  const spans=[0,1,2].map(index=>({
    start:index*8,end:(index+1)*8,bytes:8,stride:4,retention:2,
    kind:'expert',leaf:()=>{},pack:()=>new Uint8Array([index]),
    projection:{index,family:'declared',consumers:3,operand:{definition:'op',units:2}}
  }));
  const source=new Blob([new Uint8Array(24)]);
  const selected=[];
  const addresses={resolve(span,name,offset){
    selected.push([span.projection.index,offset]);
    return {payload:String(offset),view:String(offset)};
  }};
  const record=make({routingWidth:2,workspaceBytes:8},addresses,()=>{},payloadKappa,viewAddress,address);
  const open=()=>record.disclose(spans[0],'source',source,[0,4],4,spans);
  return {spans,record,selected,open};
};
const validate=batch=>admit(batch,'source',[0,4],0,4,address,manifest,related);
await payloadReady;
test('only disclosed successors from this source can receive an immutable grant',()=>{
  const {predicate,cases}=witness();
  const allowed=Function('return '+predicate)();
  assert.equal(cases,2**allowed.length);
  const {spans:[a,b,c]}=fixture();
  const opened=new WeakSet();
  const initial=[a,c,b];
  assert.deepEqual(family(a,initial,opened,allowed,related),[a,b,c]);
  assert.deepEqual(family(b,initial,opened,allowed,related),[b,c]);
  assert.throws(()=>family(a,[b,c],opened,allowed,related));
  opened.add(b);
  assert.deepEqual(family(a,initial,opened,allowed,related),[a,c]);
  c.deferred=true;
  assert.deepEqual(family(a,initial,opened,allowed,related),[a]);
  c.deferred=false;
  for(const key of ['family','consumers']){
    const old=c.projection[key];
    c.projection[key]='other';
    assert.deepEqual(family(a,initial,opened,allowed,related),[a]);
    c.projection[key]=old;
  }
  c.projection.operand.definition='other';
  assert.deepEqual(family(a,initial,opened,allowed,related),[a]);
});
test('the generated page transfers dedicated dictionaries, never a future selection',()=>{
  const {selected,record,open}=fixture();
  const {frames,pending}=open();
  assert.deepEqual(selected,[[0,0],[0,4]]);
  assert.equal(pending.handles,frames.length);
  const packet=structuredClone(frames,{transfer:frames.map(f=>f.buffer)});
  assert(frames.every(f=>f.table.buffer.detached));
  packet[0].capacity=8;
  validate(packet);
  assert.deepEqual(packet.map(f=>[...f.table]),[[0],[1],[2]]);
  assert.throws(()=>open());
  assert.throws(()=>record.accept(pending,{authority:1,offsets:[0,4]},4));
  assert.equal(record.accept(pending,{authority:0,offsets:[0,4]},4),pending);
  assert.throws(()=>record.accept(null,{authority:1,offsets:[4]},4));
  record.accept(null,{authority:1,offsets:[12]},4);
  assert.deepEqual(selected.at(-1),[1,12]);
});
test('the batch binding covers first offsets, coordinates, seals and authority order',()=>{
  const {frames}=fixture().open();
  frames[0].capacity=8;
  validate(frames);
  for(const patch of [{start:0},{stride:0},{authority:0},{seal:'stale'},{retention:3}]){
    const batch=structuredClone(frames);
    Object.assign(batch[1],patch);
    assert.throws(()=>validate(batch),/Unbound projection batch/);
    if(!patch.seal){
      batch[0].binding=address(manifest('source',[0,4],batch));
      assert.throws(()=>validate(batch));
    }
  }
  for(const offsets of [[4,0],[0],[]])
    assert.throws(()=>admit(frames,'source',offsets,0,4,address,manifest,related));
  assert.throws(()=>admit(frames,'other',[0,4],0,4,address,manifest,related));
  frames[0].capacity--;
  assert.throws(()=>validate(frames));
});
