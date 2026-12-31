import assert from 'node:assert/strict';
import {existsSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {runtimeCompiler} from '../system/contract.mjs';
import {compile,reconcile,adapter,unit} from '../system/residency.mjs';
import {regions} from '../system/regions.mjs';
import {sources} from './recording-flow.mjs';
import {storeFlow,inspectStore,recoverStore} from './residency-flow.mjs';

const {admit,kappa}=await runtimeCompiler(process.env.HARNESS);
const read=file=>JSON.parse(readFileSync(file));
const decoder=admit(read('system/decoder.json'));
const rule=decoder.execution.equivalence.substitutions.residency;
const files=sources();
const dirs=readdirSync('checks').map(n=>'checks/'+n+'/');
const previous=dirs.filter(p=>existsSync(p+'continuation.json')&&kappa(readFileSync(p+'continuation.json'))===rule.evidence);
assert.equal(previous.length,1);
const old=readFileSync(previous[0]+'reuse.rs','utf8');
const archives=dirs.filter(p=>existsSync(p+'result.json')&&read(p+'result.json').decoder===decoder.modelKappa);
assert.equal(archives.length,1);
const receipt=read(archives[0]+'continuation.json');
const {source,resolution,proof}=compile(rule.domain,kappa);
assert.equal(resolution,rule.resolution);
assert.equal(source,files[unit]);
const count=reconcile(old,files[adapter],source);
const keys=new Set(['continuity.residency','product.closed']);
const bind=(id,_,deps)=>{
  assert.ok(!keys.has(id)&&deps.length&&deps.every(key=>keys.has(key)));
  keys.add(id);
  return id;
};
assert.equal(storeFlow(bind,kappa,decoder,files,receipt),'store.closed');
const inspect=(d,s)=>inspectStore(d,s,id=>id,'root').proof;
assert.deepEqual(inspect(rule.domain,source),proof);
const shuffled=structuredClone(rule.domain);
for(const graph of Object.values(shuffled.graphs))
  graph.nodes=Object.fromEntries(Object.entries(graph.nodes).reverse());
assert.deepEqual(compile(shuffled,kappa),{source,resolution,proof});
assert.deepEqual(inspect(shuffled,source),proof);
const negative=[
  g=>delete g.contains,
  g=>g.inventory.root='absent',
  g=>g.ready.nodes.available.observe[0]='unbound',
  g=>g.get.nodes.access.value[2]=['cost','p'],
  g=>g.get.nodes.access.prior='access',
  g=>g.get.nodes.observe.value=['visit',['uses','p'],['epoch','self']],
  g=>g.input_charge.nodes.allocation.observe=['valueExtent','x'],
  g=>g.result_charge.nodes.allocation.observe=['keyExtent','y'],
  (g,r)=>r.owner.value[0]='retire',
  (g,r)=>r.minimum.select[1]='cost',
  (g,r)=>r.marginal.variants.pop(),
  (g,r)=>r.marginal.variants.reverse()[1].tag='full',
  (g,r)=>r.marginal.variants[0].tag='undeclared',
  (g,r)=>r.marginal.variants[1].bind='entry',
  (g,r)=>r.marginal.type='ticks',
  (g,r)=>r.marginal.variants[0].body.nodes.cost={prior:null,finish:true},
  (g,r)=>r.admission.yes.nodes.refuse.observe=['yes'],
  (g,r)=>r.complete.observe=['no'],
  (g,r,s)=>s.exhausted.yes.nodes.exit.finish=false,
  (g,r,s)=>s.ranking.rebind=false,
  (g,r,s)=>s.repay.bind.pop(),
  (g,r,s)=>s.repay.bind[0]='base',
  (g,r,s)=>s.repay.drain='capacity',
  (g,r,s)=>s.repay.while=['exceeds','epoch','capacity'],
  (g,r,s)=>s.repay.body.nodes.owner.value[2]='ranks',
  (g,r,s)=>s.repay.body.nodes.drop={prior:'references',finish:true},
  (g,r,s)=>s.owners.body.nodes.members.body.nodes.ratio.value[2]='benefit',
  (g,r,s)=>s.owners.body.nodes.members.body.nodes.rent.value[1]=['span',['distance','epoch',['last','p']]]
];
for(const edit of negative){
  const d=structuredClone(rule.domain),g=d.graphs;
  edit(g,g.retain.nodes,g.settle.nodes);
  assert.throws(()=>compile(d,kappa),String(edit));
}
for(const method of Object.keys(rule.domain.authority)){
  const d=structuredClone(rule.domain);
  delete d.authority[method];
  assert.throws(()=>compile(d,kappa));
}
const substitutions=[
  g=>(g.inventory.nodes.usage.observe=['product',['shared','self'],['count',['owners','self']]]),
  g=>g.input_charge.nodes.allocation.observe[2][1][1][1]=['itemLayout'],
  (g,r)=>r.available.value=['free','budget',['shared','self']],
  (g,r)=>r.marginal.variants[0].body.nodes.cost.yield=['zero'],
  (g,r)=>r.marginal.variants[1].body.nodes.shared.yield=['keyCharge','x'],
  (g,r)=>r.admission.select[2][1][2]=['plus','bytes','bytes'],
  (g,r)=>r.shared.value[2]='bytes',
  (g,r)=>r.reference.value[2]=['zero'],
  (g,r,s)=>s.repay.while[1]=['shared','self'],
  (g,r,s)=>s.repay.body.nodes.remaining.yes.nodes.shared.value[1]=['charge','self'],
  (g,r,s)=>s.repay.body.nodes.drop.value[2]=['zero'],
  (g,r,s)=>s.owners.body.nodes.members.body.nodes.ratio.value[1][2]=['size',['unit']]
];
for(const edit of substitutions){
  const copy=structuredClone(rule),g=copy.domain.graphs;
  edit(g,g.retain.nodes,g.settle.nodes);
  const projection=compile(copy.domain,kappa);
  assert.notEqual(projection.source,source);
  copy.resolution=projection.resolution;
  const forged=structuredClone(receipt);
  forged.witness.residency.resolution=copy.resolution;
  forged.witness.residency.unit=forged.artifacts[unit]=kappa(Buffer.from(projection.source));
  assert.throws(()=>reconcile(old,files[adapter],projection.source));
  assert.throws(()=>recoverStore(kappa,copy,{...files,[unit]:projection.source},forged),/store behavior changed/);
  assert.throws(()=>inspect(rule.domain,projection.source));
}
for(const [index,line] of source.split('\n').entries()){
  if(!line)continue;
  const lines=source.split('\n');
  lines[index]+='!';
  const altered=lines.join('\n');
  assert.throws(()=>reconcile(old,files[adapter],altered));
  assert.throws(()=>recoverStore(kappa,rule,{...files,[unit]:altered},receipt));
}
console.log('Recovered',count,'tokens,',proof.reduce((n,[,t])=>n+t.length,0),'typed occurrences,',
  proof.reduce((n,[,,steps])=>n+steps.length,0),'store nodes. Refused',negative.length,
  'malformed graphs and',substitutions.length,'readdressed behavioral changes');

// A different workload. Consume a time-ordered domain of observation
// changes through the same finite queue and exhaustive variant rules.
const abi={
  gate:['queue','flag','method','is_empty'],
  pending:['flag','flag','not'],
  queue:['','queue','queue','Reverse',['instant','event']],
  event:['','event','sum',{debit:['Event::Debit','change'],credit:['Event::Credit','change']}],
  credit:['change','balance','view'],
  debit:['change','balance','member','checked_neg'],
  sum:['balance balance','balance','member','checked_add'],
  record:['history instant balance','effect','method','insert']
};
const graph={root:'result',nodes:{
  settle:{prior:null,drain:'pending',while:['pending',['gate','pending']],bind:['time','event'],body:{
    root:'sample',nodes:{
      amount:{prior:null,partition:'event',type:'balance',bind:'delta',variants:[
        {tag:'credit',bind:'value',body:{root:'positive',nodes:{positive:{prior:null,yield:['credit','value']}}}},
        {tag:'debit',bind:'value',body:{root:'negative',nodes:{negative:{prior:null,yield:['debit','value']}}}}
      ]},
      apply:{prior:'amount',update:'total',successor:['sum','total','delta']},
      sample:{prior:'apply',value:['record','history','time','total'],outputs:[]}
    }
  }},
  result:{prior:'settle',observe:'history'}
}};
const lower=g=>regions(g,{pending:'queue',history:'history',total:'balance'},'history',abi,{},'held','held',true);
const wrong=structuredClone(graph);
wrong.nodes.settle.body.nodes.amount.variants.pop();
assert.throws(()=>lower(wrong));
writeFileSync(process.argv[2],'{'+lower(graph).source+'}');
