import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';
import {address} from '../src/prism/admission.mjs';
import {projectionMapping} from '../src/prism/projection-mapping.mjs';
import {identity} from '../src/prism/intent.mjs';
import {contractRows,encodedArithmetic} from '../src/prism/transition.mjs';
import {operands} from '../src/prism/operand-proofs.mjs';
import {reductionIdentity} from '../src/prism/contractions.mjs';
import report from '../prism/rank-projection.json' with {type:'json'};
import reference from '../prism/orientation-costs.json' with {type:'json'};
import binding from '../prism/text-binding.json' with {type:'json'};

const load=name=>readFileSync('dist/'+name+'-graph.wasm');
const module=name=>new WebAssembly.Instance(new WebAssembly.Module(load(name))).exports;
const formats=operands.views[operands.images[kappa(load('compiled'))].format];
const candidates=Object.entries(formats).filter(([tag,view])=>module('ranked').rank_stride(+tag,view.lanes));
test('the text program binds its signed projection and the independent real-weight comparison',()=>{
  assert.equal(binding.wasm,kappa(load('ranked')));
  assert.equal(report.reductionIdentity,reductionIdentity);
  assert.equal(binding.ranksProof,identity(report));
  for(const {guest,name,bytes} of report.guests){
    assert.equal(guest,kappa(load(name)));
    assert.equal(bytes,load(name).length);
  }
  assert.equal(report.guests[0].guest,reference.guests[0].guest);
  for(const k of ['fixture','operands'])assert.equal(report[k],reference[k]);
  assert.equal(report.measurements.length,reference.measurements.length);
  for(const [j,{passes,...data}] of report.measurements.entries()){
    const {passes:prior,...expected}=reference.measurements[j];
    assert.deepEqual(data,expected);
    assert.deepEqual(passes.map(p=>p.name),['encoded','direct','publish','read','changed']);
    assert.ok(passes.every(p=>Number.isFinite(p.micros)&&p.micros>0));
  }
  assert.equal(candidates.length,2);
});

function example(tag,{lanes,bytes},rows,units){
  const shape=[lanes*2,rows,units];
  const data=Uint8Array.from({length:bytes*rows*units*2},(_,i)=>i*(i+1)+Math.floor(i/bytes));
  for(let i=0;i<data.length;i+=bytes){
    data[i]=0;data[i+1]=i%(2*bytes)?0xbc:0x38;
  }
  return Object.freeze({format:+tag,shape:Object.freeze(shape),bytes:data.length,address:kappa(data),
    read:(offset,length)=>data.subarray(offset,offset+length)});
}

// Supply elapsed times at the actual guest call boundaries so that the
// tests exercise decisions independently of timer resolution and CPU load.
for(const [tag,view] of candidates)test('signed reuse, retirement and refusal for grid '+tag,t=>{
  const w=example(tag,view,17,2),x=new Float32Array(w.shape[0]),ids=Uint32Array.of(0);
  const direct=module('compiled'),api=module('ranked');
  let time=0;
  t.mock.method(performance,'now',()=>time);
  const baseline=contractRows(direct,direct.memory.buffer.byteLength,encodedArithmetic);
  const buildCost=12;
  const guest={...api,
    project_into(...args){time+=10;api.project_into(...args);},
    rank_into(...args){time+=args[2]?buildCost:1;api.rank_into(...args);}
  };
  const run=capacity=>contractRows(guest,capacity,encodedArithmetic);
  const dot=run(api.memory.buffer.byteLength);
  function advance(i){
    for(let j=0;j<x.length;j++)x[j]=Math.sin(i*j)+Math.cos(i+j);
    const expected=baseline(w,x,ids),result=dot(w,x,ids);
    assert.deepEqual(result,expected);
  }
  advance(0);
  assert.equal(dot.stats().rank.probes,0);
  advance(1);
  assert.equal(dot.stats().rank.probes,1);
  assert.equal(dot.stats().rank.liveBytes,0);
  advance(2);
  const held=dot.stats();
  assert.equal(held.rank.published,1);
  assert.equal(held.rank.liveBytes,api.rank_stride(+tag,w.shape[0])*w.shape[1]);
  assert.equal(held.mapping.resident,held.rank.liveBytes);
  assert.equal(held.rank.sourceBytesReleased,w.bytes/w.shape[2]);
  advance(3);
  assert.equal(dot.stats().rank.reads,1);
  assert.equal(dot.stats().reads,1);
  dot.resize(0);
  assert.equal(dot.stats().mapping.resident,0);
  assert.equal(dot.stats().rank.liveBytes,0);
  const capacity=w.bytes/w.shape[2]+api.input_bytes(+tag,w.shape[0])+x.byteLength+2*Float32Array.BYTES_PER_ELEMENT;
  dot.resize(capacity);
  advance(4);
  assert.equal(dot.stats().reads,2);
  assert.ok(dot.stats().rank.declined);
  assert.ok(dot.stats().poolLiveBytes<=capacity);
  dot.close();
  assert.equal(dot.stats().poolLiveBytes,0);
  assert.equal(dot.stats().rank.claimedBytes,dot.stats().rank.releasedBytes);
  baseline.close();
});

