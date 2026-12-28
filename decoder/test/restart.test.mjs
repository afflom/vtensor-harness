import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extentFile} from '../src/prism/extent-file.mjs';
import {identity} from '../src/prism/intent.mjs';
import {museDecoder,arithmetic} from '../src/prism/decoders.mjs';
import {bindTransition,contractRows,rowProvider} from '../src/prism/transition.mjs';

const module=new WebAssembly.Module(readFileSync('dist/decoder.wasm'));
function open(window,provider,observe){
  const desc=museDecoder();
  const config={h:2,ff:2,d:2,heads:1,groups:1,k:2,q:2,epsilon:1e-5,postEpsilon:1e-8,
    queryScale:1,theta:1,initial:[null,null],window};
  const weights=new Map(desc.program.ports.map(p=>{
    const shape=p.axes.map(()=>2);
    const data=shape.length===1?new Float32Array(2):Float32Array.of(1,0,0,1);
    return [p.role,{shape,format:0,bytes:data.byteLength,address:identity({shape,values:[...data]}),
      read:(offset,n)=>new Uint8Array(data.buffer,offset,n)}];
  }));
  if(!provider){
    const wasm=new WebAssembly.Instance(module).exports;
    provider=contractRows(wasm,wasm.memory.buffer.byteLength);
  }
  return bindTransition(desc,config,weights).probe(provider,observe);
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
  const resident={subject,handle:chosen.successor,schedule:restore.schedule,capacity};
  roots.clear();
  assert.throws(()=>run.resolve(subject,[resident]),/No admissible/);
  assert.equal(run.resolve(subject,[resident,evaluate]).schedule.micros,14);
  roots.add(pin.address);
  const readOnly={...restore,lease:{...lease,authorize:r=>r.action==='restore'}};
  assert.throws(()=>run.resolve(subject,[readOnly]),/No admissible/);
  const damaged=open(2);
  data.delete(pin.address);
  assert.throws(()=>damaged.resolve(subject,[evaluate,restore]),/extent/);
  assert.equal(damaged.stats().products,0);
});
test('verified branches survive restore and publication extends only the new path',()=>{
  const {lease,roots,data}=store(),run=open(null);
  const first=run(a),second=run(b,first.successor);
  const prefix=run.retain(second.successor,lease);
  roots.add(prefix.address);
  const saved=new Set(data.keys());
  run.close();
  const next=open(null),puts=[];
  const grant=Object.freeze({...lease,put:(k,v)=>{puts.push(k);return lease.put(k,v);}});
  const restored=next.restore(prefix.address,grant);
  const again=next.retain(restored.successor,grant);
  assert.equal(again.address,prefix.address);
  assert.equal(again.costs.verifyMicros,0);
  assert.equal(again.costs.linked,1);
  assert.deepEqual(puts,[]);
  const third=next(c,restored.successor);
  const extended=next.retain(third.successor,grant);
  assert.ok(extended.costs.linked>0);
  assert.ok(puts.length>0&&puts.every(k=>!saved.has(k)));
  const control=store();
  const separate=next.retain(third.successor,control.lease);
  assert.equal(separate.address,extended.address);
  assert.equal(separate.costs.linked,0);
  assert.ok(separate.costs.writtenBytes>extended.costs.writtenBytes);
  for(const s of [control,{lease,roots}]){
    s.roots.add(extended.address);
    const resumed=open(null),row=resumed.restore(extended.address,s.lease);
    assert.equal(resumed.stats().products,0);
    assert.deepEqual(resumed(a,row.successor),next(a,third.successor));
  }
  roots.clear();
  assert.throws(()=>next.retain(third.successor,grant),/Revoked/);
});
test('failed publication cannot expose stale links on the next attempt',()=>{
  const {lease,data,roots}=store();
  const run=open(null),x=run(b);
  let fail=true;
  const grant={...lease,flush:()=>{if(fail){data.clear();throw Error('aborted publication');}}};
  assert.throws(()=>run.retain(x.successor,grant),/aborted/);
  fail=false;
  const receipt=run.retain(x.successor,grant);
  assert.equal(receipt.costs.linked,0);
  roots.add(receipt.address);
  assert.deepEqual(open(null).restore(receipt.address,grant).output,x.output);
  grant.scope='different';
  assert.throws(()=>run.retain(x.successor,grant),/extent/);
});
test('an exclusive extent file transfers numerical state across handle and provider closure',()=>{
  let file=new Uint8Array(),written=0,reads=0;
  const backing={
    getSize:()=>file.length,
    read(dst,{at}){
      const n=Math.min(dst.length,file.length-at,Uint32Array.BYTES_PER_ELEMENT);
      dst.set(file.subarray(at,at+n));
      reads+=n;
      return n;
    },
    write(src,{at}){
      const n=Math.min(src.length,Uint32Array.BYTES_PER_ELEMENT);
      const next=new Uint8Array(at+n);
      next.set(file);
      next.set(src.subarray(0,n),at);
      file=next;
      written+=n;
      return n;
    },
    close(){},flush(){}
  };
  const {lease,roots}=store();
  const first=extentFile(backing,lease),run=open(null);
  const start=run(a),pin=run.retain(start.successor,first.lease);
  const control=run(c,start.successor);
  roots.add(pin.address);
  first.close();
  assert.throws(()=>run.retain(start.successor,first.lease),/Revoked/);
  run.close();
  const size=written;
  const next=extentFile(backing,lease);
  assert.ok(reads<file.length);
  const step=open(null),loaded=step.restore(pin.address,next.lease);
  assert.equal(step.stats().products,0);
  assert.deepEqual(step(c,loaded.successor),control);
  assert.equal(written,size);
  next.close();
  assert.throws(()=>step(c,loaded.successor),/Revoked/);
  file[file.length-1]^=1;
  const changed=extentFile(backing,lease);
  assert.throws(()=>open(null).restore(pin.address,changed.lease),/extent/);
  changed.close();
  file=file.slice(0,-1);
  assert.throws(()=>extentFile(backing,lease),/Invalid continuation file/);
});

