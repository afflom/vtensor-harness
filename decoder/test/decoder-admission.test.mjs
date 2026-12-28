import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync,cpSync,appendFileSync,symlinkSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {decoderRuntime} from '../tools/decoder-runtime.mjs';
import sources from '../prism/decoder-runtime.json' with {type:'json'};
import {runtime} from '../src/prism/decoder-admission.mjs';
import {executionFamily,bindTransition,compose,encodedArithmetic,returnedObservations,observations} from '../src/prism/transition.mjs';
import {museDecoder,arithmetic} from '../src/prism/decoders.mjs';
import {nonlinearLaws,activationLaws} from '../src/prism/activation-graph.mjs';
import {identity} from '../src/prism/intent.mjs';
import {kappa} from '../node_modules/prism-code/src/blake3.mjs';

const code=name=>readFileSync('dist/'+name+'.wasm');
const a=Float32Array.of(1,-2),b=Float32Array.of(3,4);
function stage(window,profile=arithmetic,laws=null){
  const desc=museDecoder().specialize(profile,laws);
  const config={h:2,ff:2,d:2,heads:1,groups:1,k:2,q:2,epsilon:1e-5,postEpsilon:1e-8,
    queryScale:1,theta:1,initial:[null,null],window};
  const weights=new Map(desc.program.ports.map(p=>{
    const shape=p.axes.map(()=>2);
    const x=shape.length===1?new Float32Array(2):Float32Array.of(1,0,0,1);
    return [p.role,{shape,format:0,bytes:x.byteLength,address:kappa(new Uint8Array(x.buffer)),
      read:(at,n)=>new Uint8Array(x.buffer,at,n)}];
  }));
  return bindTransition(desc,config,weights);
}
function grant(family,name='decoder',activation){
  const module=code(name),provider=family.describe(module,activation);
  const authority=new Map(family.requirements.map(r=>[r.key,identity({test:provider,obligation:r})]));
  const evidence=Array.from(authority,([requirement,receipt])=>({requirement,receipt}));
  const verify=(p,r,t)=>p===provider&&authority.get(r.key)===t;
  const capacity=process.availableMemory();
  return {candidate:{module,activation,provider,capacity,evidence},verify};
}
test('boundary demand crosses dense layers, survives a borrowed predecessor and never exposes internal frames',()=>{
  const graph=compose([stage(2),stage(null)]);
  const family=executionFamily([graph]);
  const {candidate,verify}=grant(family);
  const host=family.session(candidate,verify,new AbortController().signal);
  const visits=[],all=[];
  const sliced=host.start(graph,returnedObservations(['attention'],(_,x,i)=>visits.push([i,[...x]])));
  const full=host.start(graph,observations(['attention'],(_,x,i)=>all.push([i,[...x]])));
  const start=sliced(a);
  const prompt=[a,b,b,a,b];
  const x=sliced.prefill(prompt);
  assert.equal(sliced(a).successor,start.successor);
  assert.equal(sliced.stats().prefixPositions,prompt.length-2);
  const y=full.prefill(prompt);
  assert.deepEqual(x,y);
  assert.equal(all.length,2*prompt.length);
  assert.deepEqual(visits,[...all.slice(0,2),...all.slice(-2)]);
  assert.deepEqual(sliced.prefill([a,b],x.successor),full.prefill([a,b],y.successor));
  const before=host.stats().rows.payloads.live;
  function* broken(){yield b;yield a;throw Error('Interrupted source');}
  assert.throws(()=>sliced.prefill(broken(),start.successor),/Interrupted/);
  assert.equal(host.stats().rows.payloads.live,before);
  assert.throws(()=>sliced.prefill([]),/Empty/);
  assert.deepEqual(sliced(b,start.successor),full(b,full(a).successor));
  host.close();
  assert.equal(host.stats().rows.poolLiveBytes,0);
});

