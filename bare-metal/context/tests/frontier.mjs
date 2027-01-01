import assert from 'node:assert/strict';
import {existsSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {resolveProjection} from '../system/projections.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
import {exclusiveEffects,regions} from '../system/regions.mjs';
import {linkEvents,projectFrontier,caller,unit,selector,choiceUnit} from '../system/frontier.mjs';
import {frontierBinding} from '../system/equivalence.mjs';
import {frontierFlow,inspect,recover} from './frontier-flow.mjs';

const root=resolve(process.env.HARNESS||'../..');
const {plans}=await resolveProjection(root);
const {admit,kappa}=await runtimeCompiler(root);
const model=admit(JSON.parse(readFileSync('system/decoder.json')));
const x=model.execution;
const {frontier:rule}=x.equivalence.substitutions;
const {graphs,lifecycle,readout}=rule.domain;
const {code,winner,proof,resolution}=projectFrontier(x,plans,kappa);
const producer=readFileSync(caller,'utf8');
const files=Object.fromEntries([caller,unit,choiceUnit,selector].map(path=>[path,readFileSync(path,'utf8')]));
assert.equal(winner,files[choiceUnit]);
const physical=projectFrontier(x,plans,kappa,x.equivalence.substitutions.grants.domain).code;
import {reviewObservation as reconcile} from './publication-flow.mjs';
import {sources} from './recording-flow.mjs';
import {erase,lift} from './grant-flow.mjs';
assert.equal(erase(physical),code);
const implementation=readFileSync('.local/system/grants.rs','utf8');
const {cuts:requirements,writes}=x.equivalence.substitutions.grants.domain;
assert.deepEqual(lift(implementation,writes),requirements);
for(const [from,to] of [['n<=self.observe','n<self.observe'],['n-1','n'],['self.observe==0','self.advance==0'],
  ['$plan.window','$plan.index'],['!$kind','$kind'],['ROW','ATTENTION_IDX'],
  ['.checked_add(INNER)?',''],['EMBEDDING_NGRAM','EMBEDDING_KERNEL'],
  ['available.checked_sub(','available.saturating_sub('],['Some(k)=>n.min(k)','Some(k)=>n.max(k)'],
  ['.checked_add(scores)',''],['.checked_add(transport)',''],['limit>1','limit>2']]){
  assert.throws(()=>assert.deepEqual(lift(implementation.replace(from,to),writes),requirements));
}
assert.equal(resolution,rule.resolution);
assert.deepEqual(proof.map(([name,terms,nodes])=>[name,terms.length,nodes.length]),
  [['new',9,1],['advance',51,10],['generate',94,38],['complete',154,57],['infer',2,1],['predict',61,18],['winner',8,3]]);
const records=readdirSync('checks').map(k=>'checks/'+k+'/').filter(dir=>
  existsSync(dir+'result.json')&&JSON.parse(readFileSync(dir+'result.json')).decoder===model.modelKappa);
assert.equal(records.length,1,'missing or ambiguous recording evidence');
const sealed=JSON.parse(readFileSync(records[0]+'continuation.json'));
const actual=sources();
const inventory=JSON.parse(readFileSync(records[0]+'planning.json'));
const {receipt,programs}=reconcile(kappa,model,actual,sealed,inventory);
assert.equal(physical,programs[unit]);
import {physical as dispatchRows} from '../system/observation.mjs';
const joins=readFileSync('.local/system/joins.rs','utf8');
assert.equal(dispatchRows(x,joins,physical),actual[unit]);
for(const injection of ['rows+=1;','self.first=None;','return;']){
  const forged=structuredClone(sealed);
  const changed=actual[unit].replace('self.count+=part.len();',injection+'self.count+=part.len();');
  forged.witness.delivery.after=forged.artifacts[unit]=kappa(Buffer.from(changed));
  assert.throws(()=>reconcile(kappa,model,{...actual,[unit]:changed},forged,inventory));
}
files[unit]=physical;
import {lower as realizeObservation} from '../system/observation.mjs';
const independent=structuredClone(x);
independent.equivalence.substitutions.observation.ports=[
  {variant:'Identity',kernel:'Identity',view:'identity'}
];
if(process.argv[3])writeFileSync(process.argv[3],realizeObservation(independent,physical));
for(const [path,needle] of [[unit,'index+at'],[unit,'self.count+=part.len()'],[unit,'Key::dense_view(input)'],
  ['src/projection.rs','include!("../.local/system/execution.rs")'],['src/context.rs','decode::observation_extent']]){
  const altered={...actual,[path]:actual[path].replace(needle,'missing')};
  assert.notEqual(altered[path],actual[path]);
  assert.throws(()=>reconcile(kappa,model,altered,sealed,inventory));
}
const witness=frontierBinding(x,kappa,{plans,producer}).proof;
assert.deepEqual(witness,receipt.witness.frontier);
const seen=new Set(['continuity.frontier','walk.closed']);
const link=(key,payload,deps)=>{
  assert.ok(!seen.has(key)&&deps.every(d=>seen.has(d)));
  seen.add(key);
  return key;
};
assert.equal(frontierFlow(link,kappa,model,plans,files,receipt),'frontier.closed');
assert.equal(seen.size,139);
const inverse=body=>inspect(graphs,body,lifecycle,name=>name,'root',readout,winner);
assert.deepEqual(inverse(code).proof,proof);
for(const op of Object.keys(lifecycle.requires)){
  const bad=structuredClone(lifecycle);
  bad.requires[op]=bad.requires[op]==='Running'?'Active':'Running';
  assert.throws(()=>inspect(graphs,code,bad,name=>name,'root',readout,winner),/unauthorized primitive/);
}
for(const [i,line] of physical.split('\n').entries()){
  if(!line.trim())continue;
  const altered=physical.split('\n');
  altered[i]+='!';
  assert.throws(()=>recover(kappa,rule,{...files,[unit]:altered.join('\n')},receipt));
}
for(const [a,b] of [['begin_work','confirm_work'],['pending.is_empty()','true'],
  ['checked_add','wrapping_add'],['pos-end+1','end-pos+1'],['first=pos','first=end'],
  ['paths.terminal(current,id,','paths.terminal(anchor,id,'],
  ['count-observations','count'],['matched==ids.len()','live==ids.len()'],
  ['logits.as_ptr()','inputs.as_ptr()'],['size_of_val(logits.as_slice())','1'],
  ['to_le_bytes','to_be_bytes'],['f.evaluate(op,inputs)','f.evaluate(op,key)'],
  ['emit(piece)','emit(&[])'],['self.restore_path','self.restore_unchecked'],['db.paths=paths','db.paths=Default::default()']]){
  const change=code.replace(a,b);
  assert.notEqual(change,code);
  assert.throws(()=>inverse(change));
  const rewritten=structuredClone(receipt);
  const changed=physical.replace(a,b);
  assert.notEqual(changed,physical);
  rewritten.artifacts[unit]=rewritten.witness.frontier.projection=kappa(Buffer.from(changed));
  assert.throws(()=>recover(kappa,rule,{...files,[unit]:changed},rewritten),/changed region tokens|absent or ambiguous admission site/);
}
for(const k of Object.keys(witness)){
  const wrong=structuredClone(receipt);
  wrong.witness.frontier[k]=null;
  assert.throws(()=>recover(kappa,rule,files,wrong));
}
assert.throws(()=>frontierBinding(x,kappa,{plans,producer:producer+'\n'}));
const edit=change=>{
  const next=structuredClone(x);
  const domain=next.equivalence.substitutions.frontier.domain;
  change(domain,domain.graphs.generate.nodes.outcome.recurrence.nodes);
  return projectFrontier(next,plans,kappa);
};
assert.deepEqual(edit(d=>{
  for(const g of Object.values(d.graphs))g.nodes=Object.fromEntries(Object.entries(g.nodes).reverse());
}),{code,winner,proof,resolution,bindings:projectFrontier(x,plans,kappa).bindings});
for(const mutation of [
  (d,n)=>n.acquire.prior='scope',
  (d,n)=>n.successor.prior='absent',
  (d,n)=>n.acquire.value=['confirm','life'],
  (d,n)=>n.terminal.defined='pos',
  (d,n)=>n.cursor.successor='pending',
  (d,n)=>n.extra={prior:null,observe:'pos'},
  (d,n)=>n.limit.select=['empty','absent'],
  d=>delete d.lifecycle.requires.capture,
  d=>d.lifecycle.transitions.confirm.reverse(),
  d=>d.source.port='absent'
])assert.throws(()=>edit(mutation));
// Fail independently at ownership, type and reachability boundaries.
const requests=change=>edit(d=>{
  const n=d.graphs.complete.nodes;
  change(n,n.observed.yes.nodes.consume.body.nodes);
});
for(const [change,reason] of [
  [n=>{delete n.release;n.outcome.prior='settlement'},/unsettled capability/],
  [n=>{n.release.value=['dispatch','life']},/unsettled capability/],
  [n=>{n.bytes.value=['attempt',['remaining',['context'],['length','ids']],['error']]},
    /unsettled fallible expression/],
  [(n,v)=>v.present.missing.nodes.edge_0.leave='tip',/unbound iteration exit/],
  [(n,v)=>v.successor.update='ghost',/missing writable slot/],
  [(n,v)=>v.parent.successor='id',/unresolved dependency/],
  [(n,v)=>v.outcome.successor=['absent'],/unsettled capability|unauthorized effect/],
  [n=>n.unresolved.yes.nodes.restore.yes.nodes.dispatch.value=['confirm','life'],/unauthorized effect/]
])assert.throws(()=>requests(change),reason);
// A wrong parent is type correct. Even a new, self-consistent resolution
// digest cannot authorize this change to the predecessor relation.
const altered=structuredClone(x);
const replacement=altered.equivalence.substitutions.frontier;
replacement.domain.graphs.complete.nodes.observed.yes.nodes.consume.body.nodes.successor.successor[2]='anchor';
replacement.resolution=projectFrontier(altered,plans,kappa).resolution;
assert.notEqual(replacement.resolution,resolution);
assert.throws(()=>frontierBinding(altered,kappa,{plans,producer}),/changed frontier program/);
linkEvents(model,lifecycle);
const changed=structuredClone(model);
changed.cells[changed.states.indexOf('Active')][changed.events.indexOf('dispatch')]=-1;
assert.throws(()=>linkEvents(changed,lifecycle));
for(const change of [
  p=>p.plan[0].select.indices='unresolved',
  p=>p.plan[1].type='other',
  p=>p.plan[1].axes[1]=p.plan[1].axes[0],
  p=>p.plan[1].reduction.push('unadmitted')
]){
  const key=x.runtime.sequence.source;
  const p={...plans[key],plan:structuredClone(plans[key].plan)};
  change(p);
  assert.throws(()=>projectFrontier(x,{...plans,[key]:p},kappa));
}

for(const change of [
  d=>d.readout.order.program=null,
  d=>d.readout.grant=d.source.grant,
  d=>d.readout.port=d.source.port,
  d=>d.lifecycle.returns.predict='Running',
  (_,r)=>r.captures.push('w'),
  (_,r)=>r.captures.pop(),
  (_,r)=>r.captures.push('unknown'),
  (_,r)=>r.inputs[0]='op',
  (_,r)=>r.graph.nodes.provenance.wire.order='native',
  (_,r)=>r.graph.nodes.provenance.input='winner',
  (_,r)=>r.graph.nodes.provenance.consume='choose',
  (_,r)=>r.graph.nodes.outcome.observe='bytes'
])assert.throws(()=>edit(d=>change(d,d.graphs.predict.nodes.resolution.demand)));
for(const [id,change] of [
  ['observation',p=>p.ports.at(-1).axes.reverse()],
  ['observation',p=>p.plan.find(v=>v.key===p.definition).sources.reverse()],
  ['choice',p=>p.plan[0].meaning='{}'],
  ['choice',p=>p.inputs[0].type='other']
]){
  const key=x.runtime.sequence[id],p={...plans[key]};
  for(const field of ["ports","plan","inputs"])p[field]=structuredClone(p[field]);
  change(p);
  assert.throws(()=>projectFrontier(x,{...plans,[key]:p},kappa));
}
for(const [key,change] of [[choiceUnit,winner.replace('id[0]','id[1]')],[selector,files[selector]+' ']]){
  assert.notEqual(change,files[key]);
  const wrong=structuredClone(receipt);
  wrong.artifacts[key]=wrong.witness.frontier.choice[key===selector?'adapter':'unit']=kappa(Buffer.from(change));
  assert.throws(()=>recover(kappa,rule,{...files,[key]:change},wrong));
}
assert.throws(()=>inspect(graphs,code,lifecycle,name=>name,'root',readout,winner.replace('indexed','unchecked')));

// Independent bounded integer recurrence. No provider, layer or token operations.
const abi={
  zero:['','uint','literal','0u32'],one:['','uint','literal','1'],
  exhausted:['uint uint','flag','binary','=='],
  sum:['uint uint','uint','member','checked_add'],
  decrease:['uint uint','uint','member','checked_sub']
};
const graph={root:'iterate',nodes:{
  iterate:{prior:'init',recurrence:{root:'back',nodes:{
    back:{prior:'decrement',again:'join'},
    step:{prior:'test',update:'total',successor:['sum','total','left']},
    decrement:{prior:'step',update:'left',successor:['decrease','left',['one']]},
    test:{prior:null,select:['exhausted','left',['zero']],no:null,
      yes:{root:'result',nodes:{result:{prior:null,observe:'total'}}}}
  }}},
  init:{prior:null,value:['zero'],outputs:['total']}
}};
const compile=g=>regions(g,{left:'uint'},'uint',abi,{},'free');
const sample=compile(graph);
const bad=structuredClone(graph);
bad.nodes.iterate.recurrence.nodes.test.yes.nodes.result={prior:null,again:'direct'};
assert.throws(()=>compile(bad),/without an observation/);
// Give an independent consumer exclusive access to a vector. Stop at
// zero, returning ownership of every remaining value, or drain the input.
const leaseGrammar={...abi,
  take:['slot','numbers','call','core::mem::take'],
  pop:['numbers','optional:uint','method','pop',null,[0]],
  target:['slot','numbers','borrow','*'],
  give:['numbers numbers','effect','assign','=']
};
const effects=exclusiveEffects({take:'take',give:'give',uses:['pop']},{},'free');
const until={root:'output',nodes:{
  claim:{prior:null,value:['take','input'],outputs:['values']},
  start:{prior:'claim',value:['zero'],outputs:['total']},
  seed:{prior:'start',value:['pop','values'],outputs:['next']},
  scan:{prior:'seed',iterate:'next',bind:['number'],body:{root:'consume',nodes:{
    test:{prior:null,select:['exhausted','number',['zero']],no:null,
      yes:{root:'stop',nodes:{stop:{prior:null,leave:'next'}}}},
    add:{prior:'test',update:'total',successor:['sum','total','number']},
    consume:{prior:'add',update:'next',successor:['pop','values']}
  }}},
  restore:{prior:'scan',value:['give',['target','input'],'values'],outputs:[]},
  output:{prior:'restore',observe:'total'}
}};
const borrow=g=>regions(g,{input:'slot'},'uint',leaseGrammar,effects,'free');
const scan=borrow(until);
for(const change of [
  n=>n.scan.body.nodes.test.yes.nodes.stop={prior:null,observe:'total'},
  n=>{n.output.prior='scan';delete n.restore},
  n=>n.scan.body.nodes.consume={prior:'add',value:['give',['target','input'],'values'],outputs:[]}
]){
  const invalid=structuredClone(until);
  change(invalid.nodes);
  assert.throws(()=>borrow(invalid),/unsettled/);
}
// An independently supplied computation and its evidence share one domain.
// An already known difference must not evaluate the checked subtraction.
const demandGrammar={...abi,
  delta:['uint','uint','demand'],
  satisfy:['known uint demand:delta','uint','call','resolve']
};
const subtract=regions({root:'done',nodes:{
  difference:{prior:null,outputs:['value'],value:['satisfy','prior','lhs','request'],
    demand:{port:'delta',bind:'request',inputs:['source'],captures:['rhs'],
      graph:{root:'answer',nodes:{answer:{prior:null,observe:['decrease','source','rhs']}}}}},
  done:{prior:'difference',observe:'value'}
}},{prior:'known',lhs:'uint',rhs:'uint'},'uint',demandGrammar,{},'free');
writeFileSync(process.argv[2],[
  'fn resolve(known:Option<u32>,x:u32,f:impl FnOnce(u32)->u32)->u32{',
  'known.unwrap_or_else(||f(x))}',
  'fn delta(prior:Option<u32>,lhs:u32,rhs:u32)->u32{',subtract.source,'}',
  'fn triangular(mut left:u32)->u32{',sample.source,'}',
  'fn consume(input:&mut Vec<u32>)->u32{',scan.source,'}',
  'fn main(){for n in 0..=1024 {',
  'assert_eq!(delta(None,2*n,n),n);assert_eq!(delta(Some(n),2*n,n),n);',
  'assert_eq!(triangular(n),n*(n+1)/2);',
  'let mut xs=vec![n,0];xs.extend(1..=n);',
  'assert_eq!(consume(&mut xs),n*(n+1)/2);assert_eq!(xs,[n]);',
  'assert_eq!(consume(&mut xs),n);assert!(xs.is_empty());',
  'assert_eq!(consume(&mut xs),0); }}'
].join('\n'),{flag:'wx'});
console.log('Verified causal regions, linked sequence methods, numerical bindings and settlement');