test('causal branches keep just their distinct KV leaves and live readouts',()=>{
  const run=open(null),word=a.byteLength;
  const x=run(a),left=run(b,x.successor),right=run(c,x.successor);
  assert.equal(run.stats().payloads.live,3*(word+word+word));
  run.release(x.successor);
  assert.equal(run.stats().payloads.live,8*word);
  run.release(left.successor);
  assert.equal(run.stats().payloads.live,5*word);
  const last=run(b,right.successor);
  assert.equal(run.stats().payloads.live,8*word);
  run.release(right.successor);
  assert.equal(run.stats().payloads.live,7*word);
  run.release(last.successor);
  const {live,nodes,acquired,retired}=run.stats().payloads;
  assert.equal(live+nodes,0);
  assert.equal(acquired,retired);
  run.close();
});

test('a grant spans KV history beyond a single projection mapping and bounds the complete live set',()=>{
  const wasm=new WebAssembly.Instance(module).exports;
  const {memory,__heap_base,row_bytes,project}=wasm;
  const word=Float32Array.BYTES_PER_ELEMENT,heap=__heap_base.value;
  const addressable=32*word,capacity=16*addressable;
  // Use the same ordered WASM executable with a smaller logical mapping.
  const provider=rowProvider({memory,heap,addressable,contraction:arithmetic,
    grow:()=>{throw Error('Out of mapping');},layout(format,width){
      return {codec:arithmetic,stride:row_bytes(format,width),input:width*word,output:word,alignment:word,
        weightAlignment:1,maxSpan:addressable,
        encode(start,x){new Float32Array(memory.buffer,start,width).set(x);},
        contract(at,n,start,y,index){
          const result=project(at,format,width,n,start);
          assert.ok(result+word*n<=heap+addressable);
          y.set(new Float32Array(memory.buffer,result,n),index);
        }};
    }},capacity);
  const run=open(null,provider),control=open(null);
  const inputs=Array.from({length:25},(_,i)=>i%2?a:b);
  const previous=run.prefill(inputs);
  assert.deepEqual(previous,control.prefill(inputs));
  const {payloads,poolCapacityBytes,poolPeakBytes}=run.stats();
  assert.equal(payloads.live,(2*inputs.length+1)*a.byteLength);
  assert.ok(payloads.live>addressable&&poolPeakBytes<=capacity);
  assert.equal(poolCapacityBytes,capacity);
  assert.throws(()=>provider.resize(capacity+1),/grant/);
  assert.throws(()=>provider.resize(payloads.live-1),/residency/);
  provider.resize(payloads.live);
  assert.throws(()=>run(c,previous.successor),/residency/);
  assert.equal(run.stats().payloads.live,payloads.live);
  provider.resize(capacity);
  const last=run(c,previous.successor);
  assert.deepEqual(last,control(c,control.prefill(inputs).successor));
  run.close();control.close();
  assert.equal(provider.stats().poolLiveBytes,0);
});

