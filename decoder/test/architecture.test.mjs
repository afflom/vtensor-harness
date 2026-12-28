import assert from 'node:assert/strict';
import {test} from 'node:test';
import {importMuse} from '../tools/import-muse.mjs';
import {summarize} from '../tools/verify-architecture.mjs';
import {bindSequence} from '../src/prism/architecture.mjs';
import {museDecoder,museTextInput,museReadout} from '../src/prism/decoders.mjs';
import {identity} from '../src/prism/intent.mjs';
import {nonlinearLaws} from '../src/prism/activation-graph.mjs';
import headers from '../prism/muse/headers.json' with {type:'json'};
import record from '../prism/architecture.json' with {type:'json'};
import control from '../prism/planes-layers.json' with {type:'json'};
import trunk from '../prism/planes-trunk.json' with {type:'json'};
import restart from '../prism/coverage-restart.json' with {type:'json'};

const denied=()=>assert.fail('Unexpected payload read');

test('an imported decoder retains the admitted operands, visibility and writer relation',()=>{
  const archive=structuredClone(headers);
  const {bindText,contracts,report}=importMuse(archive);
  const decoder=contracts[report.templates.findIndex(t=>t.name==='decoder')];
  archive.config.text_config.layer_types.length=0;
  archive.files[0].tensors={};
  const sequence=bindText(denied);
  const layers=sequence.instances.filter(i=>i.definition===decoder.definition);
  assert.equal(layers.length,headers.config.text_config.num_hidden_layers);
  for(const layer of layers){
    assert.deepEqual(layer.edges.map(({input,step})=>({input,step})),decoder.successors);
    for(const e of layer.edges){
      assert.equal(e.words,null);
      assert.equal(e.writer,decoder.plan[e.step].key);
      assert.throws(()=>{e.input++;});
    }
  }
  const compiled=bindText(denied,undefined,nonlinearLaws);
  for(const [key,value] of Object.entries(summarize(compiled)))assert.equal(value,record.muse[key]);
  assert.equal(compiled.instances[record.muse.layer].stage.binding,control.muse.binding);
  assert.equal(record.muse.operands+record.muse.deferred,report.tensors);
});

test('a changed visibility law changes only the affected layer binding and dependent composition',()=>{
  const changed=structuredClone(headers);
  const t=changed.config.text_config;
  const index=t.layer_types.indexOf('sliding_attention');
  assert.ok(index>=0);
  t.layer_types[index]='full_attention';
  const a=importMuse(headers).bindText(denied),b=importMuse(changed).bindText(denied);
  const changes=[];
  for(const [i,layer] of a.instances.entries()){
    const next=b.instances[i];
    assert.equal(layer.definition,next.definition);
    assert.deepEqual(layer.addresses,next.addresses);
    if(layer.stage.binding!==next.stage.binding)changes.push(i);
  }
  assert.deepEqual(changes,[index+1]);
  assert.notEqual(a.logits.binding,b.logits.binding);
  assert.notEqual(a.greedy.binding,b.greedy.binding);
});

function synthetic(repeat,modify=()=>{}){
  const decoder=museDecoder(),operands=[];
  const settings={h:2,q:2,k:2,heads:1,groups:1,ff:2,d:2,epsilon:1e-5,
    postEpsilon:1e-8,queryScale:1,theta:0,window:null};
  const boundary={h:2,item:1,vocab:2,epsilon:settings.epsilon};
  function allocate(program,prefix){
    for(const {role,axes} of program.ports){
      const shape=axes.map(()=>2),bytes=shape.reduce((n,v)=>n*v,2);
      const offset=operands.reduce((n,w)=>n+w.bytes,0),source=identity('fixture');
      operands.push({name:prefix+role,shape,format:'BF16',source,offset,bytes,
        address:identity({sha256:source,offset,bytes})});
    }
  }
  allocate(museTextInput().program,'input/');
  allocate(decoder.program,'layer/');
  allocate(museReadout().program,'output/');
  modify(operands);
  const aliases=Object.fromEntries(decoder.program.ports.map(p=>[p.role,'layer/'+p.role]));
  let builds=0;
  const build=()=>{builds++;return decoder;};
  const sequence=bindSequence(operands,denied,undefined,undefined,({bind})=>{
    bind(museTextInput,boundary,'input/');
    bind(build,settings,'layer/',aliases);
    bind(build,settings,'layer/',repeat?aliases:{});
    bind(museReadout,{...boundary,multiplier:1,cap:1},'output/');
    return boundary.vocab;
  });
  assert.equal(builds,1);
  return sequence;
}
test('explicit aliases share a single specialization while state occurrences stay ordered',()=>{
  const sequence=synthetic(true);
  const [a,b]=sequence.instances.slice(1,3);
  assert.deepEqual(a.addresses,b.addresses);
  assert.equal(a.stage.binding,b.stage.binding);
  assert.notEqual(a.stage,b.stage);
  assert.equal(sequence.logits.binding,identity({composition:sequence.layout.slice(0,-1).map(s=>s.binding)}));
  assert.throws(()=>synthetic(false),/Undeclared tensor reuse/);
});
test('admission rejects changed spans, duplicate names and hidden unconsumed operands',()=>{
  assert.throws(()=>synthetic(true,ws=>ws[0].offset++),/identity/);
  assert.throws(()=>synthetic(true,ws=>ws.push(ws[0])),/identity/);
  assert.throws(()=>synthetic(true,ws=>ws.push({...ws[0],name:'unexpected'})),/Unbound/);
});

test('cross-process continuations are tied to the exact imported stages and ordered observations',()=>{
  for(const [client,oracle] of Object.entries({qwen:control.qwen,muse:control.muse,text:trunk})){
    const result=record[client];
    assert.equal(result.binding,oracle.binding);
    const moves=restart.second.moves.filter(m=>m.client===client);
    assert.equal(moves.length,1);
    assert.equal(moves[0].pin.binding,result.binding);
    assert.equal(moves[0].costs.readBytes,result.stateBytes);
    assert.equal(result.prefixProducts,0);
    assert.equal(result.weightBytes,0);
    const steps=[...restart.first.steps,...restart.second.steps].filter(s=>s.client===client);
    assert.equal(result.restored,restart.first.boundary);
    assert.equal(result.continued,steps.length-result.restored);
    assert.deepEqual(steps.map(s=>s.successor),oracle.steps.map(s=>s.successor));
    assert.equal(result.trajectory,identity(steps.map(({position,successor,observed,products})=>
      ({position,successor,observed,products}))));
    if(oracle!==trunk){
      assert.deepEqual(result.state.map(({input,step})=>({input,step})),oracle.successors);
      assert.deepEqual(steps.map(s=>s.observed),oracle.steps.map(s=>identity(s.activations)));
    }
  }
  assert.equal(record.text.greedy,trunk.binding);
  assert.notEqual(record.text.schedule,record.qwen.schedule);
  assert.equal(record.text.successors,record.qwen.successors);
});
