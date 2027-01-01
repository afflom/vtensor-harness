// The address is known at both frontiers. The available proof ports differ.
// Specialize the same acquisition -> proof edge on the unissued complement.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {replace} from '../ready/lower.mjs';
import {plan} from '../critical/lower.mjs';

const prior=new URL('../view-owner/lower.mjs?settle',import.meta.url);
const expose=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==prior.href)return r;
  return {...r,source:Buffer.from(r.source).toString()+'\nexport {bundle,lower,specialize};'};
}});
const parent=await import(prior).finally(()=>expose.deregister());
const additional={'vtensor.proof.demand_jobs':'demandProofJobs','vtensor.proof.demand_bytes':'demandProofBytes'};
export const extra={...parent.extra,...additional};
export const fields={...parent.fields,...additional};
const {steps,roots,release}=plan.manifest;
const view=steps[roots[0].step],proof=steps[view.args[0].step];
const read=steps[proof.args[0].step],claim=steps[read.args[0].step];
assert.deepEqual([claim.op,read.op,proof.op,view.op],['match','acquire','check','publish']);
assert.deepEqual(claim.axes,proof.axes);
assert.deepEqual(release[read.step],[claim.step]);
assert.deepEqual(steps[view.args[1].step].args,[{step:proof.step}]);

const physical=parent.dispatch();
export function dispatch(source=physical){
  assert.equal(source,physical);
  const consume=source.slice(source.indexOf('async function consume('));
  const point=consume.indexOf('const {relative}=span;');
  assert(point>consume.indexOf('if(!job){')&&point<consume.indexOf('const blob='));
  // The unissued path cannot inherit or invalidate an advance ticket. A
  // validated proof already attached to this grant needs no more hashing.
  const start=consume.indexOf('if(result.verified!==key');
  const end=consume.indexOf('span.verified=result;');
  assert(start>point&&end>start);
  const authenticate=consume.slice(start,end);
  source=replace(source,'consume(source,key,span,stride){','consume(source,key,span,stride,team){');
  const opened='stats.openedViews++;stats.openedBytes+=stride;';
  assert.equal(consume.split(opened).length,2);
  return replace(source,'const {relative}=span;',`const {relative}=span;
      const transfer=!span.proof&&team.prepare(key,source.source,relative,stride,true);
      if(transfer){
        ${opened}
        const result=await transfer;
        ${authenticate}span.verified=result;
        return new Uint8Array(result.buffer);
      }`);
}
function lower(name,text){
  text=parent.lower(name,text);
  if(name==='gather.mjs'){
    const consume='ahead.consume(generation,key,spans.get(key),stride)';
    const body=text.slice(text.indexOf('async function materialize('),text.indexOf('export function tensorGather('));
    const edges=['await ahead.withdraw()','team.batch(','Promise.allSettled(',consume,'place(key,bytes)','spans.get(key).verified??await verify(key,placed)'];
    let i=-1;
    for(const edge of edges){
      const n=body.indexOf(edge);
      assert(n>i,edge);i=n;
    }
    return replace(text,consume,'ahead.consume(generation,key,spans.get(key),stride,team)');
  }
  if(name!=='lanes.mjs')return text;
  text=replace(text,'proofLanes:0',Object.values(additional).map(k=>k+':0').join(',')+',proofLanes:0');
  text=replace(text,'function prepare(key,source,relative,stride)','function prepare(key,source,relative,stride,demand)');
  text=replace(text,'{key,id,relative,size:stride,resolve,reject}','{key,id,relative,demand,size:stride,resolve,reject}');
  return replace(text,`stats.concurrentProofBytes+=task.size;
        stats.peerViews++;stats.peerViewBytes+=task.size;stats.concurrentProofJobs++;`,`stats.peerViews++;stats.peerViewBytes+=task.size;
        if(task.demand){stats.demandProofJobs++;stats.demandProofBytes+=task.size;}
        else{stats.concurrentProofJobs++;stats.concurrentProofBytes+=task.size;}`);
}
export function laneProgram(name){
  assert(['lane.mjs','lanes.mjs'].includes(name));
  return lower(name,parent.specialize(name,readFileSync(new URL('../pins/'+name,import.meta.url),'utf8')));
}
export function prelude(format){
  return parent.bundle(format,{lower,modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
  }});
}
