import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {chain} from '../system/chain.mjs';
import {stageTable,walk} from '../system/walk.mjs';
import {decoderPrograms} from '../system/scope.mjs';
import {runtimeCompiler} from '../system/contract.mjs';
import {inspect,walkFlow} from './walk-flow.mjs';

const read=path=>JSON.parse(readFileSync(path));
const {admit,kappa}=await runtimeCompiler(resolve(process.env.HARNESS||'../..'));
const model=admit(read('system/decoder.json'));
const {relations,runtime,equivalence}=model.execution;
const {scope,walk:rule}=equivalence.substitutions;
const programs=decoderPrograms(admit(read('system/console.json')).execution.workloads,relations,
  scope.domain,runtime.sequence);
const compile=d=>walk(runtime.sequence,relations.definitions,programs,scope.domain.traversal,d);
const linked=readFileSync('.local/system/machine.rs','utf8');
const project=compile(rule.domain);
assert.ok(linked.startsWith(project.source+'\n'));
const bound=new Set(['scope.linked','record.verified']);
function bind(key,value,parents){
  assert.ok(!bound.has(key)&&parents.every(x=>bound.has(x)));
  bound.add(key);
  return key;
}
const file='.local/system/machine.rs';
const prior=read('checks/effects/continuation.json');
const physical={[file]:linked};
const planning=read('checks/effects/planning.json');
walkFlow(bind,kappa,model,physical,prior,planning);
const inverse=source=>inspect(rule.domain,runtime.sequence,source,name=>name,'root');
assert.deepEqual(inverse(linked).trace,project.trace);
assert.equal(inverse(linked).code,project.source);
let changes=0;
for(const [i,line] of linked.split('\n').entries()){
  if(line.startsWith('enum Change'))break;
  if(!line.startsWith('        ')||line.includes('->usize{'))continue;
  const lines=linked.split('\n');
  lines[i]+='unaccounted();';
  assert.throws(()=>inverse(lines.join('\n')));
  changes++;
}
for(const change of [
  d=>d.axes.reverse(),d=>d.path.reverse(),d=>d.publish='beforeSuccess',
  d=>d.rows[2]=d.rows[3],d=>d.rows[3]=d.rows[2],
  d=>d.graphs.traverse.edges[2].body.edges[1][1]=['rowCount','hidden'],
  d=>d.graphs.traverse.edges[2].bind.reverse(),
  d=>d.graphs.traverse.edges[2].body.edges[3][0]='frame',
  d=>d.graphs.restore_path.edges[2].carry[1]='first',
  d=>d.graphs.restore_path.edges[2].body.observe='token',
  d=>d.graphs.restore_path.edges[2].body.edges[0][1].reverse(),
  d=>d.graphs.restore_path.edges[2].body.edges[2][1][3]=['states','self'],
  d=>d.graphs.restore_path.edges[2].body.edges[2][1].pop(),
  d=>d.graphs.restore_path.edges[2].body.edges.push(['unused',['empty']]),
  d=>d.graphs.restore_path.edges[2].bind[0]='outside()',
  d=>d.graphs.advance_state.edges[1][1][3][0]='unresolved',
  d=>d.graphs.prepare_attention.observe.pop(),d=>delete d.graphs.traverse,
  d=>d.graphs.traverse.edges[2].domain=['pending','input','first']
]){
  const graph=structuredClone(rule.domain);
  change(graph);
  assert.throws(()=>compile(graph));
}
// A legal type is insufficient. Publication before replay and an altered
// terminal condition must fail the independent artifact verification.
for(const mutate of [
  g=>g.restore_path.edges[2].body.edges.splice(2,2,...g.restore_path.edges[2].body.edges.slice(2).reverse()),
  g=>g.traverse.edges[2].body.edges[0][1][1][2]=['empty'],
  g=>g.advance_state.edges[1][1][1][0]='conditional'
]){
  const domain=structuredClone(rule.domain);
  mutate(domain.graphs);
  const alternate=compile(domain);
  assert.notEqual(project.source,alternate.source);
  assert.throws(()=>inverse(linked.replace(project.source,alternate.source)));
  assert.throws(()=>inspect(domain,runtime.sequence,linked,k=>k,'root'));
}
const table=[{layer:0,conditional:true,recurrent:false,ports:['z']},
  {layer:1,conditional:false,recurrent:true,ports:['y','z']}];
const geometry={stages:[{z:[]},{z:[],y:[]}],scan:{},recurrence:{}};
assert.ok(stageTable(table,geometry).endsWith('[(0,true,false),(1,false,true)];'));
for(const change of [t=>t.reverse(),t=>t.pop(),t=>t[1].ports.pop(),t=>t[1].recurrent=false,
  t=>t[0].recurrent=true,t=>t[0].conditional=1]){
  const t=structuredClone(table);
  change(t);
  assert.throws(()=>stageTable(t,geometry));
}
console.log('Matched',project.trace.flatMap(([,v])=>v).length,'linked traversal operations and refused',
  changes,'extra physical statements');

// Unrelated physical domain. Each row contributes to a noncommuting
// ordered difference. The result carries across a suffix boundary.
const axes={data:'samples',start:'extent',initial:'extent'};
const abi={
  suffix:['samples extent','extent extent','span','(@,&@)'],
  distance:['extent extent','extent','method','abs_diff'],
  limit:['extent extent','extent','method','min']
};
const graph={edges:[{domain:['suffix','data','start'],bind:['index','sample'],
  carry:['total','initial'],body:{edges:[],observe:['distance','total',['limit','sample','index']]}}],
  observe:'total'};
const {source}=chain(graph,axes,'extent',abi);
if(process.argv[2]){
  const input='fn scan(data:&[usize],start:usize,initial:usize)->usize{\n'+source+'\n}\n'+
    'fn main(){for n in 0..40usize {let xs=(0..n).rev().collect::<Vec<_>>();'+
    'for s in 0..=n{for k in 0..=n{let mut r=k;for i in s..n{r=r.abs_diff(i.min(xs[i]));}'+
    'assert_eq!(scan(&xs,s,k),r);}}}}';
  writeFileSync(process.argv[2],input,{flag:'wx'});
}
