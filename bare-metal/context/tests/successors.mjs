// Model mutations, physical mutations and unrelated state families.
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {resolveEffects,effectIdentity} from '../system/successors.mjs';
import {recordBinding} from '../system/equivalence.mjs';
import {layout,lowerWrites,writers} from '../system/records.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
import {resolveProjection} from '../system/projections.mjs';
import {recordingFlow,sources} from './recording-flow.mjs';

const harness=resolve(process.env.HARNESS||'../..');
const {admit,kappa}=await runtimeCompiler(harness);
const model=admit(JSON.parse(readFileSync('system/decoder.json')));
const {runtime,equivalence}=model.execution;
const {domain,resolution}=equivalence.substitutions.successors;
const {plans}=await resolveProjection(harness);
const graph=resolveEffects(runtime,plans,domain);
assert.equal(effectIdentity(graph,kappa),resolution);
import {reviewObservation as reconcile} from './publication-flow.mjs';
const body='.local/system/machine.rs',caller='src/decode.rs';
// Offline proofs start from a clean source tree and the released receipt.
// The linked check separately requires exact agreement with the build.
const records=readdirSync('checks').map(k=>'checks/'+k+'/').filter(dir=>
  existsSync(dir+'result.json')&&JSON.parse(readFileSync(dir+'result.json')).decoder===model.modelKappa);
assert.equal(records.length,1,'missing or ambiguous recording evidence');
// Recover the earlier writer implementation, but check its preservation
// against the complete current continuation class. A later platform can
// retain a writer without being its own predecessor.
const lineage=JSON.parse(readFileSync(records[0]+'continuation.json'));
const {receipt,programs:physical}=reconcile(kappa,model,sources(),lineage,
  JSON.parse(readFileSync(records[0]+'planning.json')));
const check=(programs,files,proof,history=lineage)=>{
  const steps=new Set(['continuity.recording']);
  const bind=(id,value,needs)=>{
    assert.ok(!steps.has(id)&&needs.every(k=>steps.has(k)));
    steps.add(id);
    return id;
  };
  const id=recordingFlow(bind,kappa,model,programs,files,proof,history);
  assert.equal(id,'record.verified');
};
check(plans,physical,receipt);
for(const change of [
  x=>x.modelKappa=x.root,
  x=>x.root=x.continuation,
  x=>x.artifacts[caller]=x.artifacts[body],
  x=>x.witness.recording.resolution=x.root,
  x=>x.witness.members.reverse(),
  x=>x.witness.members.shift()
]){
  const altered=structuredClone(lineage);
  change(altered);
  assert.throws(()=>check(plans,physical,receipt,altered),assert.AssertionError);
}
const prior=recordBinding(model.execution,kappa,{plans,body:physical[body],producer:physical[caller]});
assert.deepEqual(prior,receipt.witness.recording);

const permutations=xs=>xs.length===0?[[]]:xs.flatMap((x,i)=>
  permutations(xs.filter((_,j)=>j!==i)).map(tail=>[x,...tail]));
let count=0;
function refuse(path,from,to){
  const corrupt={...physical,[path]:physical[path].replace(from,to)};
  assert.notEqual(corrupt[path],physical[path]);
  // Also alter the artifact and witness hashes. Neither the original source
  // nor the sealed predecessor can be substituted by a self-consistent edit.
  const forged=structuredClone(receipt);
  forged.artifacts[path]=forged.witness.recording.after[path]=kappa(Buffer.from(corrupt[path]));
  assert.throws(()=>check(plans,corrupt,forged));
  assert.throws(()=>recordBinding(model.execution,kappa,{plans,body:corrupt[body],producer:corrupt[caller]}));
  count++;
}
for(const match of physical[caller].matchAll(/\.record_\w+\(([^)]+)\);/g)){
  const values=match[1].split(', ');
  for(const permuted of permutations(values)){
    const edited=permuted.join(', ');
    if(edited!==match[1])refuse(caller,match[0],match[0].replace(match[1],edited));
  }
}
for(const [from,to] of [
  ['keys:p1','keys:p2'],['index:p2.clone()','index:p2'],['[p0, p1]','[p1, p0]'],
  ['p0:&[f16]','p0:&[f32]'],['self.conditioning.push','self.stages.push'],
  ['keys,decays,corrections);','keys,corrections,decays);'],
  ['KERNEL-1,remaining','KERNEL,remaining'],['self.stages.len()','self.stages.capacity()'],
  ['if COMPRESSION[i]!=0','if COMPRESSION[i]==0'],['.split_at(context::KV)','.split_at(0)'],
  ['assert_eq!(state.kv.count,pos);',''],['.push(COMPRESSION[i].max(1),k,v)','.push(1,v,k)'],
  ['allocation::<Change>(STAGES.len())','0']
])refuse(body,from,to);
console.log('Rejected',count,'physical changes including all nonidentity producer permutations');