test('sliding attention releases expired KV rows across prefill and failed observations',()=>{
  const window=3;
  let interrupt=false;
  const run=open(window,undefined,label=>{
    if(interrupt&&label==='attention')throw Error('Observation cancelled');
  });
  const end=run.prefill(Array.from({length:100},(_,i)=>i%2?b:c));
  const expected=(2*window+1)*a.byteLength;
  assert.equal(run.stats().payloads.live,expected);
  // The incoming frame overlaps only the older KV row. An observed
  // prefix value can be delivered without retaining it as a payload.
  assert.equal(run.stats().payloads.peak,expected+2*a.byteLength);
  interrupt=true;
  assert.throws(()=>run(a,end.successor),/cancelled/);
  assert.equal(run.stats().payloads.live,expected);
  run.release(end.successor);
  assert.equal(run.stats().payloads.nodes,0);
  run.close();
});

test('two trusted roots borrow only verified payloads under the same live lease',()=>{
  const {lease,roots}=store(),source=open(null);
  const prior=source(a),x=source(b,prior.successor);
  const first=source.retain(prior.successor,lease),second=source.retain(x.successor,lease);
  source.close();
  roots.add(first.address);
  const run=open(null),left=run.restore(first.address,lease);
  const before=run.stats().payloads.live;
  assert.throws(()=>run.restore(second.address,lease),/Unauthorized/);
  roots.add(second.address);
  const right=run.restore(second.address,lease);
  assert.ok(right.costs.reusedBytes>0);
  assert.equal(right.costs.reusedBytes,run.stats().payloads.avoided);
  assert.equal(run.stats().payloads.live,before+right.payload-right.costs.reusedBytes);
  const independent=run.restore(second.address,Object.freeze({...lease}));
  assert.equal(independent.costs.reusedBytes,0);
  assert.equal(independent.costs.readBytes,right.costs.readBytes+right.costs.reusedBytes);
  run.release(independent.successor);
  roots.delete(first.address);
  assert.throws(()=>run(c,left.successor),/Revoked/);
  run.release(left.successor);
  assert.equal(run.stats().payloads.live,right.payload);
  assert.deepEqual(right.output,x.output);
  run.release(right.successor);
  assert.equal(run.stats().payloads.nodes,0);
  assert.equal(run.restore(second.address,lease).costs.reusedBytes,0);
  run.close();
});

test('restore rejects a smaller physical grant before reading the oversized leaf and unwinds every charge',()=>{
  const {lease,roots}=store(),src=open(null);
  const pin=src.retain(src.prefill([a,b,c]).successor,lease);
  src.close();
  roots.add(pin.address);
  const wasm=new WebAssembly.Instance(module).exports;
  const provider=contractRows(wasm,a.byteLength);
  const dest=open(null,provider);
  let reads=0;
  const grant={...lease,get:(k,n)=>{if(n!==undefined)reads++;return lease.get(k,n);}};
  assert.throws(()=>dest.restore(pin.address,grant),/residency/);
  assert.equal(reads,1);
  assert.equal(dest.stats().payloads.nodes+provider.stats().poolLiveBytes,0);
  assert.equal(dest.stats().restores,0);
  dest.close();
});

test('failed ingress after borrowing live extents cannot leak or retire the earlier root',()=>{
  const {lease,roots,data}=store(),source=open(null);
  const first=source(a),next=source(b,first.successor);
  const start=source.retain(first.successor,lease),end=source.retain(next.successor,lease);
  source.close();
  roots.add(start.address);roots.add(end.address);
  const worker=open(null),left=worker.restore(start.address,lease);
  const before=worker.stats().payloads;
  const [,readout]=JSON.parse(new TextDecoder().decode(data.get(end.address))).output;
  const valid=data.get(readout);
  data.delete(readout);
  assert.throws(()=>worker.restore(end.address,lease),/extent/);
  const after=worker.stats().payloads;
  assert.ok(after.borrowed>before.borrowed);
  assert.equal(after.live,before.live);
  assert.equal(after.nodes,before.nodes);
  assert.equal(worker.stats().restores,1);
  data.set(readout,valid);
  const right=worker.restore(end.address,lease);
  assert.ok(right.costs.reusedBytes>0);
  assert.deepEqual(worker(b,left.successor).output,right.output);
  worker.close();
  assert.equal(worker.stats().payloads.nodes+worker.stats().poolLiveBytes,0);
});