test('the union is independent of traversal, preserves binding authority and checks each obligation once',()=>{
  const x=stage(2),y=stage(3),z=compose([x,x]);
  const family=executionFamily([x,y,z]);
  const other=executionFamily([z,y,x]);
  assert.equal(other.subject,family.subject);
  assert.deepEqual(family.requirements,other.requirements);
  assert.equal(family.count,x.requirements.length*4);
  assert.equal(family.distinct,x.requirements.length);
  assert.equal(family.bindings.length,3);
  assert.equal(family.requirements.length,family.distinct+family.bindings.length);
  const {candidate,verify}=grant(family);
  assert.equal(candidate.provider,executionFamily([x]).describe(candidate.module));
  const parent=new AbortController();
  const open=(c,v=verify)=>family.session(c,v,parent.signal);
  for(const kind of ['binding','index','representation','execution','mathematical']){
    const absent=family.requirements.find(r=>r.relation===kind).key;
    const evidence=candidate.evidence.filter(e=>e.requirement!==absent);
    assert.throws(()=>open({...candidate,evidence}),/Unverified/);
  }
  assert.throws(()=>open({...candidate,evidence:candidate.evidence.concat(candidate.evidence[0])}),/Unverified/);
  assert.throws(()=>open({...candidate,module:code('direct-graph')}),/Unverified/);
  assert.throws(()=>open(candidate,()=>false),/Unverified/);
  const checks=new Set();
  const host=open(candidate,(p,r,t)=>{
    assert.ok(!checks.has(r.key));
    checks.add(r.key);
    return verify(p,r,t);
  });
  assert.equal(checks.size,family.requirements.length);
  assert.throws(()=>host.start(stage(2)),/unbound/);
  assert.throws(()=>host.start({...x}),/unbound/);
  const left=host.start(x),pair=host.start(z),right=host.start(y);
  const first=left(a),reads=host.stats().rows.reads;
  assert.deepEqual(right(a).output,first.output);
  assert.deepEqual(pair(a).output,host.start(x)(first.output).output);
  assert.equal(host.stats().rows.reads,reads);
  assert.throws(()=>right(b,first.successor),/predecessor/);
  assert.equal(checks.size,family.requirements.length);
  parent.abort();
  assert.equal(host.stats().rows.poolLiveBytes+host.stats().clients,0);
  assert.throws(()=>left(a),/Inactive/);
  assert.throws(()=>open(candidate),/Unverified/);
});

test('individual leases release their state while other clients retain their live realization',()=>{
  const x=stage(2);
  const family=executionFamily([x]),{candidate,verify}=grant(family);
  const parent=new AbortController(),child=new AbortController();
  const host=family.session(candidate,verify,parent.signal);
  const left=host.start(x,undefined,child.signal),right=host.start(x);
  const first=right(b);
  const live=host.stats().rows.payloads.live;
  left(a);
  assert.equal(host.stats().rows.payloads.live,2*live);
  child.abort();
  assert.throws(()=>left(b),/Inactive/);
  assert.equal(host.stats().clients,1);
  assert.equal(host.stats().rows.payloads.live,live);
  const expected=right(a,first.successor);
  right.close();
  assert.equal(host.stats().rows.payloads.live,0);
  const again=host.start(x);
  const before=host.stats().rows.reads;
  assert.deepEqual(again(a,again(b).successor),expected);
  assert.equal(host.stats().rows.reads,before);
  host.close();
  assert.equal(host.stats().rows.poolLiveBytes,0);
  assert.throws(()=>host.start(x),/Inactive/);
});

test('an observer cannot alias another active workspace or publish through a revoked host',()=>{
  const x=stage(2),family=executionFamily([x]),{candidate,verify}=grant(family);
  const controller=new AbortController();
  const host=family.session(candidate,verify,controller.signal);
  const other=host.start(x);
  let count=0;
  const left=host.start(x,()=>{
    if(count++)return;
    assert.throws(()=>other(a),/occupied/);
    assert.throws(()=>host.start(x),/occupied/);
  });
  assert.deepEqual(left(a),other(a));
  left.close();
  const observed=host.start(x,label=>{
    if(label==='attention')controller.abort();
  });
  assert.throws(()=>observed(a),/Revoked/);
  assert.equal(host.stats().clients,0);
  assert.equal(host.stats().rows.poolLiveBytes,0);
});

test('independent authority, measured resource joins and physical capacity select the realization',()=>{
  const x=stage(2),family=executionFamily([x]),controller=new AbortController();
  const [one,two]=['decoder','direct-graph'].map(name=>grant(family,name));
  const verify=(...args)=>one.verify(...args)||two.verify(...args);
  const plans=[one.candidate,two.candidate];
  const schedule=(parallel,times,bytes=0)=>({
    resources:{read:0,verify:0},
    tasks:times.map((micros,i)=>({id:String(i),lanes:[i&&parallel?'verify':'read'],
      requires:[],kind:i?'verification':'transport',micros,transportBytes:0})),
    reservations:[{from:'0',through:'0',bytes}]
  });
  const open=price=>family.select(plans,verify,price,controller.signal);
  const selected=open(({provider})=>provider===one.candidate.provider?
    schedule(false,[7,7]):schedule(true,[8,11]));
  assert.equal(selected.provider,two.candidate.provider);
  assert.equal(selected.costs.micros,11);
  assert.equal(selected.costs.workMicros,19);
  const constrained=open(({provider,capacity})=>provider===two.candidate.provider?
    schedule(true,[8,11],capacity+1):schedule(false,[7,7]));
  assert.equal(constrained.provider,one.candidate.provider);
  assert.deepEqual(selected.start(x)(a),constrained.start(x)(a));
  assert.throws(()=>open(()=>undefined),/No admissible/);
  assert.throws(()=>family.select(plans,()=>false,()=>assert.fail(),controller.signal),/No admissible/);
  controller.abort();
});

