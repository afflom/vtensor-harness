// Verify both inverses against the admitted program, then compile a
// separate signed event stream with no inference or cache operations.
import assert from 'node:assert/strict';
import {existsSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {runtimeCompiler} from '../system/contract.mjs';
import {regions} from '../system/regions.mjs';
import {compile,reconcile,adapter,unit} from '../system/resolution.mjs';
import {sources} from './recording-flow.mjs';
import {productFlow,inspectProducts,recoverProducts} from './resolution-flow.mjs';

const {admit,kappa}=await runtimeCompiler(process.env.HARNESS);
const decoder=admit(JSON.parse(readFileSync('system/decoder.json')));
const rule=decoder.execution.equivalence.substitutions.products;
import {invert} from './support-flow.mjs';
const archives=readdirSync('checks').map(n=>'checks/'+n+'/').filter(path=>
  existsSync(path+'result.json')&&JSON.parse(readFileSync(path+'result.json')).decoder===decoder.modelKappa);
assert.equal(archives.length,1,'missing or ambiguous product evidence');
// Reconstruct the resolver's input adapter in substitution order.
// The support proof authenticates both new units and the complete
// residual file before the earlier token correspondence can be used.
const archived=name=>JSON.parse(readFileSync(archives[0]+name+'.json'));
const {algebra,cohort}=decoder.execution.equivalence.substitutions;
const linked=sources();
const recover=files=>{
  const prior=invert(kappa,algebra,files,archived('continuation'),archived('planning'));
  return invert(kappa,cohort,prior.files,prior.receipt,prior.planning);
};
const {files:actual,receipt}=recover(linked);
for(const proofInput of [algebra,cohort])for(const file of [...Object.keys(proofInput.bindings),...Object.keys(proofInput.projections)])
  assert.throws(()=>recover({...linked,[file]:linked[file]+'\n'}));
const old=readFileSync('checks/answer/products.rs','utf8');
const {source,proof,resolution}=compile(rule.domain,kappa);
assert.equal(source,actual[unit]);
assert.equal(resolution,rule.resolution);
const tokens=reconcile(old,actual[adapter],source);
assert.equal(tokens,receipt.witness.products.count);
const keys=new Set(['continuity.products','frontier.closed']);
const link=(id,value,requires)=>{
  assert.ok(!keys.has(id)&&requires.length&&requires.every(d=>keys.has(d)));
  keys.add(id);
  return id;
};
assert.equal(productFlow(link,kappa,decoder,actual,receipt),'product.closed');
const scan=(text,domain=rule.domain)=>inspectProducts(domain,text,id=>id,'root').proof;
assert.deepEqual(scan(source),proof);
// Node order is serialization detail, not program order.
const reordered=structuredClone(rule.domain);
for(const graph of Object.values(reordered.graphs))
  graph.nodes=Object.fromEntries(Object.entries(graph.nodes).reverse());
assert.equal(compile(reordered,kappa).resolution,resolution);
assert.deepEqual(scan(source,reordered),proof);

const refuse=[
  (n,g)=>delete g.evaluate,
  (n,g)=>g.contract.nodes.volume.value[2][0]='unbound',
  n=>n.resume.rebind=false,
  n=>delete n.resume.rebind,
  n=>n.resume.outputs[0]='unknown',
  n=>n.difference.no.nodes.prior.bind=['i'],
  n=>n.difference.no.nodes.prior.bind=['first',null],
  n=>n.difference.no.nodes.gathered.yield='missing',
  n=>n.difference.yes.nodes.edge_0={prior:null,observe:'out'},
  n=>n.placement.body.nodes.height.value[2]='cost',
  n=>n.placement.body.nodes.retained.select.at(-1)[1]=['size','size'],
  n=>n.placement.body.nodes.retained.select.at(-1)[2]=['none','hits'],
  n=>n.probe.yes.nodes.accounting.variants.pop(),
  n=>n.probe.yes.nodes.accounting.variants[0].tags.push('mixture'),
  n=>n.probe.yes.nodes.accounting.variants[0].tags[0]='absent',
  n=>n.requested.value[1][2]=['none','hits'],
  n=>n.exhaust.value[1][1]=['finished',['advance','hits']],
  n=>n.join.value[1][2][2][1][2][1]=['index','i'],
  (n,g)=>g.drop.nodes.release.value=['release',['space',['store','self']]],
  (n,g)=>g.projection.nodes.parts.outputs.reverse(),
  (n,g)=>g.checked.nodes.shape.value[1][2][2][2][2][2]=['finite','v'],
  (n,g,d)=>d.authority.resolve.steps.requireExtent.reverse()
];
for(const [i,mutate] of refuse.entries()){
  const copy=structuredClone(rule.domain);
  mutate(copy.graphs.resolve.nodes,copy.graphs,copy);
  assert.throws(()=>compile(copy,kappa),'accepted malformed domain '+i);
}

// These substitutions are well typed. Repricing and even a fresh,
// self-consistent projection digest cannot justify the old state identity.
for(const change of [
  g=>g.resolve.nodes.difference.no.nodes.prior.body.nodes.end.successor[2]=['zero'],
  g=>g.resolve.nodes.requested.value[1][3][2]=['zero'],
  g=>g.resolve.nodes.placement.body.nodes.remaining.value[2]=['reserve','self'],
  g=>g.resolve.nodes.placement.body.nodes.height.value[2]=['next','rows',['unit']],
  g=>g.contract.nodes.volume.value[2][2]=['count','src'],
  g=>g.product_budget.nodes.room.observe[2]=['reserve','self'],
  g=>g.checked.nodes.shape.value[1][2][2][1][2]=['next',['rows','w'],['unit']]
]){
  const copy=structuredClone(rule);
  change(copy.domain.graphs);
  const computed=compile(copy.domain,kappa);
  copy.resolution=computed.resolution;
  assert.notEqual(computed.source,source);
  assert.notEqual(copy.resolution,resolution);
  assert.throws(()=>reconcile(old,actual[adapter],computed.source));
  assert.throws(()=>scan(computed.source));
  const wrong=structuredClone(receipt);
  wrong.witness.products.resolution=copy.resolution;
  wrong.witness.products.unit=wrong.artifacts[unit]=kappa(Buffer.from(computed.source));
  assert.throws(()=>recoverProducts(kappa,copy,{...actual,[unit]:computed.source},wrong),/product token mismatch/);
}
assert.throws(()=>reconcile(old,actual[adapter]+'\n',source));
assert.throws(()=>recoverProducts(kappa,rule,{...actual,[adapter]:actual[adapter]+'\n'},receipt));
for(const [i,line] of source.split('\n').entries()){
  if(!line.trim())continue;
  const lines=source.split('\n');
  lines[i]+='!';
  const changed=lines.join('\n');
  assert.throws(()=>reconcile(old,actual[adapter],changed));
  assert.throws(()=>recoverProducts(kappa,rule,{...actual,[unit]:changed},receipt));
}
console.log('Verified',tokens,'product tokens and',proof.reduce((n,[,t])=>n+t.length,0),
  'primitives across',proof.reduce((n,[,,e])=>n+e.length,0),'dependency nodes');

// Independent event stream. Polarity and direction are separate inputs.
// A stream is consumed once in order with checked signed arithmetic.
const abi={
  direction:['','direction','sum',{rise:'Direction::Rise',fall:'Direction::Fall'}],
  stream:['signals','each:direction,signal','method','iter'],
  zero:['','number','literal','0i64'],
  sign:['sense','flag','view'],
  value:['signal','number','borrow','*'],
  group:['number','number','group'],
  negate:['number','number','member','checked_neg'],
  positive:['number number','number','member','checked_add'],
  negative:['number number','number','member','checked_sub'],
  set:['number number','effect','assign','=',null,[0]]
};
const signed={root:'sum',nodes:{
  sum:{prior:'reduce',observe:'total'},
  start:{prior:null,value:['zero'],outputs:['total']},
  reduce:{prior:'start',each:['stream','xs'],bind:['direction','x'],body:{
    root:'step',nodes:{
      direction:{prior:null,join:['sign','forward'],type:'number',bind:'amount',
        yes:{root:'raw',nodes:{raw:{prior:null,yield:['value','x']}}},
        no:{root:'flip',nodes:{flip:{prior:null,yield:['negate',['group',['value','x']]]}}}},
      step:{prior:'direction',cases:'direction',variants:[
        {tags:['rise'],effect:['set','total',['positive','total','amount']]},
        {tags:['fall'],effect:['set','total',['negative','total','amount']]}
      ]}
    }
  }}
}};
const compiled=regions(signed,{xs:'signals',forward:'sense'},'number',abi,{},'open','open',true);
writeFileSync(process.argv[2],[
  'enum Direction { Rise(()), Fall(()) }',
  'fn integral(xs:&[(Direction,i64)],forward:bool)->i64{',compiled.source,'}',
  'fn main(){for n in 0..=10 {for mask in 0..1<<n {',
  'let mut events=Vec::new();let mut expected=0i128;',
  'for i in 0..n {let x=(i+1) as i64; let up=(mask>>i)&1==1;',
  'expected+=if up{x as i128}else{-(x as i128)};',
  'events.push((if up{Direction::Rise(())}else{Direction::Fall(())},x));}',
  'assert_eq!(integral(&events,true) as i128,expected);',
  'assert_eq!(integral(&events,false) as i128,-expected);}}}'
].join('\n'),{flag:'wx'});
