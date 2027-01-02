import test from 'node:test';
import assert from 'node:assert/strict';
import {related} from '../tools/family-grant/views.mjs';
import {compile} from '../tools/shard-grant/site.mjs';
import {witness} from '../tools/shard-grant/observe.mjs';
import {address} from '../src/prism/admission.mjs';
import {payloadReady,payloadKappa} from '../src/prism/payload.mjs';
import {viewAddress} from '../src/prism/transport.mjs';

const {compiled}=await compile();
const code=compiled['weight-reader'];
const start=code.indexOf('const dictionaries=(function receipts(');
const end=code.indexOf(')(pages,addresses,debit,payloadKappa,viewAddress);',start);
assert(start>=0&&end>start);
const make=Function('origins','pages','addresses','debit','payloadKappa','viewAddress','address',
  code.slice(start,end)+')(pages,addresses,debit,payloadKappa,viewAddress);return dictionaries;');
import {directory,descriptor} from '../tools/shard-grant/views.mjs';
import {admission} from '../tools/shard-grant/lower.mjs';
import {resolver} from '../tools/pins/resolve.mjs';
const {allow,cases}=witness();
const accept=Function('return '+allow)();
const check=Function('return ('+admission()+')')();
const validate=batch=>check(batch,'a',[0,4],0,4,address,descriptor,related);
await payloadReady;
function fixture(){
  const origins=directory(accept);
  const spans=[0,1,2].map(index=>({
    start:0,end:8,bytes:8,stride:4,retention:2,
    kind:'expert',leaf:()=>{},pack:()=>new Uint8Array([index,index]),
    projection:{index,family:'declared',consumers:3,operand:{definition:'op',units:2}}
  }));
  const names=['a','b','c'];
  const files=names.map(()=>new Blob([new Uint8Array(8)]));
  const selected=[];
  const addresses={resolve(span,name,offset){
    selected.push([span.projection.index,name,offset]);
    return {payload:String(offset),view:String(offset)};
  }};
  const record=make(origins,{routingWidth:2,workspaceBytes:8},addresses,()=>{},payloadKappa,viewAddress,address);
  function open(){
    for(const index of [2,0,1])origins.attach(names[index],files[index],[spans[index]]);
    const group=origins.members(spans[0],'a',files[0]);
    const {frames,pending}=record.disclose(spans[0],'a',files[0],[0,4],4,group);
    frames[0].capacity=8;
    return {frames,pending};
  }
  return {spans,files,record,origins,selected,open};
}
test('admission belongs to this reader and immutable file generation',()=>{
  assert.equal(cases,2**accept.length);
  const {files:[file,copy],origins,spans:[a,b]}=fixture();
  assert.throws(()=>origins.owner(a));
  assert.throws(()=>origins.attach('a',file,[a,{...b,start:1,end:9}]));
  assert.equal(origins.known('a',file),false);
  origins.attach('a',file,[a]);
  assert.throws(()=>origins.attach('a',copy,[a]));
  assert.throws(()=>origins.members(a,'a',copy));
  assert.throws(()=>origins.attach('b',copy,[{...a}]));
  assert.throws(()=>fixture().origins.owner(a));
  assert.deepEqual(origins.members(a,'a',file),[a]);
});
test('equal offsets across files can transfer once without disclosing future choices',()=>{
  const {open,selected,record}=fixture();
  const {frames,pending}=open();
  const batch=structuredClone(frames,{transfer:frames.map(f=>f.buffer)});
  assert(frames.every(f=>f.table.buffer.detached));
  validate(batch);
  assert.deepEqual(batch.map(f=>f.file),['a','b','c']);
  assert.deepEqual(selected,[[0,'a',0],[0,'a',4]]);
  assert.throws(()=>open());
  assert.throws(()=>record.accept(pending,{authority:1,offsets:[0,4]},4));
  record.accept(pending,{authority:0,offsets:[0,4]},4);
  assert.throws(()=>record.accept(null,{authority:1,offsets:[8]},4));
  record.accept(null,{authority:1,offsets:[4]},4);
  assert.deepEqual(selected.at(-1),[1,'b',4]);
});
test('worker binds per-file boundaries and checks overlap within each source',()=>{
  for(const change of [{file:'a'},{extent:7},{file:''},{extent:Infinity}]){
    const {frames}=fixture().open();
    Object.assign(frames[1],change);
    assert.throws(()=>validate(frames));
    if(Number.isFinite(frames[1].extent)){
      frames[0].binding=address(descriptor('a',[0,4],frames));
      assert.throws(()=>validate(frames));
    }
  }
});
test('a sibling dictionary from another file or with altered bytes cannot settle',()=>{
  for(const mutate of [f=>{f.table[0]++;},f=>{f.file='other';}]){
    const {frames:[first,second]}=fixture().open();
    const catalog=resolver({prefix:'',width:1,bytes:6},()=>()=>{});
    catalog.open(first,first.file,0,4);
    mutate(second);
    assert.throws(()=>catalog.open(second,second.file,0,4),/Unbound/);
    assert.equal(catalog.stats.dictionaryTransfers,1);
  }
});
