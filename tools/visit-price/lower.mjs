import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {compile} from '../column-domain/lower.mjs';
import {visits,fold} from '../../prism/obligations/visits.mjs';
import projection from '../../prism/linear-use/projection.json' with {type:'json'};
import contract from '../../prism/capabilities.json' with {type:'json'};
import emission from '../../prism/cut-price/emission.json' with {type:'json'};

const url=new URL('../cut-price/lower.mjs?visit-price',import.meta.url);
const hook=registerHooks({load(file,ctx,next){
  const r=next(file,ctx);
  return file!==url.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {baseline};'};
}});
const previous=await import(url).finally(()=>hook.deregister());
const {baseline}=previous;
export const {fields,extra,prices}=previous;

export function derive({v,w}=emission){
  const layout=compile({v,w});
  assert.deepEqual(layout,projection.plan);
  const {guest}=bindLifecycle({...contract,validation:v,wasm:w});
  const mask=axes=>axes.reduce((n,i)=>n|2**i,0);
  const work=visits(layout.relation.scope,(xs,ys)=>{
    const delta=guest.kappa_eval(mask(xs),mask(ys));
    return xs.filter(i=>delta&2**i);
  });
  assert.equal(work.single,projection.linear.decision);
  const host=readFileSync(new URL('../browser-ranks.patch',import.meta.url),'utf8');
  assert(host.includes('char * view=(src0_cur && col!=0) ? NULL : ranks;'));
  const generated=fold(work,layout.placement.width);
  return {work,generated,projection:layout.relation.program,alternatives:previous.derive({v,w})};
}
const {generated}=derive();

// The pointer pairs already exist until the descriptor is published.
// Observe their modes synchronously. No pointer reaches the price table.
export function lower(name,text){
  text=baseline.lower(name,text);
  if(name==='executable.mjs'){
    const end='costs.rankPlanningMicros+=Math.ceil((performance.now()-before)*1000);';
    assert(text.includes('refs[i]=raw;refs[slots+i]=rank;'));
    return replace(text,end,end+'return addresses;');
  }
  if(name==='gather.mjs'){
    text=replace(text,'executable.bind(view,','const descriptors=executable.bind(view,');
    const call='ahead.extend(generation,route,offsets,stride,payloads,team,view,sources);';
    assert(text.indexOf('const descriptors=')<text.indexOf(call));
    return replace(text,call,call.slice(0,-2)+',descriptors);');
  }
  return text;
}
export function dispatch(){
  let source=previous.dispatch();
  source=replace(source,'resident,team,view,sources){','resident,team,view,sources,descriptors){');
  source=replace(source,'const shapeCounts=[];',generated.init+'let cursor=0;');
  source=replace(source,'shapeCounts.push(columns);',
    'const pair=descriptors?.[cursor++];const raw=!descriptors||!!pair?.[0],rank=!!pair?.[1];'+
    "if(!raw&&!rank)throw Error('Unbound visit mode');"+generated.accumulate);
  return replace(source,'shapeCounts.join(",")',generated.fields);
}
export const prelude=format=>baseline.parent.bundle(format,{
  lower,
  modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
    b.onLoad({filter:/\/src\/prism\/join-cost\.mjs$/},()=>({contents:prices(),loader:'js'}));
  }
});