test('mixed domains require their precise activation and projection programs',()=>{
  const x=stage(2,arithmetic,nonlinearLaws),y=stage(3,encodedArithmetic,nonlinearLaws);
  const family=executionFamily([x,y]);
  const {candidate,verify}=grant(family,'direct-graph',code('nonlinear'));
  const c=new AbortController();
  const open=p=>family.session(p,verify,c.signal);
  assert.throws(()=>open({...candidate,activation:code('activation-graph')}),/Unverified/);
  assert.throws(()=>executionFamily([x,stage(2,arithmetic,activationLaws)]),/Conflicting/);
  const host=open(candidate);
  for(const item of [x,y]){
    const run=host.start(item);
    const start=run(a);
    assert.ok(run(b,start.successor).output.every(Number.isFinite));
    run.close();
  }
  c.abort();
  assert.equal(host.stats().rows.poolLiveBytes,0);
});

test('relocation preserves the implementation, a change in an imported interpreter requires new evidence',async()=>{
  const actual=await decoderRuntime('.');
  assert.deepEqual(actual,sources);
  assert.equal(runtime,identity(actual));
  assert.ok(Object.hasOwn(actual,'src/prism/decoder-admission.mjs'));
  assert.ok(Object.hasOwn(actual,'src/prism/attention.mjs'));
  const root=mkdtempSync(join(tmpdir(),'prism-implementation-'));
  try{
    for(const name of ['src','prism'])cpSync(name,join(root,name),{recursive:true});
    symlinkSync(resolve('node_modules'),join(root,'node_modules'),'dir');
    assert.deepEqual(await decoderRuntime(root),actual);
    appendFileSync(join(root,'src/prism/attention.mjs'),'\n// another build\n');
    const edited=await decoderRuntime(root);
    assert.notEqual(identity(edited),runtime);
    assert.deepEqual(Object.keys(edited).filter(k=>edited[k]!==actual[k]),['src/prism/attention.mjs']);
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('comparison evidence cannot create a continuation usable by an authorized session',()=>{
  const x=stage(1),family=executionFamily([x]),{candidate,verify}=grant(family);
  const parent=new AbortController(),extents=new Map();
  const lease={scope:'test',signal:parent.signal,capacity:candidate.capacity,authorize:()=>true,
    get:id=>extents.get(id),put(id,value){extents.set(id,value);return true;}};
  const sample=family.compare(candidate,verify,parent.signal);
  const source=sample.start(x),result=source(a);
  const saved=source.retain(result.successor,lease);
  const active=family.session(candidate,verify,parent.signal);
  const reader=active.start(x);
  assert.throws(()=>reader.restore(saved.address,lease),/extent/);
  assert.equal(reader.stats().products+reader.stats().payloads.live,0);
  const next=reader(a);
  assert.equal(next.successor.key,result.successor.key);
  const genuine=reader.retain(next.successor,lease);
  assert.notEqual(genuine.address,saved.address);
  assert.equal(genuine.equivalent,saved.equivalent);
  const other=active.start(x),restored=other.restore(genuine.address,lease);
  assert.deepEqual(other(b,restored.successor),reader(b,next.successor));
  parent.abort();
  assert.equal(active.stats().rows.poolLiveBytes+sample.stats().rows.poolLiveBytes,0);
});

test('revocation during admission or pricing cannot publish a provider',()=>{
  const family=executionFamily([stage(1)]),{candidate,verify}=grant(family);
  const first=new AbortController(),second=new AbortController();
  assert.throws(()=>family.session(candidate,(...args)=>{
    first.abort();return verify(...args);
  },first.signal),/Unverified/);
  assert.throws(()=>family.select([candidate],verify,()=>{
    second.abort();
  },second.signal),/Unverified/);
});

import {inference} from '../src/prism/inference.mjs';

test('a continuous provider retires the previous frontier and isolates a cancelled client',()=>{
  const graph=stage(2),authority=new AbortController(),files=new AbortController();
  const family=inference([graph],[{signal:files.signal,check(){}}]);
  const {candidate,verify}=grant(family);
  const host=family.session(candidate,verify,authority.signal);
  const signal=new AbortController(),cursor=host.start(graph,undefined,signal.signal);
  const first=cursor.prefill([a,b]);
  const warm=host.stats().rows;
  assert.ok(warm.payloads.live>0);
  for(let i=0;i<80;i++)cursor.advance(i%2?a:b);
  assert.equal(host.stats().rows.payloads.live,warm.payloads.live);
  const other=host.start(graph,undefined,new AbortController().signal);
  signal.abort();
  assert.equal(host.stats().clients,1);
  assert.equal(host.stats().rows.payloads.live,0);
  assert.throws(()=>cursor.advance(a));
  assert.deepEqual(other.prefill([a,b]),first);
  assert.equal(other.stats().hits,0);
  assert.equal(host.stats().rows.reads,warm.reads);
  other.close();
  assert.equal(host.stats().clients,0);
  assert.ok(host.stats().rows.mapping.resident>0);
  files.abort();
  assert.equal(host.stats().rows.poolLiveBytes,0);
  assert.throws(()=>host.start(graph,undefined,authority.signal));
});

test('fully resident projections cannot outlive a revoked or changed immutable source',()=>{
  const graph=stage(2),controller=new AbortController();
  let valid=true;
  const source={signal:controller.signal,check(){if(!valid)throw Error('Changed backing');}};
  const family=inference([graph],[source]);
  const {candidate,verify}=grant(family);
  const host=family.session(candidate,verify,controller.signal);
  assert.throws(()=>host.start(graph),/sequence lifetime/);
  const first=host.start(graph,undefined,controller.signal);
  first.advance(a);
  const before=first.stats();
  const other=host.start(graph,()=>{valid=false;},controller.signal);
  assert.throws(()=>other.advance(a),/Changed backing/);
  assert.equal(other.stats().reads,before.reads);
  assert.ok(other.stats().products>before.products);
  assert.ok(host.signal.aborted&&first.signal.aborted);
  assert.equal(host.stats().clients+host.stats().rows.poolLiveBytes,0);
});

test('stream restoration borrows no causal handles and rechecks authorization before each successor',()=>{
  const graph=stage(2),authority=new AbortController(),backing=new AbortController();
  const family=inference([graph],[{signal:backing.signal,check(){}}]);
  const {candidate,verify}=grant(family);
  const host=family.session(candidate,verify,authority.signal);
  const data=new Map(),roots=new Set();
  const store={signal:authority.signal,scope:'fixture',capacity:candidate.capacity,
    authorize:({action,subject})=>action==='retain'||roots.has(subject),
    get:key=>data.get(key),put(key,bytes){if(data.has(key))return false;data.set(key,bytes);return true;}};
  const first=host.start(graph,undefined,authority.signal);
  const boundary=first.prefill([a,b]);
  const {address}=first.retain(store);
  const expected=first.advance(a);
  first.close();
  const refused=host.start(graph,undefined,authority.signal);
  assert.throws(()=>refused.restore(address,store),/Unauthorized/);
  assert.ok(refused.signal.aborted);
  roots.add(address);
  const next=host.start(graph,undefined,authority.signal);
  const before=host.stats().rows;
  const restored=next.restore(address,store);
  assert.deepEqual(restored.output,boundary.output);
  assert.equal(restored.successor.key,boundary.successor.key);
  assert.notEqual(restored.successor,boundary.successor);
  assert.equal(host.stats().rows.products,before.products);
  assert.deepEqual(next.advance(a),expected);
  roots.clear();
  assert.throws(()=>next.advance(b),/Revoked/);
  assert.equal(host.stats().clients,0);
  assert.equal(host.stats().rows.payloads.live,0);
  host.close();
});

test('a stream resolves a causal key independently of its storage address and honors revocation',()=>{
  const graph=stage(2),controller=new AbortController(),{signal}=controller;
  const family=inference([graph],[{signal,check(){}}]);
  const {candidate,verify}=grant(family);
  const host=family.session(candidate,verify,signal);
  const data=new Map(),roots=new Set(),{capacity}=candidate;
  const store={signal,scope:'portable',capacity,get:key=>data.get(key),
    put(key,bytes){if(data.has(key))return false;data.set(key,bytes);return true;},
    authorize:({action,subject})=>action==='retain'||roots.has(subject)};
  const start=()=>host.start(graph,undefined,signal);
  const original=start(),first=original.advance(a),subject=first.successor.key;
  const {address}=original.retain(store);
  const next=original.advance(b);
  const second=original.retain(store);
  original.close();
  assert.notEqual(subject,address);
  const schedule=micros=>({resources:{provider:0},reservations:[],tasks:[
    {id:'operation',kind:'test',requires:[],lanes:['provider'],micros,transportBytes:0}]});
  const restore={kind:'restore',store,address,schedule:schedule(2)};
  const advance={kind:'advance',input:a,schedule:schedule(3)};
  const live={kind:'live',schedule:schedule(1)};
  const replay={kind:'prefill',inputs:[a,b],schedule:schedule(4)};
  const saved={...restore,address:second.address};
  const recomputed=start();
  assert.equal(recomputed.resolve(next.successor.key,[saved,replay]).schedule.micros,4);
  recomputed.close();
  roots.add(second.address);
  const prefix=start(),work=prefix.stats().products;
  const lazy={...replay,inputs:{*[Symbol.iterator](){assert.fail('Consumed an unselected prefix');}}};
  const restored=prefix.resolve(next.successor.key,[lazy,saved]);
  assert.deepEqual(restored.successor,next.successor);
  assert.equal(prefix.stats().products,work);
  assert.equal(restored.schedule.micros,2);
  prefix.close();
  const constrained=start();
  const large=structuredClone(saved.schedule);
  large.reservations.push({from:'operation',through:'operation',bytes:capacity+1});
  assert.equal(constrained.resolve(next.successor.key,[{...saved,schedule:large},replay]).schedule.micros,4);
  constrained.close();
  const capacityTest=start();
  capacityTest.advance(a);
  const expanded={...saved,store:{...store,capacity:capacity+1},schedule:large};
  assert.equal(capacityTest.resolve(next.successor.key,[expanded,{...advance,input:b}]).schedule.micros,3);
  capacityTest.close();
  const wrong=start();
  assert.throws(()=>wrong.resolve(subject,[saved]),/Unexpected causal/);
  assert.ok(wrong.signal.aborted);
  const calculated=start();
  assert.equal(calculated.resolve(subject,[restore,advance,live]).schedule.micros,3);
  assert.deepEqual(calculated.advance(b),next);
  calculated.close();
  roots.add(address);
  const stream=start(),before=stream.stats();
  const resumed=stream.resolve(subject,[advance,restore,live]);
  assert.equal(resumed.schedule.micros,2);
  assert.deepEqual(resumed.successor,first.successor);
  assert.equal(stream.resolve(subject,[restore,live]).schedule.micros,1);
  assert.equal(stream.stats().products,before.products);
  assert.equal(stream.stats().reads,before.reads);
  assert.deepEqual(stream.advance(b),next);
  stream.close();
  const revoked=start();
  revoked.resolve(subject,[restore]);
  roots.clear();
  assert.throws(()=>revoked.resolve(subject,[live,restore]),/No admissible/);
  assert.ok(revoked.signal.aborted);
  roots.add(address);
  const corrupt=start(),baseline=corrupt.stats().products;
  data.get(address)[0]^=1;
  assert.throws(()=>corrupt.resolve(subject,[advance,restore]),/extent/);
  assert.equal(corrupt.stats().products,baseline);
  assert.ok(corrupt.signal.aborted);
  assert.equal(host.stats().clients,0);
  host.close();
});

const quote=(micros,bytes=0)=>({resources:{provider:0},reservations:[{from:'run',through:'run',bytes}],
  tasks:[{id:'run',lanes:['provider'],requires:[],kind:'fixture',micros,transportBytes:0}]});
const fixture=signal=>request=>({...request,signal,receipt:identity(request)});

test('shared arithmetic retains every binding witness independently of traversal and duplicate consumers',()=>{
  const x=stage(2),y=stage(3),{signal}=new AbortController();
  const bind=graphs=>inference(graphs,[{signal,check(){}}]);
  const first=bind([x,y]),second=bind(new Set([y,x,stage(2)]));
  assert.deepEqual(first.coverage,second.coverage);
  const {candidate}=grant(first);
  const issue=fixture(signal);
  const baseline=first.calibrate(candidate,issue,signal);
  const reverse=second.calibrate(candidate,issue,signal);
  assert.deepEqual(baseline.coverage,reverse.coverage);
  const change=first.calibrate(candidate,r=>r.binding===x.binding?
    {...issue(r),receipt:identity({revision:r})}:issue(r),signal);
  assert.notEqual(change.authority,baseline.authority);
  for(const [i,row] of first.coverage.incidence.entries()){
    assert.equal(row.bindings.includes(x.binding),
      baseline.coverage.evidence[i].receipt!==change.coverage.evidence[i].receipt);
  }
  for(const host of [baseline,reverse,change])host.close();
});

test('partial, mismatched or revoked grants never reach pricing and comparison evidence cannot authorize execution',()=>{
  const x=stage(2),y=stage(3),{signal}=new AbortController();
  const family=inference([x,y],[{signal,check(){}}]);
  const {candidate}=grant(family),valid=fixture(signal);
  for(const change of [()=>undefined,...['provider','binding','requirements','receipt','scope','signal'].map(k=>
    value=>({...value,[k]:({scope:'comparison',signal:AbortSignal.abort(),receipt:'invalid'})[k]??identity(k)}))]){
    assert.throws(()=>family.selectBound({signal,scope:'execution',offers:[candidate],
      issue:r=>r.binding===y.binding?change(valid(r)):valid(r),price:()=>assert.fail('Priced invalid grant')}),/No admissible/);
  }
  assert.throws(()=>family.selectBound({signal,scope:'execution',offers:[candidate],issue:valid,
    price:d=>quote(1,d.capacity+1)}),/No admissible/);
  assert.throws(()=>family.selectBound({signal,scope:'execution',offers:[candidate],issue:valid,
    price:()=>{candidate.module[0]^=1;return quote(1);}}),/Unverified/);
});

test('later offers can revoke earlier grants and a withdrawn live grant drains the shared realization',()=>{
  const x=stage(2),y=stage(3),{signal}=new AbortController();
  const family=inference([x,y],[{signal,check(){}}]);
  const one=grant(family).candidate,two=grant(family,'direct-graph').candidate;
  const prior=new AbortController(),current=new AbortController();
  const host=family.selectBound({signal,scope:'execution',offers:[one,two],
    issue:r=>fixture(r.binding===x.binding?signal:(r.provider===one.provider?prior:current).signal)(r),
    price:({provider})=>{
      if(provider===one.provider)return quote(1);
      prior.abort();
      return quote(2);
    }});
  assert.equal(host.provider,two.provider);
  const stream=host.start(x,undefined,signal);
  stream.advance(a);
  current.abort();
  assert.ok(stream.signal.aborted&&host.signal.aborted);
  assert.throws(()=>stream.advance(a));
  assert.equal(host.stats().clients+host.stats().rows.poolLiveBytes,0);
});

test('verified state survives a new provider and new binding grants without evaluating the prefix',()=>{
  const {signal}=new AbortController(),data=new Map(),roots=new Set(),capacity=process.availableMemory();
  const store={signal,scope:'conversation',capacity,get:key=>data.get(key),
    authorize:r=>r.verified&&(r.action==='retain'||roots.has(r.subject)),
    put(key,bytes){if(data.has(key))return false;data.set(key,bytes);return true;}};
  function start(name){
    const graph=stage(2),family=inference([graph],[{signal,check(){}}]);
    const host=family.selectBound({signal,scope:'execution',offers:[grant(family,name).candidate],
      issue:fixture(signal),price:()=>quote(1)});
    return {host,stream:host.start(graph,undefined,signal)};
  }
  const original=start('direct-graph');
  const prefix=original.stream.prefill([a,b,a]);
  const {address}=original.stream.retain(store);
  roots.add(address);
  const expected=original.stream.advance(b);
  original.host.close();
  assert.equal(original.host.stats().rows.poolLiveBytes,0);
  const {host,stream}=start('compiled-graph');
  assert.notEqual(host.provider,original.host.provider);
  assert.notEqual(host.authority,original.host.authority);
  const {successor,output,costs}=stream.restore(address,store);
  assert.ok(costs.readBytes>0);
  assert.deepEqual({successor,output},prefix);
  assert.equal(host.stats().rows.products,0);
  assert.deepEqual(stream.advance(b),expected);
  host.close();
});

import {frontierRecord,serialSchedule} from '../src/prism/frontier.mjs';

test('recovery prices through the dependent suffix and consumes only the admitted origin',()=>{
  const graph=stage(2),{signal}=new AbortController();
  const family=inference([graph],[{signal,check(){}}]);
  const {candidate,verify}=grant(family);
  const host=family.session(candidate,verify,signal);
  const start=()=>host.start(graph,undefined,signal);
  const data=new Map(),source=start();
  const first=source.prefill([a,b]),key=first.successor.key;
  let allowed=true,reads=0,consumed=0;
  const store={signal,scope:'fixture',capacity:candidate.capacity,
    authorize:({subject,action})=>action==='retain'?subject===key:allowed&&subject===address,
    get(k){reads++;return data.get(k);},
    put(k,v){data.set(k,v);return true;}};
  const {address}=source.retain(store),next=source.advance(a);
  source.close();
  const target={key,demand:identity({suffix:[...a]})},trusted=new Set();
  const prefill={kind:'prefill',inputs:{*[Symbol.iterator](){consumed++;yield a;yield b;}}};
  const restore={kind:'restore',address,store};
  const trust=id=>trusted.has(id);
  function priced(choice,prefix,suffix,bytes=1){
    const events=[prefix,suffix].map((micros,i)=>({id:String(i),kind:i?'suffix':choice.kind,micros,transportBytes:0}));
    const measurement=frontierRecord(source.pricing,target,choice,serialSchedule(events,bytes));
    trusted.add(identity(measurement));
    return {...choice,measurement};
  }
  const warm=priced(prefill,5,1),cold=priced(restore,1,8),fast=priced(restore,1,2);
  const trial=start();
  const replay=trial.recover(target,[cold,warm],trust);
  assert.equal(replay.receipt,identity(warm.measurement));
  assert.deepEqual(trial.advance(a),next);
  assert.equal(reads,0);
  trial.close();
  const fresh=start(),before=fresh.stats().products;
  assert.equal(fresh.recover(target,[warm,fast],trust).receipt,identity(fast.measurement));
  assert.ok(reads>0);
  assert.equal(fresh.stats().products,before);
  assert.equal(consumed,1);
  assert.deepEqual(fresh.advance(a),next);
  fresh.close();
  const previous=reads;
  const limited=start();
  assert.equal(limited.recover(target,[warm,priced(restore,1,1,candidate.capacity+1)],trust).receipt,identity(warm.measurement));
  limited.close();
  allowed=false;
  const revoked=start();
  assert.equal(revoked.recover(target,[warm,fast],trust).receipt,identity(warm.measurement));
  revoked.close();
  allowed=true;
  const changed=structuredClone(fast.measurement);
  changed.schedule.tasks[0].micros++;
  for(const [request,option,approve] of [
    [target,fast,()=>false],
    [target,{...fast,measurement:changed},trust],
    [target,{...fast,address:identity({different:key})},trust],
    [target,{...fast,store:{...store,scope:'different'}},trust],
    [target,{...fast,measurement:{...fast.measurement,context:identity({host:key})}},()=>true],
    [{...target,demand:identity({suffix:[...b]})},fast,()=>true],
    [{...target,key:next.successor.key},fast,()=>true]
  ]){
    const cursor=start();
    assert.throws(()=>cursor.recover(request,[option],approve),/No admissible/);
    assert.ok(cursor.signal.aborted);
  }
  assert.equal(reads,previous);
  data.get(address)[0]^=1;
  const damaged=start(),count=consumed;
  assert.throws(()=>damaged.recover(target,[fast,warm],trust),/extent/);
  assert.equal(consumed,count);
  assert.equal(host.stats().clients,0);
  host.close();
});

test('a projection lease survives replacement execution grants without carrying causal capabilities',()=>{
  const graph=stage(2),source=new AbortController(),keeper=new AbortController();
  const requests=[];
  let allow=true;
  const family=inference([graph],[{signal:source.signal,check(){}}],{
    scope:'retained dense rows',capacity:process.availableMemory(),signal:keeper.signal,
    authorize:r=>{requests.push(r);return allow;}});
  const {candidate,verify}=grant(family);
  const offer={...candidate};
  offer.capacity=Math.floor(candidate.capacity/2);
  const start=()=>new AbortController().signal;
  const first=family.session(offer,verify,start());
  const cursor=first.start(graph,undefined,start());
  const answer=cursor.prefill([a,b]);
  const reads=cursor.stats().reads;
  assert.ok(reads>0);
  assert.throws(()=>family.session(offer,verify,start()),/Incompatible projection/);
  first.close();
  assert.ok(cursor.signal.aborted);
  const held=family.residence();
  assert.equal(held.occupied,false);
  assert.ok(held.resident>0&&held.live>=held.resident);
  assert.equal(first.stats().rows.history.live+first.stats().rows.payloads.live,0);
  allow=false;
  assert.throws(()=>family.session(offer,verify,start()),/Unauthorized projection/);
  allow=true;
  assert.throws(()=>family.compare(offer,verify,start()),/Incompatible projection/);
  assert.throws(()=>family.session(offer,()=>false,start()),/Unverified/);
  const second=family.session({...offer,capacity:Math.floor(offer.capacity/2)},verify,start());
  const active=second.start(graph,undefined,start());
  assert.deepEqual(active.prefill([a,b]),answer);
  assert.equal(active.stats().hits,0);
  assert.equal(active.stats().reads,reads);
  assert.ok(active.stats().products>cursor.stats().products);
  assert.equal(first.stats().rows.products,cursor.stats().products);
  assert.equal(active.stats().poolCapacityBytes,Math.floor(offer.capacity/2));
  assert.equal(family.residence().opens,2);
  assert.equal(requests.at(-1).projection,held.coordinate);
  keeper.abort();
  assert.ok(active.signal.aborted&&second.signal.aborted);
  assert.equal(family.residence().live,0);
  assert.throws(()=>family.session(offer,verify,start()));
});

test('a different row program cannot acquire resident storage and a changed source retires it',()=>{
  const graph=stage(2),controller=new AbortController(),keeper=new AbortController();
  let intact=true;
  const family=inference([graph],[{signal:controller.signal,check(){if(!intact)throw Error('Changed source');}}],
    {scope:'model',capacity:process.availableMemory(),signal:keeper.signal,authorize:()=>true});
  const open=(name,signal)=>{
    const {candidate,verify}=grant(family,name);
    return family.session({...candidate,capacity:Math.floor(candidate.capacity/2)},verify,signal);
  };
  const first=open('decoder',controller.signal);
  first.start(graph,undefined,controller.signal).advance(a);
  first.close();
  assert.ok(family.residence().resident>0);
  assert.throws(()=>open('compiled-graph',controller.signal),/Incompatible projection/);
  assert.equal(family.residence().opens,1);
  intact=false;
  assert.throws(()=>open('decoder',controller.signal),/Changed source/);
  assert.equal(family.residence().live,0);
  intact=true;
  assert.throws(()=>open('decoder',controller.signal));
});

test('withdrawing idle source authority retires the row realization immediately',()=>{
  const graph=stage(2),source=new AbortController(),owner=new AbortController();
  const family=inference([graph],[{signal:source.signal,check(){}}],{
    scope:'bound source',signal:owner.signal,capacity:process.availableMemory(),authorize:()=>true});
  const {candidate,verify}=grant(family);
  const host=family.session({...candidate,capacity:Math.floor(candidate.capacity/2)},verify,owner.signal);
  const stream=host.start(graph,undefined,owner.signal);
  stream.advance(a);
  host.close();
  assert.ok(family.residence().live>0);
  source.abort();
  assert.equal(family.residence().live,0);
  assert.equal(family.residence().resident,0);
});

test('capacity pressure displaces only admissible rows and a larger grant can resolve them again',()=>{
  const graph=stage(2),source=new AbortController(),owner=new AbortController();
  const capacity=process.availableMemory();
  const family=inference([graph],[{signal:source.signal,check(){}}],{
    scope:'resize',signal:owner.signal,capacity,authorize:()=>true});
  const {candidate,verify}=grant(family);
  const open=bytes=>family.session({...candidate,capacity:bytes},verify,owner.signal);
  const first=open(capacity);
  const prior=first.start(graph,undefined,owner.signal).prefill([a,b]);
  first.close();
  const held=family.residence();
  assert.ok(held.resident>1);
  const bound=held.resident-1;
  const restricted=open(bound);
  const rows=restricted.stats().rows;
  assert.equal(rows.poolCapacityBytes,bound);
  assert.ok(rows.poolLiveBytes<=bound&&rows.mapping.resident<held.resident);
  assert.ok(rows.poolRetiredBytes>0);
  restricted.close();
  const current=open(capacity);
  const second=current.start(graph,undefined,owner.signal);
  assert.deepEqual(second.prefill([a,b]),prior);
  assert.ok(second.stats().reads>rows.reads);
  assert.equal(family.residence().coordinate,held.coordinate);
  current.close();
  owner.abort();
  assert.equal(family.residence().live,0);
});

test('only compatible row programs reach pricing after a projection grant is established',()=>{
  const {signal}=new AbortController(),owner=new AbortController(),graph=stage(2);
  const capacity=process.availableMemory();
  const family=inference([graph],[{signal,check(){}}],{
    scope:'choice',capacity,signal:owner.signal,authorize:()=>true});
  const a1=grant(family),b1=grant(family,'compiled-graph');
  const current={...a1.candidate,capacity},other={...b1.candidate,capacity};
  const first=family.session(current,a1.verify,signal);
  first.start(graph,undefined,signal).advance(a);
  first.close();
  const offers=[other,{...current,capacity:capacity+1},current];
  const price=({provider,capacity:limit})=>{
    assert.equal(provider,current.provider);
    assert.equal(limit,capacity);
    return quote(1);
  };
  const selected=family.select(offers,(...args)=>a1.verify(...args)||b1.verify(...args),price,signal);
  selected.close();
  const bound=family.selectBound({offers,scope:'execution',signal,issue:fixture(signal),price});
  assert.equal(bound.provider,current.provider);
  bound.close();
  owner.abort();
});

test('a replacement Muse projection must reacquire storage authority before consuming prepared rows',()=>{
  const graph=stage(2),keeper=new AbortController(),source=new AbortController();
  const capacity=process.availableMemory();
  let allow=true;
  const family=inference([graph],[{signal:source.signal,check(){}}],{
    scope:'independent rows',capacity,signal:keeper.signal,authorize:()=>allow});
  function open(name,life){
    const {candidate,verify}=grant(family,name+'-graph');
    return family.session({...candidate,capacity},verify,life.signal);
  }
  const life=new AbortController(),host=open('compiled',life);
  const cursor=host.start(graph,undefined,life.signal);
  const result=cursor.prefill([a,b]),reads=cursor.stats().reads;
  assert.ok(reads>0);
  life.abort();
  assert.ok(host.signal.aborted&&cursor.signal.aborted);
  assert.throws(()=>cursor.advance(a));
  const held=family.residence();
  assert.ok(held.resident>0&&!held.attached&&!held.occupied);
  allow=false;
  assert.throws(()=>open('grouped',new AbortController()));
  assert.equal(family.residence().opens,held.opens);
  allow=true;
  for(const name of ['oriented','grouped']){
    const next=new AbortController(),other=open(name,next);
    assert.notEqual(other.provider,host.provider);
    const second=other.start(graph,undefined,next.signal);
    assert.deepEqual(second.prefill([a,b]),result);
    assert.equal(second.stats().reads,reads);
    assert.equal(second.stats().hits,0);
    next.abort();
  }
  keeper.abort();
  assert.equal(family.residence().live,0);
  source.abort();
});
