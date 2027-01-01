import {expression} from './grant.mjs';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {cuts} from '../../prism/obligations/cuts.mjs';
import {plan} from '../critical/lower.mjs';
import {replace} from '../ready/lower.mjs';
import contract from '../../prism/capabilities.json' with {type:'json'};
import emission from '../../prism/cut-price/emission.json' with {type:'json'};

// A grant covers address resolution. Publication still depends on the
// reduction barrier, scoped authority and a drain outside this frontier.
export function derive({v,w}=emission,graph=plan){
  const {guest}=bindLifecycle({...contract,validation:v,wasm:w});
  const {steps,roots}=graph.manifest;
  const view=steps[roots[0].step],proof=steps[view.args[0].step];
  const read=steps[proof.args[0].step],match=steps[read.args[0].step];
  assert.deepEqual([match.op,read.op,proof.op,view.op],['match','acquire','check','publish']);
  assert.equal(graph.key,plan.key);
  assert.deepEqual(graph.manifest,plan.manifest);
  const bit=i=>{
    const flag=2**i;
    assert.equal(guest.kappa_eval(flag,0),flag);
    return flag;
  };
  const mask=ids=>ids.reduce((m,i)=>m|bit(i),0);
  const difference=(a,b)=>{
    const left=guest.kappa_eval(mask(a),mask(b));
    return a.filter(i=>left&bit(i));
  };
  const modes=new Map([['','inline'],['acquire','read'],['acquire/check','prove']]);
  const valid=cuts(graph.manifest,[match.step],new Set([read.step,proof.step]),difference);
  // Missing prices are sampled on real demand in reverse containment
  // order. No calibration calls or duplicated evaluations are issued.
  return valid.reverse().map(cut=>{
    const mode=modes.get(cut.advance.map(i=>steps[i].op).join('/'));
    assert(mode&&cut.remaining.includes(view.step));
    return {...cut,mode,needsPort:cut.advance.includes(proof.step)};
  });
}
export const alternatives=derive();
const url=new URL('../settle/lower.mjs?cut-price',import.meta.url);
const hook=registerHooks({load(file,ctx,next){
  const r=next(file,ctx);
  return file!==url.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const baseline=await import(url).finally(()=>hook.deregister());
export const {fields,extra}=baseline;
export function prices(){
  const body=readFileSync(new URL('../../src/prism/join-cost.mjs',import.meta.url),'utf8');
  const eligible=ports=>JSON.stringify(alternatives.filter(a=>ports||!a.needsPort).map(a=>a.mode));
  return replace(body,"const methods=['read','inline'];\n    if(proofs&&lanes)methods.push('prove');",
    'const methods=proofs&&lanes?'+eligible(true)+':'+eligible(false)+';');
}
export function dispatch(){
  const original=baseline.dispatch();
  const begin=original.indexOf('let parallel=Math.min(');
  const end=original.indexOf("if(method==='inline')return;",begin);
  assert(begin>0&&end>begin);
  const previous=original.slice(begin,end);
  assert(previous.includes("const scheduled=sibling;")&&previous.includes(":'prove';"));
  // Keep the same grants at both frontiers. A change of physical
  // concurrency, relationship or ordered column shape starts a new price.
  const withShape=replace(replace(original,'let columnsUsed=0;','const shapeCounts=[];let columnsUsed=0;'),
    'columnsUsed+=columns;','columnsUsed+=columns;shapeCounts.push(columns);');
  const choice=previous.slice(previous.indexOf('const method='));
  let price=replace(replace(choice,'scheduled?',''),":'prove';",';');
  price=replace(replace(price,'shape:[','shape:[sibling,idle,'),'jobs.size]','jobs.size,shapeCounts.join(",")]');
  return replace(withShape,previous,
    'const idle=team.available();\n    let parallel='+expression('source.spare')+';\n    '+price);
}
export const prelude=format=>baseline.parent.bundle(format,{
  lower:baseline.lower,
  modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
    b.onLoad({filter:/\/src\/prism\/join-cost\.mjs$/},()=>({contents:prices(),loader:'js'}));
  }
});
