import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../src/prism/intent.mjs';
import planeSources from '../prism/planes-runtime.json' with {type:'json'};
const runtime=identity(planeSources);
import {arithmetic,museDecoder,qwenRecurrentDecoder} from '../src/prism/decoders.mjs';
import {bindTransition,encodedArithmetic} from '../src/prism/transition.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {rowImplementation} from '../src/prism/rows.mjs';
import {timeline} from '../src/prism/schedule.mjs';
import report from '../prism/coverage.json' with {type:'json'};
import specialized from '../prism/coverage-profile.json' with {type:'json'};
import baseline from '../prism/shared-provider.json' with {type:'json'};
import profile from '../prism/trunk.json' with {type:'json'};
import inputs from '../prism/decoder-operands.json' with {type:'json'};
import original from '../prism/nonlinear-layers.json' with {type:'json'};
import text from '../prism/semantic-trunk.json' with {type:'json'};
import compiled from '../prism/packing-layers.json' with {type:'json'};
import encoded from '../prism/packing-trunk.json' with {type:'json'};

import derived from '../prism/equations-layers.json' with {type:'json'};
import derivedText from '../prism/equations-trunk.json' with {type:'json'};
import planeLayers from '../prism/planes-layers.json' with {type:'json'};
import planeText from '../prism/planes-trunk.json' with {type:'json'};
import earlier from '../prism/row-coverage.json' with {type:'json'};
import oldRuntime from '../prism/row-runtime.json' with {type:'json'};
const {calibrations,selection}=report;
const all=[...calibrations,selection];
const controls=new Map([['planes',[planeLayers,planeText]],['direct',[original,text]],['compiled',[compiled,encoded]],['equations',[derived,derivedText]]]);
const key=subject=>identity({relation:'binding',subject});
test('each operation joins precisely its dependent graph witnesses, including every shared requirement',()=>{
  assert.equal(specialized.profile,identity(profile));
  assert.equal(specialized.reference,identity(text));
  assert.equal(specialized.binding,text.binding);
  const requirements=new Map(baseline.admission.obligations.map(([relation,subject])=>
    [identity({relation,subject}),{relation,subject,key:identity({relation,subject})}]));
  assert.equal(identity(specialized.keys.map(k=>requirements.get(k))),specialized.requirements);
  const sets=new Map([[text.binding,new Set([...specialized.keys,key(text.binding)])]]);
  for(const [name,create] of [['muse',museDecoder],['qwen',qwenRecurrentDecoder]]){
    const {config,weights}=inputs[name];
    const graph=bindTransition(create().specialize(arithmetic,nonlinearLaws),config,
      new Map(weights.map(w=>[w.role,{...w,read:()=>assert.fail('Structural read')}])));
    assert.equal(graph.binding,original[name].binding);
    assert.equal(identity(graph.requirements),original[name].requirements);
    sets.set(graph.binding,new Set([key(graph.binding),...graph.requirements.map(r=>r.key)]));
  }
  const incidence=[...requirements.keys()].sort().map(requirement=>({requirement,
    bindings:[...sets.keys()].filter(k=>sets.get(k).has(requirement)).sort()}));
  const demands=[original.muse,original.qwen,specialized].map(({binding,requirements})=>({binding,requirements}))
    .sort((a,b)=>a.binding<b.binding?-1:1);
  const subject=baseline.admission.subject;
  const definition=identity({subject,demands,incidence});
  for(const r of all){
    const [layers,t]=controls.get(r.name);
    const {admission:a}=r;
    assert.equal(r.module,layers.guest);
    assert.equal(r.module,t.wasm);
    assert.equal(r.activation,layers.activation);
    assert.equal(r.activation,t.activation);
    assert.equal(r.layers,identity(layers));
    assert.equal(r.text,identity(t));
    assert.equal(a.runtime,runtime);
    assert.equal(a.subject,subject);
    assert.equal(a.scope,'comparison');
    const provider=identity({runtime,arithmetic:[arithmetic,encodedArithmetic].sort(),
      wasm:r.module,rowImplementation,activation:r.activation});
    assert.equal(a.provider,provider);
    assert.equal(a.definition,definition);
    assert.deepEqual(r.plan,{definition,demands,incidence});
    assert.equal(a.verified,requirements.size);
    const receipt=b=>b===text.binding?r.text:r.layers;
    assert.deepEqual(a.grants,demands.map(d=>({...d,receipt:receipt(d.binding)})));
    const joined=incidence.map(({requirement,bindings})=>{
      assert.ok(bindings.length);
      const grants=bindings.map(b=>[b,receipt(b)]);
      return [requirement,identity({scope:a.scope,provider,requirement,grants})];
    });
    assert.deepEqual(a.obligations.map(([relation,subject,d])=>[identity({relation,subject}),d]),joined);
    assert.equal(a.authority,identity({subject,provider,grants:joined}));
    assert.equal(a.attributes['prism.authority.kappa'],a.authority);
    assert.equal(a.attributes['prism.requirements.shared'],incidence.filter(r=>r.bindings.length>1).length);
  }
});

