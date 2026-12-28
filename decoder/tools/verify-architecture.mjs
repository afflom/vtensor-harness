// Join independent numerical observations to stages of admitted archives.
// Do not substitute the reference layer configuration for an imported one.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import {encodedArithmetic} from '../src/prism/transition.mjs';
import {bindQwenText} from '../src/prism/trunk.mjs';
import {importMuse} from './import-muse.mjs';
import {openTrunk} from './import-trunk.mjs';
import headers from '../prism/muse/headers.json' with {type:'json'};
import layers from '../prism/planes-layers.json' with {type:'json'};
import text from '../prism/planes-trunk.json' with {type:'json'};
import handoff from '../prism/coverage-restart.json' with {type:'json'};

export function summarize(sequence){
  const {instances,logits,greedy,deferred}=sequence;
  const stages=instances.map(({definition,stage,addresses,edges})=>
    ({definition,binding:stage.binding,addresses,edges}));
  return {logits:logits.binding,greedy:greedy.binding,schedule:identity(stages),
    instances:stages.length,definitions:new Set(stages.map(s=>s.definition)).size,
    successors:stages.reduce((n,s)=>n+s.edges.length,0),
    operands:new Set(stages.flatMap(s=>s.addresses)).size,deferred:deferred.length};
}

function verify(client,sequence,control,first,second){
  const before=first.moves.filter(m=>m.client===client);
  const after=second.moves.filter(m=>m.client===client);
  assert.equal(before.length,1);
  assert.equal(after.length,1);
  const [move]=after;
  assert.equal(move.operation,'restore');
  assert.equal(before[0].operation,'retain');
  assert.deepEqual(before[0].pin,move.pin);
  assert.equal(move.pin.binding,control.binding);
  assert.equal(move.pin.key,control.steps[first.boundary-1].successor);
  assert.ok(move.costs.readBytes>0);
  assert.equal(move.costs.readBytes,before[0].costs.writtenBytes);
  assert.equal(move.products,0);
  assert.equal(move.reads,0);
  assert.equal(move.transportBytes,0);
  const steps=r=>r.steps.filter(s=>s.client===client);
  assert.equal(steps(first).length,first.boundary);
  assert.ok(steps(second).length>0);
  const trajectory=[...steps(first),...steps(second)].map(({position,successor,observed,products})=>
    ({position,successor,observed,products}));
  assert.deepEqual(trajectory,[...steps(handoff.first),...steps(handoff.second)]
    .map(({position,successor,observed,products})=>({position,successor,observed,products})));
  assert.deepEqual(trajectory.map(s=>s.successor),control.steps.map(s=>s.successor));
  const result={...summarize(sequence),binding:control.binding,trajectory:identity(trajectory),
    restored:steps(first).length,continued:steps(second).length,stateBytes:move.costs.readBytes,
    prefixProducts:move.products,weightBytes:move.transportBytes};
  if(control===text)assert.equal(sequence.greedy.binding,control.binding);
  else{
    const matched=sequence.instances.filter(i=>i.stage.binding===control.binding);
    assert.equal(matched.length,1);
    const [instance]=matched;
    assert.equal(instance.definition,control.definition);
    assert.deepEqual(instance.edges.map(({input,step})=>({input,step})),control.successors);
    assert.equal(instance.addresses.length,control.operands);
    assert.deepEqual(trajectory.map(s=>s.observed),control.steps.map(s=>identity(s.activations)));
    result.layer=sequence.instances.indexOf(instance);
    result.state=instance.edges;
  }
  return result;
}
if(import.meta.main){
  const [build,file]=process.argv.slice(2);
  const {first,second}=JSON.parse(readFileSync(file));
  assert.notEqual(first.descriptor.provider,second.descriptor.provider);
  assert.notEqual(first.descriptor.authority,second.descriptor.authority);
  for(const record of [first,second]){
    assert.equal(record.demand,handoff.first.demand);
    assert.deepEqual(record.released,{state:0,rows:0});
  }
  const source=await openTrunk(build,process.availableMemory());
  try{
    const read=()=>assert.fail('Unexpected weight materialization');
    const q=bindQwenText(source.spec,read,undefined,nonlinearLaws);
    const t=bindQwenText(source.spec,read,encodedArithmetic,nonlinearLaws);
    const m=importMuse(headers).bindText(read,undefined,nonlinearLaws);
    console.log(JSON.stringify({
      qwen:verify('qwen',q,layers.qwen,first,second),
      muse:verify('muse',m,layers.muse,first,second),
      text:verify('text',t,text,first,second)
    },null,2));
  }finally{source.close();}
}
