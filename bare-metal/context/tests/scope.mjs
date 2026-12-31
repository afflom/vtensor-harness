// Compare reverse demand propagation with the transitive closure of an
// independent adjacency matrix, then attack the linked grants at every use.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decoderPrograms,demandAddress,emitDecoder,resolveScopes,sharedRuns} from '../system/scope.mjs';
import {inspectScopes} from './scope-flow.mjs';
import {profiles} from '../system/geometry.mjs';

const nodes=['a','b','c','d'];
const edges=nodes.flatMap((_,i)=>nodes.flatMap((_,j)=>i===j?[]:[[i,j]]));
let accepted=0,cyclic=0;
for(let mask=0;mask<2**edges.length;mask++){
  const matrix=nodes.map(()=>nodes.map(()=>false));
  edges.forEach(([i,j],bit)=>{matrix[i][j]=!!(mask&(1<<bit))});
  const delegates={},plans=new Map();
  for(const [i,key] of nodes.entries()){
    const invokes=nodes.filter((_,j)=>matrix[i][j]);
    for(const dep of invokes)delegates[dep]={observation:dep};
    plans.set(key,{accesses:[{reads:[key,'common'],invokes}]});
  }
  for(const k of nodes.keys())for(const i of nodes.keys())for(const j of nodes.keys())
    matrix[i][j] ||= matrix[i][k]&&matrix[k][j];
  const run=()=>resolveScopes(plans,delegates,new Set(nodes));
  if(nodes.some((_,i)=>matrix[i][i])){
    assert.throws(run,/cyclic/);
    cyclic++;
  }else{
    run();
    nodes.forEach((key,i)=>assert.deepEqual(plans.get(key).footprint,
      ['common',...nodes.filter((_,j)=>j===i||matrix[i][j])].sort()));
    accepted++;
  }
}
console.log('Matched',accepted,'acyclic scopes and rejected',cyclic,'cycles');

// Same output type at both ports. Only the second observation delegates.
// Both children require one common operand. The parent has no local right
// to that operand even when its reservation must account for it.
const inputs={request:'input'};
const models={
  signal:{inputs,nodes:[[['x','y'],'separate','request']],observations:{observe:'y',advance:'x'}},
  first:{inputs,nodes:[[['x'],'reduce','request']],observations:{left:'x'}},
  second:{inputs,nodes:[[['x'],'smooth','request']],observations:{right:'x'}},
  leaf:{inputs,nodes:[[['x'],'project','request']],observations:{shared:'x'}}
};
const call=(...results)=>({args:['input'],results});
const port=(group,...invokes)=>({type:'measurement',reads:[group],invokes});
const delegate=observation=>({observation,inputs:['input'],result:'measurement'});
const domain={
  operations:{separate:call(port('base'),port('gain','L','R')),
    smooth:call(port('right','S')),reduce:call(port('left','S')),project:call(port('common'))},
  entries:Object.fromEntries(Object.entries(models).map(([name,{observations}])=>[name,
    {inputs:['input'],outputs:Object.fromEntries(Object.keys(observations).map(key=>[key,'measurement']))}])),
  boundaryGroups:{},activation:[],delegates:{L:delegate('left'),R:delegate('right'),S:delegate('shared')},
  traversal:{inputs:['input'],observe:'measurement',advance:'measurement'}
};
const sequence={intermediate:'observe',terminal:{advance:'advance',observe:'observe'}};
const roles=['base','gain','left','right','common'];
const relations={reads:Object.fromEntries(roles.map(p=>[p,[p]])),ports:roles,
  boundaries:{},groups:{},inputs:{},conditional:[]};
const link=(scope,graphs=models)=>decoderPrograms(graphs,relations,scope,sequence);
const compiled=link(domain);
// Compare the canonical bytes before hashing. A change of local binder
// leaves demand unchanged. A change of live ordinal must remain visible
// even when type, read set and children are identical.
const canonical=(graphs,spec=domain)=>demandAddress(link(spec,graphs),spec,bytes=>bytes.toString());
const renamed=structuredClone(models);
renamed.signal.nodes[0][0]=['low','high'];
renamed.signal.observations={advance:'low',observe:'high'};
assert.equal(canonical(renamed),canonical(models));
const twins=structuredClone(domain);
twins.operations.separate.results=Array.from({length:2},()=>({...port('gain','L','R'),reads:['base','gain']}));
const exchanged=structuredClone(models);
exchanged.signal.observations={advance:'y',observe:'x'};
assert.notEqual(canonical(models,twins),canonical(exchanged,twins));