test('a fresh provider uses the least measured admissible schedule and reproduces every independent trajectory',()=>{
  const shape=s=>[s.client,s.position,s.observed,s.successor,s.products];
  assert.deepEqual(calibrations.map(c=>c.name),[...controls.keys()]);
  for(const r of all){
    const clients={qwen:original.qwen,text,muse:original.muse};
    assert.equal(r.demand,identity({subject:r.admission.subject,steps:Object.entries(clients)
      .map(([id,c])=>[id,c.steps.map(s=>[s.input,s.successor])])}));
    assert.deepEqual(r.steps.map(shape),baseline.steps.map(shape));
    assert.deepEqual(r.released,{state:0,rows:0});
    const costs=timeline({steps:[]},r.schedule);
    assert.equal(costs.peakBytes,r.rows.poolPeakBytes+r.capacity-r.rows.poolCapacityBytes);
    assert.ok(costs.peakBytes<=r.capacity);
    assert.equal(costs.transportBytes,r.steps.reduce((n,s)=>n+s.transportBytes,0));
    assert.equal(costs.work.admission,r.admission.micros);
    assert.equal(costs.work.transition,r.steps.reduce((n,s)=>n+Math.ceil(s.elapsedMs*1000),0));
    assert.ok(costs.work.release>0);
    assert.equal(costs.micros,costs.workMicros);
  }
  const [best]=calibrations.map(c=>({name:c.name,cost:timeline({steps:[]},c.schedule)}))
    .filter(({cost})=>cost.peakBytes<=selection.capacity)
    .sort((a,b)=>a.cost.micros-b.cost.micros||a.cost.peakBytes-b.cost.peakBytes);
  assert.equal(selection.name,best.name);
  assert.deepEqual(selection.estimate,best.cost);
  assert.equal(selection.admission.attributes['prism.schedule.micros'],best.cost.micros);
});

import handoff from '../prism/coverage-restart.json' with {type:'json'};
test('all live frontiers resume in a separate process with a different executable and zero prefix products',()=>{
  const {first,second}=handoff;
  assert.notEqual(first.descriptor.provider,second.descriptor.provider);
  assert.notEqual(controls.get(first.name)[0].activation,controls.get(second.name)[0].activation);
  assert.notEqual(first.descriptor.authority,second.descriptor.authority);
  assert.equal(second.name,'planes');
  assert.notEqual(identity(oldRuntime),runtime);
  assert.notEqual(controls.get(first.name)[0].guest,controls.get(second.name)[0].guest);
  const shape=s=>[s.client,s.position,s.observed,s.successor,s.products];
  assert.deepEqual([...first.steps,...second.steps].map(shape),selection.steps.map(shape));
  for(const r of [first,second]){
    assert.equal(r.boundary,text.tokens.length);
    assert.equal(r.demand,selection.demand);
    assert.deepEqual(r.released,{state:0,rows:0});
    const prior=(r===first?earlier:report).calibrations.find(c=>c.name===r.name).admission;
    assert.equal(prior.runtime,r===first?identity(oldRuntime):runtime);
    for(const k of ['scope','subject','provider','definition','authority'])assert.equal(r.descriptor[k],prior[k]);
    assert.equal(r.moves.length,selection.plan.demands.length);
    assert.equal(r.attributes.length,r.moves.length);
    const clients={text,qwen:original.qwen,muse:original.muse};
    assert.deepEqual(r.moves.map(m=>m.client).sort(),Object.keys(clients).sort());
    for(const {pin,client,operation,products,reads,transportBytes,costs} of r.moves){
      const target=clients[client];
      assert.equal(pin.key,target.steps[r.boundary-1].successor);
      assert.equal(pin.binding,target.binding);
      assert.equal(products,0);
      assert.equal(reads,0);
      assert.equal(transportBytes,0);
      assert.equal(operation,r===first?'retain':'restore');
      assert.ok((r===first?costs.writtenBytes:costs.readBytes)>0);
      const span=r.attributes.find(a=>a['prism.binding.kappa']===pin.binding);
      assert.equal(span['prism.frontier.kappa'],pin.key);
      assert.equal(span['prism.state.kappa'],pin.equivalent);
      assert.equal(span['prism.frontier.micros'],costs.elapsedMicros);
      assert.equal(span['prism.frontier.read.bytes'],costs.readBytes);
      assert.equal(span['prism.frontier.write.bytes'],costs.writtenBytes);
    }
  }
  assert.deepEqual(second.moves.map(m=>m.pin),first.moves.map(m=>m.pin));
  assert.ok(first.steps.every(s=>s.position<first.boundary));
  assert.ok(second.steps.every(s=>s.position>=second.boundary));
});

test('measured phase reuse follows disclosed operations and accounts for activation traffic',()=>{
  const angles=calibrations.find(r=>r.name==='planes');
  const prior=calibrations.find(r=>r.module===angles.module&&r.activation===derived.activation);
  const stats=angles.rows.planes,old=prior.rows.planes;
  for(const r of [...calibrations,selection]){
    const p=r.rows.planes;
    assert.equal(p.uses,p.builds+p.hits);
    assert.equal(p.live,0);
    for(const [field,v] of Object.entries(p))assert.equal(r.rotation['prism.rotation.'+field],v);
  }
  assert.equal(angles.ops.spectrum,0);
  assert.equal(stats.uses-old.uses,prior.ops.spectrum);
  assert.equal(stats.builds-old.builds,angles.ops.phase);
  assert.equal(angles.ops.phase,text.steps.length);
  const sent=prior.ops.writtenBytes-angles.ops.writtenBytes;
  const returned=prior.ops.readBytes-angles.ops.readBytes;
  assert.ok(sent>0&&returned>0);
  assert.equal(sent-returned,(stats.words-old.words)*Float32Array.BYTES_PER_ELEMENT);
  assert.equal(angles.rows.products,prior.rows.products);
  assert.equal(angles.estimate,undefined);
});