const bad=[
  ({d})=>d.records.Attention.refinements[0].program='attention',
  ({d})=>d.records.Attention.bindings.indexed.append='pool',
  ({d})=>d.records.Delta.payload.raw.parts=['normalizedKey'],
  ({d})=>d.records.Delta.payload.keys.mode='alias',
  ({d})=>d.records.Delta.payload.corrections.domain.reverse(),
  ({d})=>d.effects.convolution.state=d.effects.innovation.state,
  ({d})=>d.effects.innovation.realization.target=d.effects.convolution.realization.target,
  ({d})=>d.effects.extra=d.effects.innovation,
  ({d})=>delete d.effects.pool,
  ({p})=>p.recurrent.successors.reverse(),
  ({p})=>p.indexed.successors.reverse(),
  ({p})=>p.indexed.successors[1].input=p.indexed.successors[0].input,
  ({p})=>p.condition.successors.pop(),
  ({p})=>p.condition.plan[p.condition.successors[1].step].sources.reverse().push('other'),
  ({p})=>p.recurrent.inputs[p.recurrent.successors[0].input].kind='value',
  ({p})=>p.recurrent.plan[p.recurrent.successors[0].step].key='alias',
  ({r})=>r.successors.recurrent.delta.reverse(),
  ({r})=>r.changes.Delta.decays[0]='f16',
  ({r})=>delete r.successors.indexed.poolKeys
];
const stateGraphs=Object.fromEntries(Object.entries(plans).map(([name,p])=>[name,{
  inputs:p.inputs.map(({key,type,index,kind})=>({key,type,index,kind})),successors:p.successors,
  plan:p.plan.map(({key,type,operation,meaning,sources})=>({key,type,operation,meaning,sources}))
}]));
for(const mutate of bad){
  const candidate=structuredClone({d:domain,p:stateGraphs,r:runtime});
  mutate(candidate);
  const {p,d,r}=candidate;
  assert.throws(()=>assert.equal(effectIdentity(resolveEffects(r,p,d),kappa),resolution),String(mutate));
}
const wrong=structuredClone(graph);
wrong.effects.innovation.realization.kind='arbitrary';
assert.throws(()=>lowerWrites(wrong.products.find(p=>p.key==='Delta').actions,wrong.effects,
  model.execution.relations),/unknown physical effect/);
console.log('Refused',bad.length,'semantic changes and unsupported realization');

// Independent register bank. Each successor overwrites a separate cell.
// The full observation extends a shared prefix by one additional write.
// The abstract resolver has no limit on the number of cells or variants.
function registerBank(width){
  const records={},effects={},changes={},successors={},programs={},steps={};
  const domain={records,effects},sequence={prelude:'sample',steps};
  const runtime={changes,successors,sequence};
  for(const [entry,size] of [['sample',1],['partial',width],['complete',width+1]]){
    const key=entry==='sample'?entry:'measurement';
    const fields=changes[key]??={};
    const product=records[key]??={selector:'registers',base:entry,refinements:[],
      payload:{},bindings:{},guards:[]};
    if(entry!==product.base)product.refinements.push({when:'observe',program:entry});
    if(entry!=='sample')steps[entry]=key;
    const bindings=product.bindings[entry]={};
    const args=successors[entry]={};
    const p=programs[entry]={inputs:[],plan:[],successors:[]};
    for(let i=0;i<size;i++){
      const target='cell'+i,port='word'+i,op='put'+i;
      const type='integer',operation='write'+i;
      p.inputs.push({index:i,kind:'state',key:target,type});
      p.plan.push({meaning:JSON.stringify({primitive:op}),key:op,type,operation,sources:[port]});
      p.successors.push({input:i,step:i});
      bindings[op]=op;
      args[op]=[port];
      effects[op]={operation,state:type,realization:{kind:'register',target},operands:[port]};
      const shape=fields[port]=['i32','scalar'];
      product.payload[port]={mode:'move',domain:shape,parts:[port]};
    }
  }
  const result=resolveEffects(runtime,programs,domain);
  const sum=result.products.find(p=>p.key==='measurement');
  assert.equal(sum.actions.length,width);
  assert.deepEqual(sum.branches[0].extra,['word'+width]);
  assert.deepEqual(sum.fields,Object.keys(changes.measurement));
  assert.throws(()=>layout(result));
  assert.throws(()=>writers(result));
}
for(const n of [1,2,17,257])registerBank(n);
console.log('Resolved unrelated register products and refused an incompatible physical carrier');