const regions=Object.fromEntries([...compiled].map(([k,p])=>[k,p.footprint]));
assert.deepEqual(regions.observe,['common','gain','left','right']);
assert.deepEqual(regions.advance,['base']);
assert.deepEqual(compiled.get('observe').accesses[0].reads,['gain']);
const body=emitDecoder(compiled,roles,relations,domain);
inspectScopes(body,models,relations,domain,sequence,regions);
const dimensions=Object.fromEntries(roles.map(k=>[k,[1,1,1,0]]));
const priced=profiles(([{operands}])=>operands.length,compiled,{
  advance:{intermediate:sequence.intermediate,terminal:sequence.terminal.advance},
  observe:{intermediate:sequence.intermediate,terminal:sequence.terminal.observe}},
  {hidden:1,streams:1,phase:0,selected:1,stages:[dimensions]});
assert.deepEqual(priced.peaks,{advance:1,observe:4});
assert.deepEqual(sharedRuns(compiled,roles.map((k,i)=>[k,i,1,1,0]),1,relations,domain,sequence),[[0,roles.length]]);
for(const edit of [
  d=>d.delegates.S.inputs=[],
  d=>d.delegates.S.result='unknown',
  d=>d.delegates.S.observation='missing',
  d=>d.operations.project.results[0].invokes.push('S'),
  d=>d.operations.project.results[0].invokes.push('R'),
  d=>d.operations.project.results[0].reads=['unknown'],
  d=>d.operations.separate.results.pop(),
  d=>d.operations.separate.results[1].invokes.pop(),
  d=>delete d.operations.reduce.results[0].invokes,
  d=>d.operations.smooth.results[0].invokes.push('S'),
  d=>d.activation.push('unowned'),
  d=>d.operations.project.results[0].callback='undeclared'
]){
  const invalid=structuredClone(domain);
  edit(invalid);
  assert.throws(()=>link(invalid),assert.AssertionError);
}
const shifted=structuredClone(domain);
shifted.operations.separate.results.reverse();
assert.deepEqual(link(shifted).get('advance').footprint,regions.observe);
assert.throws(()=>inspectScopes(body,models,relations,shifted,sequence,regions),/privilege/);
console.log('Matched shared diamond and equal-type outputs against placement and acquisition');

const load=file=>JSON.parse(readFileSync(file));
const model=name=>load('system/'+name+'.json').admission.prismModel.facets.desiredState.execution;
const decoder=model('decoder'),workloads=model('console').workloads;
const scope=decoder.equivalence.substitutions.scope.domain;
const graph=decoderPrograms(workloads,decoder.relations,scope,decoder.runtime.sequence);
const physical=readFileSync('.local/system/workloads.rs','utf8');
const captured=Object.fromEntries([...graph].map(([k,p])=>[k,p.footprint]));
const check=(source,views)=>inspectScopes(source,workloads,decoder.relations,scope,
  decoder.runtime.sequence,views);
const actual=check(physical,captured);
let edits=0;
for(const hit of physical.matchAll(/WorkingSet::new\(&\[([^\]]*)\]/g)){
  const parts=hit[1]?hit[1].split(','):[];
  for(const role of decoder.relations.ports){
    const port='Port::'+role;
    const revise=parts.includes(port)?parts.filter(r=>r!==port):parts.concat(port);
    const text=physical.slice(0,hit.index)+
      'WorkingSet::new(&['+revise.join(',')+']'+physical.slice(hit.index+hit[0].length);
    assert.throws(()=>check(text,captured),assert.AssertionError);
    edits++;
  }
}
for(const [key,ports] of Object.entries(captured)){
  for(const p of decoder.relations.ports){
    const changed=ports.includes(p)?ports.filter(r=>r!==p):ports.concat(p).sort();
    assert.throws(()=>check(physical,{...captured,[key]:changed}),/incorrect planning extent/);
    edits++;
  }
}
console.log('Independently reconciled',actual.size,'observations and rejected',edits,'physical access changes');

let bindings=0;
for(const match of physical.matchAll(/^const \w+:(?:Port=|\[Port;).*;$/gm)){
  const line=match[0];
  assert.throws(()=>check(physical.replace(line,''),captured),/incomplete access bindings/);
  assert.throws(()=>check(physical.replace(line,line+'\n'+line),captured),/wrong access binding/);
  for(const port of line.matchAll(/Port::(\w+)/g)){
    const wrong=decoder.relations.ports.find(p=>p!==port[1]);
    const start=match.index+port.index;
    assert.throws(()=>check(physical.slice(0,start)+'Port::'+wrong+
      physical.slice(start+port[0].length),captured),/wrong access binding/);
    bindings++;
  }
  bindings+=2;
}
assert.throws(()=>check(physical.replace(/let _v\d+ = \$p\d+;/,
  '$&\nlet _v'+physical.length+' = $p0;'),captured),/duplicate input binding/);
assert.throws(()=>check('fn extra() {}\n'+physical,captured),/unbound declaration/);
console.log('Rejected',bindings,'export changes, duplicate input and unknown code');
