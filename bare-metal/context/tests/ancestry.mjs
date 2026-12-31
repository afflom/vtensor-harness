import assert from 'node:assert/strict';
import {existsSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {runtimeCompiler} from '../system/contract.mjs';
import {compile,reconcile,adapter,unit} from '../system/ancestry.mjs';
import {sources} from './recording-flow.mjs';
import {regions} from '../system/regions.mjs';
import {ancestryFlow,inspectAncestry,recoverAncestry} from './ancestry-flow.mjs';

const {admit,kappa}=await runtimeCompiler(process.env.HARNESS);
const read=file=>JSON.parse(readFileSync(file));
const decoder=admit(read('system/decoder.json'));
const rule=decoder.execution.equivalence.substitutions.ancestry;
const files=sources();
const dirs=readdirSync('checks').map(n=>'checks/'+n+'/');
const previous=dirs.filter(p=>existsSync(p+'continuation.json')&&kappa(readFileSync(p+'continuation.json'))===rule.evidence);
assert.equal(previous.length,1);
const old=readFileSync(previous[0]+'paths.rs','utf8');
const archives=dirs.filter(p=>existsSync(p+'result.json')&&read(p+'result.json').decoder===decoder.modelKappa);
if(process.argv[2]==='--linked')archives.splice(0,archives.length,'.local/system/');
assert.equal(archives.length,1);
const receipt=read(archives[0]+'continuation.json');
const {source,resolution,proof}=compile(rule.domain,kappa);
assert.equal(resolution,rule.resolution);
assert.equal(source,files[unit]);
const count=reconcile(old,files[adapter],source);
const keys=new Set(['continuity.ancestry','frontier.closed']);
const bind=(id,_,deps)=>{
  assert.ok(!keys.has(id)&&deps.length&&deps.every(key=>keys.has(key)));
  keys.add(id);
  return id;
};
assert.equal(ancestryFlow(bind,kappa,decoder,files,receipt),'ancestry.closed');
const inspect=(d,s)=>inspectAncestry(d,s,id=>id,'root').proof;
assert.deepEqual(inspect(rule.domain,source),proof);
const shuffled=structuredClone(rule.domain);
for(const graph of Object.values(shuffled.graphs))
  graph.nodes=Object.fromEntries(Object.entries(graph.nodes).reverse());
assert.deepEqual(compile(shuffled,kappa),{source,resolution,proof});
assert.deepEqual(inspect(shuffled,source),proof);
// Individual malformed graphs fail before emission, independent of a seal.
const malformed=[
  d=>delete d.graphs.get,
  d=>delete d.authority.publish.account,
  d=>d.authority.touch.stamp.reverse(),
  d=>d.graphs.touch.nodes.refresh.prior='refresh',
  d=>d.graphs.resolve.nodes.split.bind=['last','last'],
  d=>delete d.graphs.resolve.nodes.split.missing,
  d=>d.graphs.resolve.nodes.walk.each='request',
  d=>d.graphs.terminal.nodes.locate.value.pop(),
  d=>d.graphs.publish.nodes.index.value[1][1]=['edges','self'],
  d=>d.graphs.prune.nodes.release.until=['bytes','self'],
  d=>d.graphs.prune.nodes.release.withdraw=['edges','self'],
  d=>d.graphs.prune.nodes.release.body.nodes.debit.value[2]=['charge','unresolved']
];
for(const mutate of malformed){
  const domain=structuredClone(rule.domain);
  mutate(domain);
  assert.throws(()=>compile(domain,kappa),undefined,String(mutate));
}
// Generate a missing-definition and a self-dependency test at every
// declared node, including the branches never taken by a reference run.
function* entries(graph,path){
  for(const [name,node] of Object.entries(graph.nodes)){
    const next=[...path,'nodes',name];
    yield next;
    for(const [key,child] of Object.entries(node))
      if(child?.nodes)yield* entries(child,[...next,key]);
  }
}
let obligations=0;
for(const [method,graph] of Object.entries(rule.domain.graphs)){
  for(const path of entries(graph,[method])){
    const domain=structuredClone(rule.domain);
    const table=path.slice(0,-1).reduce((t,key)=>t[key],domain.graphs);
    const name=path.at(-1);
    table[name].prior=name;
    assert.throws(()=>compile(domain,kappa),/cyclic local dependency/);
    delete table[name];
    assert.throws(()=>compile(domain,kappa),/unresolved region|empty/);
    obligations++;
  }
}
assert.equal(obligations,proof.reduce((n,[,,events])=>n+events.length,0));
// These are type-correct alternatives with consistent new hashes. Neither
// recovery of the original graph nor agreement with history may be inferred
// from the changed program's own receipt.
const changed=[
  g=>g.default.nodes.result.observe[3]=['one'],
  g=>g.touch.nodes.refresh.yes.nodes.release.value[1][2][1][1]='request',
  g=>g.resolve.nodes.start.value[1]=['one'],
  g=>g.resolve.nodes.observe.branch.nodes.live.select[2]=['zero'],
  g=>g.resolve.nodes.walk.body.nodes.live.yes.nodes.anchor.value[2]=['root'],
  g=>g.publish.nodes.advance.value[2][2]=['zero'],
  g=>g.publish.nodes.claim.value[2][2]=['zero'],
  g=>g.prune.nodes.release.while[1]=['next','self'],
  g=>g.prune.nodes.release.body.nodes.debit.value[1]=['next','self']
];
for(const mutate of changed){
  const copy=structuredClone(rule);
  mutate(copy.domain.graphs);
  const projection=compile(copy.domain,kappa);
  assert.notEqual(projection.resolution,resolution);
  const forged=structuredClone(receipt);
  forged.witness.ancestry.resolution=copy.resolution=projection.resolution;
  forged.witness.ancestry.unit=forged.artifacts[unit]=kappa(Buffer.from(projection.source));
  assert.throws(()=>reconcile(old,files[adapter],projection.source),/changed ancestry/);
  assert.throws(()=>inspect(rule.domain,projection.source));
  assert.throws(()=>recoverAncestry(kappa,copy,{...files,[unit]:projection.source},forged),/changed prefix relation/);
}
const lines=source.trimEnd().split('\n');
for(const i of lines.keys()){
  const edited=lines.map((line,n)=>n===i?line+'!':line).join('\n')+'\n';
  assert.throws(()=>reconcile(old,files[adapter],edited));
  assert.throws(()=>recoverAncestry(kappa,rule,{...files,[unit]:edited},receipt),/changed prefix relation/);
}
console.log('Recovered',count,'ancestry tokens,',obligations,'node removals and cycles. Rejected',malformed.length,'invalid graphs,',
  changed.length,'readdressed substitutions and',lines.length,'individual line changes');

// A different relationship over a different ordered carrier. A sampling
// frame specifies an inclusive horizon and zero or more readings. Consume
// scheduled corrections through the horizon. Preserve all later events.
const vocabulary={
  sample:['frame','optional:&time,each:&quantity','method','split_first'],
  series:['meter','ordered','field','corrections'],
  ordered:['','ordered','ordered','front','pop_front',['time','quantity']],
  vacant:['ordered','flag','method','is_empty'],
  nonempty:['flag','flag','not'],
  later:['time time','flag','binary','>'],
  apply:['quantity quantity','quantity','member','checked_add']
};
const accumulate=x=>({root:'add',nodes:{add:{prior:null,update:'total',successor:['apply','total',x]}}});
const timeline={root:'result',nodes:{
  input:{prior:null,project:['sample','frame'],bind:['end','values'],
    missing:{root:'none',nodes:{none:{prior:null,observe:'total'}}}},
  readings:{prior:'input',each:'values',bind:['value'],body:accumulate('value')},
  settle:{prior:'readings',withdraw:['series','meter'],while:['nonempty',['vacant',['series','meter']]],
    bind:['instant','change'],until:['later','instant','end'],body:accumulate('change')},
  result:{prior:'settle',observe:'total'}
}};
const lower=g=>regions(g,{frame:'frame',meter:'meter',total:'quantity'},'quantity',vocabulary,{},'held','held',true);
const wrong=structuredClone(timeline);
wrong.nodes.settle.body.nodes.add.successor[2]='instant';
assert.throws(()=>lower(wrong),/invalid|wrong|expected/);
const body=lower(timeline).source;
if(process.argv[2] && process.argv.at(-1)!=='--linked')writeFileSync(process.argv.at(-1),'{'+body+'}');