test('the guest rejects aliased or misaligned mutable views and incomplete capabilities',()=>{
  const api=module('ranked'),start=api.__heap_base.value,[[tag,{lanes}]]=candidates;
  const bytes=api.rank_stride(+tag,lanes),input=start+bytes,out=input+api.input_bytes(+tag,lanes);
  assert.equal(api.rank_stride(+tag,lanes-1),0);
  assert.throws(()=>api.rank_into(+tag,lanes,start,start,1,input,out),WebAssembly.RuntimeError);
  assert.throws(()=>api.rank_into(+tag,lanes,0,start,1,input,out+1),WebAssembly.RuntimeError);
  assert.throws(()=>contractRows({...api,rank_into:undefined},api.memory.buffer.byteLength,encodedArithmetic),/Incomplete/);
});

test('every eligible expert is verified in both activation trials',()=>{
  const read=name=>JSON.parse(readFileSync('prism/'+name+'.json'));
  const report=read('rank-coverage'),trunk=read('trunk'),catalog=read('experts'),manifest=read('qwen');
  assert.equal(report.root,manifest.root);
  assert.equal(report.operands,trunk.operands);
  assert.equal(report.definitions,identity(candidates));
  assert.equal(report.driver,kappa(readFileSync('tools/verify-ranked.mjs')));
  assert.equal(report.reference,kappa(load('compiled')));
  assert.equal(report.program,binding.wasm);
  const {h,ff,expert}=trunk.parameters;
  const eligible=new Map();
  for(const [i,shard] of catalog.shards.entries()){
    for(const {start,stride} of shard.entries){
      const view=candidates.find(([,v])=>h*ff/v.lanes*v.bytes===stride);
      if(!view)continue;
      const key=address({sha256:manifest.shards[i].sha256,offset:start,bytes:stride*expert});
      eligible.set(key,+view[0]);
    }
  }
  assert.equal(report.records.length,eligible.size);
  for(const r of report.records){
    assert.equal(eligible.get(r.address),r.format);
    assert.ok(eligible.delete(r.address));
    assert.equal(r.width*r.rows,h*ff);
    assert.equal(r.units,expert);
    assert.equal(r.bytes,r.rows*r.width*r.units/formats[r.format].lanes*formats[r.format].bytes);
    assert.match(r.outputs,/^[0-9a-f]{64}$/);
  }
  assert.equal(eligible.size,0);
  assert.equal(report.transportBytes,report.records.reduce((s,r)=>s+r.bytes,report.authenticationBytes));
});

test('a mapping extension is priced only when crossing the actual resident bound',t=>{
  const memory={buffer:{byteLength:0}};
  let time=0;
  t.mock.method(performance,'now',()=>time);
  const mapping=projectionMapping({memory,unit:1,grow:n=>{time+=3;memory.buffer.byteLength+=n;}});
  assert.equal(mapping.growthPrice(1),null);
  mapping.extend(40);
  assert.equal(mapping.growthPrice(40),0);
  assert.equal(mapping.growthPrice(41),3000);
});

test('interrupted publication cannot retire its source or leave an active rank lease',t=>{
  const [[tag,view]]=candidates;
  const w=example(tag,view,7,1),x=new Float32Array(w.shape[0]),ids=Uint32Array.of(0);
  let time=0;
  t.mock.method(performance,'now',()=>time);
  const api=module('ranked');
  const dot=contractRows({...api,project_into(...args){time+=2;api.project_into(...args);},
    rank_into(){throw Error('interrupted conversion');}},api.memory.buffer.byteLength,encodedArithmetic);
  dot(w,x,ids);
  assert.throws(()=>dot(w,x,ids),/interrupted conversion/);
  assert.equal(dot.stats().rank.liveBytes,0);
  assert.equal(dot.stats().mapping.resident,w.bytes);
  assert.equal(dot.stats().reads,1);
  dot.close();
  assert.equal(dot.stats().poolLiveBytes,0);
});
