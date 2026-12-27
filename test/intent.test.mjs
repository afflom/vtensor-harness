import test from 'node:test';
import assert from 'node:assert/strict';
import {identity,missing,compileIntent,admitIntent,resolveIntent,capabilityGuest} from '../src/prism/intent.mjs';
import {bindCheckpoint,tensorBindings,transferRing} from '../src/prism/application.mjs';
import {bindRealizations} from '../src/prism/realization.mjs';
import {numericalProvider,causalState} from '../src/prism/numerical.mjs';
import {createTelemetry} from '../src/telemetry.mjs';
import graph from '../prism/harness-model.json' with {type:'json'};
import evidence from '../prism/capabilities.json' with {type:'json'};
import layout from '../prism/tensor-layout.json' with {type:'json'};
import catalog from '../prism/experts.json' with {type:'json'};

const prior=identity({state:'root'}),semantics=identity({result:'unsigned byte'});
const inputs={a:identity('first'),b:identity('second')};
const node=(id,operation,...inputs)=>({id,operation,semantics,inputs});
const graphOf=(nodes,outputs)=>compileIntent({nodes,outputs},inputs,prior);

test('all combinations of two seven-operation disclosures and each lane across four words',()=>{
  const {wasm,validation}=evidence;
  assert.ok(validation.complete&&validation.semanticValid);
  assert.deepEqual(validation.contradictions,[]);
  assert.deepEqual(WebAssembly.Module.imports(new WebAssembly.Module(Buffer.from(wasm.wasmBase64,'base64'))),[]);
  const ops=Array.from({length:97},(_,i)=>'op.'+i);
  const domain=ops.slice(0,7);
  const subset=mask=>domain.filter((_,i)=>mask&(1<<i));
  for(let a=0;a<1<<domain.length;a++)for(let b=0;b<1<<domain.length;b++)
    assert.deepEqual(missing(subset(a),subset(b),domain),subset(a&~b));
  for(const op of ops){
    const available=ops.filter(x=>x!==op);
    assert.deepEqual(missing(ops,available,ops),[op]);
    assert.deepEqual(missing(ops,ops,available),[op]);
  }
  const all=graphOf(ops.map((op,i)=>node(op,op,i?ops[i-1]:'a')),[ops.at(-1)]);
  assert.deepEqual(all.requirements,ops);
  assert.throws(()=>admitIntent(all,ops.slice(1),ops),/op.0/);
  assert.ok(admitIntent(all,ops,ops));
});

test('the output closure shares identical ordered computations and excludes unrelated nodes',()=>{
  const dense=node('dense','contract','a','b');
  const duplicate=node('other','contract','a','b');
  const route=node('route','select','dense');
  const gather=node('result','dispatch','route','other','dense');
  const nodes=[gather,duplicate,dense,route,node('unused','extension','a')];
  const small=graphOf(nodes,['dense']),large=graphOf(nodes,['result']);
  assert.deepEqual(small.requirements,['contract']);
  assert.deepEqual(large.requirements,['contract','select','dispatch']);
  assert.equal(large.steps.length,3);
  assert.deepEqual(large.steps.at(-1).operands.slice(1),[small.results[0],small.results[0]]);
  assert.deepEqual(large,graphOf(nodes.reverse(),['result']));
  assert.notEqual(graphOf([node('dense','contract','b','a')],['dense']).key,small.key);
  assert.notEqual(graphOf([{...dense,semantics:identity('other')}],['dense']).key,small.key);
  assert.notEqual(compileIntent({nodes,outputs:['dense']},inputs,identity('branch')).key,small.key);
  assert.throws(()=>admitIntent({...large,requirements:[]},[],[]),/Unbound/);
  assert.throws(()=>graphOf([node('x','f','x')],['x']),/Cyclic/);
  assert.throws(()=>graphOf([dense,dense],['dense']),/duplicate/);
  assert.throws(()=>graphOf([gather],['result']),/Missing/);
  assert.throws(()=>admitIntent(large,small.requirements,large.requirements),/select, dispatch/);
});

