import assert from 'node:assert/strict';
import {observe,rights} from '../../prism/obligations/observation.mjs';
import catalog from '../../prism/experts.json' with {type:'json'};

// Installation observes content, confirmation observes coordinates. Only
// projection from a verified domain is pure. All effects stay ordered.
export function dictionary(){
  const prefix=catalog.root.slice(0,catalog.root.indexOf(':')+1);
  const width=(catalog.root.length-prefix.length)/2;
  assert(prefix&&Number.isSafeInteger(width)&&width>0);
  const bytes=catalog.shards.flatMap(s=>s.entries)
    .reduce((sum,t)=>sum+Buffer.byteLength(t.leaves,'base64'),0);
  const sources=[['table','dictionary'],['ordinal','index'],['name','shard'],['offset','position'],['stride','extent']];
  const inputs=sources.map(([key])=>key);
  const args=sources.map(([,type])=>type);
  const returns=['payload','view'];
  const signature={args,returns,pure:true,authority:'verified-immutable-tensor',
    grants:[{reads:['table','ordinal'],invokes:['leaf']},{reads:inputs,invokes:['leaf','viewAddress']}]};
  const producers=['install','receipt'].map(port=>({operation:'project-expert',inputs,signature,
    results:returns.map(key=>port+'-'+key)}));
  const {manifest,key}=observe({sources,copy:[...args,...returns],producers,roots:['install-payload','receipt-view']});
  assert.equal(manifest.steps.length,1);
  const [step]=manifest.steps;
  const grants=rights(step.indices,signature);
  const use=key=>{assert(grants.reads.includes(key));return key;};
  const call=(fn,...args)=>{assert(grants.invokes.includes(fn));return fn+'('+args.join(',')+')';};
  const code={
    payload:()=>call('leaf',use('table'),use('ordinal')),
    view:()=>call('viewAddress','payload',use('name'),use('offset'),use('stride'),'"expert"')
  };
  const bindings=step.indices.map(i=>'const '+returns[i]+'='+code[returns[i]]()+';');
  const result=manifest.outputs.map(id=>returns[step.results.indexOf(id)]);
  const source='function project('+step.inputs.map(i=>inputs[i]).join(',')+'){'+bindings.join('')+
    'return {'+result.join(',')+'};}';
  return {source,record:{key,manifest,grants,prefix,width,bytes}};
}
