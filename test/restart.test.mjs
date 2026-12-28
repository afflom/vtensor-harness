import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {museDecoder} from '../src/prism/decoders.mjs';
import {bindTransition,contractRows} from '../src/prism/transition.mjs';

const module=new WebAssembly.Module(readFileSync('dist/decoder.wasm'));
function open(window){
  const desc=museDecoder();
  const config={h:2,ff:2,d:2,heads:1,groups:1,k:2,q:2,epsilon:1e-5,postEpsilon:1e-8,
    queryScale:1,theta:1,initial:[null,null],window};
  const weights=new Map(desc.program.ports.map(p=>{
    const shape=p.axes.map(()=>2);
    const data=shape.length===1?new Float32Array(2):Float32Array.of(1,0,0,1);
    return [p.role,{shape,format:0,bytes:data.byteLength,address:identity({shape,values:[...data]}),
      read:(offset,n)=>new Uint8Array(data.buffer,offset,n)}];
  }));
  const wasm=new WebAssembly.Instance(module).exports;
  return bindTransition(desc,config,weights).probe(contractRows(wasm,wasm.memory.buffer.byteLength));
}
function store(){
  const controller=new AbortController(),data=new Map(),roots=new Set();
  const lease=Object.freeze({signal:controller.signal,scope:'test',capacity:process.availableMemory(),
    authorize:({action,subject})=>action==='retain'||roots.has(subject),
    put:(k,v)=>{if(data.has(k))return false;data.set(k,v);return true;},get:k=>data.get(k)});
  return {lease,controller,data,roots};
}
const a=Float32Array.of(1,2),b=Float32Array.of(-2,1),c=Float32Array.of(3,4);
test('retained state survives provider disposal, with zero prefix work and independent authorization',()=>{
  const {lease,controller,roots}=store(),run=open(null);
  const first=run(a),second=run(b,first.successor);
  const saved=run.retain(second.successor,lease),expected=run(c,second.successor);
  assert.equal(run.retain(second.successor,lease).costs.writtenBytes,0);
  run.close();
  const step=open(null);
  assert.throws(()=>step.restore(saved.address,lease),/Unauthorized/);
  roots.add(saved.address);
  assert.throws(()=>step.restore(saved.address,{...lease,scope:'elsewhere'}),/extent/);
  assert.throws(()=>step.restore(saved.address,{...lease,capacity:0}),/capacity/);
  assert.throws(()=>open(2).restore(saved.address,lease),/extent/);
  assert.throws(()=>step(c,second.successor),/predecessor/);
  const restored=step.restore(saved.address,lease);
  assert.equal(step.stats().products,0);
  assert.equal(step.stats().reads,0);
  assert.deepEqual(restored.output,second.output);
  assert.deepEqual(restored.successor,second.successor);
  assert.equal(step.restore(saved.address,lease).resident,true);
  restored.output.fill(0);
  assert.deepEqual(step.restore(saved.address,lease).output,second.output);
  const continued=step(c,restored.successor);
  assert.deepEqual(continued,expected);
  roots.clear();
  assert.throws(()=>step.restore(saved.address,lease),/Revoked/);
  assert.throws(()=>step(a,continued.successor),/Revoked/);
  roots.add(saved.address);
  controller.abort();
  assert.throws(()=>step(c,restored.successor),/Revoked/);
  step.close();
});

test('only equal full future state shares arithmetic while retaining different causal keys',()=>{
  const {lease}=store(),run=open(1);
  const left=run(a),right=run(b);
  const x=run(c,left.successor),y=run(c,right.successor);
  const u=run.retain(x.successor,lease),v=run.retain(y.successor,lease);
  assert.notEqual(u.address,v.address);
  assert.equal(u.equivalent,v.equivalent);
  const m=run(b,x.successor),before=run.stats().products,n=run(b,y.successor);
  assert.equal(run.stats().products,before);
  assert.equal(run.stats().equivalentHits,1);
  assert.notEqual(m.successor.key,n.successor.key);
  assert.deepEqual(m.output,n.output);
  const control=open(1);
  assert.deepEqual(n,control(b,control(c,control(b).successor).successor));
  const full=open(null);
  const p=full(c,full(a).successor),q=full(c,full(b).successor);
  assert.notEqual(full.retain(p.successor,lease).equivalent,full.retain(q.successor,lease).equivalent);
  full(b,p.successor);full(b,q.successor);
  assert.equal(full.stats().equivalentHits,0);
});

test('mutated payloads, missing pages and revoked mid-read leases cannot publish partial state',()=>{
  const {lease,data,roots,controller}=store();
  const run=open(2),pin=run.retain(run(a).successor,lease);
  roots.add(pin.address);
  run.close();
  const next=open(2);
  for(const [k,v] of [...data]){
    data.delete(k);
    assert.throws(()=>next.restore(pin.address,lease),/extent/);
    const bad=v.slice();bad[0]^=1;data.set(k,bad);
    assert.throws(()=>next.restore(pin.address,lease),/extent/);
    data.set(k,v);
  }
  const changed={...lease,get:k=>{controller.abort();return data.get(k);}};
  assert.throws(()=>next.restore(pin.address,changed),/Revoked/);
  assert.equal(next.stats().restores,0);
});
test('measured schedules compete for the same result without replacing a failed plan',()=>{
  const {lease,roots,data}=store();
  const first=open(2),start=first(a);
  const pin=first.retain(start.successor,lease);
  roots.add(pin.address);
  const subject=start.successor.key,capacity=lease.capacity;
  const task=(id,micros)=>({id,kind:id,lanes:[id],requires:[],micros,transportBytes:0});
  const evaluate={subject,activation:a,capacity,schedule:{resources:{compute:0},
    tasks:[task('compute',14)],reservations:[]}};
  const restore={subject,lease,address:pin.address,schedule:{resources:{read:0,verify:0},
    tasks:[task('read',8),task('verify',11)],reservations:[]}};
  const run=open(2);
  const chosen=run.resolve(subject,[evaluate,restore]);
  assert.equal(chosen.schedule.micros,11);
  assert.equal(run.stats().products,0);
  assert.deepEqual(chosen.successor,start.successor);
  const later=open(2);
  const serial=structuredClone(restore.schedule);
  serial.tasks[1].requires.push('read');
  assert.equal(later.resolve(subject,[{...restore,schedule:serial},evaluate]).schedule.micros,14);
  assert.ok(later.stats().products>0);
  const revoked={...restore,lease:{...lease,authorize:()=>false}};
  assert.throws(()=>run.resolve(subject,[revoked]),/No admissible/);
  const damaged=open(2);
  data.delete(pin.address);
  assert.throws(()=>damaged.resolve(subject,[evaluate,restore]),/extent/);
  assert.equal(damaged.stats().products,0);
});