test('the lower latency plan can have higher summed work and different storage occupancy',()=>{
  const intent=graphOf([node('a1','novel','a'),node('b1','novel','b')],['a1','b1']);
  const schedule=(left,right,shared=false)=>({
    resources:{cpu:0,transfer:0},
    tasks:[
      {id:'read',requires:[],lanes:['transfer'],kind:'read',micros:left,
       computation:intent.steps[0].key,transportBytes:42},
      {id:'evaluate',requires:[],lanes:[shared?'transfer':'cpu'],kind:'compute',micros:right,
       computation:intent.steps[1].key,transportBytes:0}],
    reservations:[{from:'read',through:'read',bytes:10},{from:'evaluate',through:'evaluate',bytes:12}]
  });
  const base={provider:identity('device'),representation:'wire',capacity:22,
    operations:['novel'],grants:['novel'],schedule:schedule(8,11)};
  const serial={...base,schedule:schedule(7,7,true)};
  const competing={...base,schedule:schedule(8,11,true)};
  const pick=(...plans)=>resolveIntent(intent,plans);
  const refused=[{...base,operations:[]},{...base,grants:[]},{...base,capacity:21}];
  assert.throws(()=>pick(...refused),/No admissible/);
  const winner=pick(serial,competing,...refused,base);
  assert.equal(winner.micros,11);
  assert.equal(winner.costs.workMicros,19);
  assert.equal(winner.costs.transportBytes,42);
  assert.equal(winner.costs.peakBytes,22);
  assert.equal(pick(serial).micros,14);
  assert.equal(pick(competing).micros,19);
  assert.equal(pick(competing).costs.peakBytes,12);
  const late=structuredClone(base);
  late.schedule.resources.cpu=2**40;
  assert.equal(pick(late).micros,2**40+11);
  const cycle=structuredClone(competing);
  cycle.schedule.tasks[0].requires=['evaluate'];
  assert.throws(()=>pick(cycle),/Cyclic/);
  const unmeasured=structuredClone(base);
  delete unmeasured.schedule.tasks[0].micros;
  assert.throws(()=>pick(unmeasured),/Invalid/);
  const absent=structuredClone(base);
  absent.schedule.tasks.pop();
  assert.throws(()=>pick(absent),/Incomplete/);
});

test('the result dependency forces an independent verifier to wait for its operand',()=>{
  const intent=graphOf([node('result','answer','a'),node('check','verify','result')],['check']);
  const plan={operations:intent.requirements,grants:intent.requirements,
    provider:identity('peer'),representation:'verified',capacity:4096,
    schedule:{resources:{worker:0,verifier:2},tasks:intent.steps.map(({operation,key},i)=>({
      id:operation,computation:key,kind:operation,requires:[],lanes:[i?'verifier':'worker'],
      transportBytes:0,micros:i?3:8})),reservations:[{from:'answer',through:'verify',bytes:4096}]}};
  const selected=resolveIntent(intent,[plan]);
  assert.equal(selected.micros,11);
  assert.equal(selected.costs.spans.at(-1).start,8);
  assert.equal(selected.costs.work.verify,3);
});

test('a second numerical codec settles on independent evidence and reuses only an authorized live result',async t=>{
  const otel=createTelemetry();
  t.after(()=>otel.shutdown());
  const run=numericalProvider({lifecycle:capabilityGuest,operation:'byte.maximum',semantics,
    surface:identity('sensor'),representation:'u8',capacity:()=>3,alive:()=>true,otel,
    requiredBytes:()=>3,validate:v=>v.length===2&&v.every(x=>x.length===1),
    execute:([a,b])=>Math.max(a[0],b[0]),verify:([a,b],v)=>v===(a[0]>b[0]?a[0]:b[0]),
    encode:v=>Uint8Array.of(v)});
  const operands=[Uint8Array.of(81),Uint8Array.of(97)];
  const quote={bytes:3,micros:4};
  const submit=quotes=>run.resolve({sequence:causalState(prior),operands,quotes});
  const {value,receipt}=await submit([quote]);
  assert.equal(value,97);
  const repeated=await submit([quote,{...quote,micros:1,receipt}]);
  assert.equal(repeated.receipt.source,receipt.kappa);
  assert.equal(repeated.receipt.costs.avoided,1);
  operands.reverse();
  await assert.rejects(submit([{...quote,receipt}]),/No admissible/);
});

test('the application admits its explicit layout and refuses removal of any executable or authorized capability',()=>{
  const {execution}=graph.facets.desiredState;
  assert.equal(identity(layout),execution.paging.layout);
  assert.equal(catalog.root,layout.root);
  const read=tensorBindings(layout.layout);
  for(const {entries} of catalog.shards)for(const {name} of entries)assert.equal(read(name).kind,'expert');
  assert.equal(tensorBindings([{name:'unrecognized',kind:'projection',rank:2}])('unrecognized').rank,2);
  const width=transferRing({concurrency:2,workspaceBytes:128,pageBytes:64},{},8,4,{occupancyBits:8,addressBits:32});
  assert.equal(width.ringSlots,2);
  for(const target of Object.keys(execution.endpoints)) {
    const source=graph.facets.api[target].capabilities;
    for(const op of source)for(const grants of [true,false]){
      const model=structuredClone(graph),f=model.facets;
      const binding=grants?f.authorization[target+'Grants'].find(g=>g.resource==='generate'):f.api[target];
      binding.capabilities=binding.capabilities.filter(x=>x!==op);
      assert.throws(()=>bindRealizations(model),/Missing capabilities/);
    }
  }
  for(const name of ['first','second']){
    const shards=[{bytes:5,kappa:identity(name)}];
    const source={root:identity(shards),shards};
    assert.equal(bindCheckpoint(source,identity(source)).size,5);
    assert.throws(()=>bindCheckpoint({...source,root:prior},identity(source)),/Unbound/);
  }
});
