import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {replace} from '../ready/lower.mjs';
import {bindLifecycle} from '../../src/prism/execution.mjs';
import {plan} from '../critical/lower.mjs';
import {overlap,coordinates} from '../../prism/obligations/overlap.mjs';
import contract from '../../prism/capabilities.json' with {type:'json'};
import emission from '../../prism/cut-price/emission.json' with {type:'json'};

const url=new URL('../settle/lower.mjs?overlap',import.meta.url);
const hook=registerHooks({load(file,ctx,next){
  const r=next(file,ctx);
  return file!==url.href?r:{...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const base=await import(url).finally(()=>hook.deregister());
const additions={'vtensor.proof.overlap_jobs':'overlapJobs','vtensor.proof.overlap_bytes':'overlapBytes'};
export const fields={...base.fields,...additions},extra={...base.extra,...additions};

export function derive({v,w}=emission){
  const {guest}=bindLifecycle({...contract,validation:v,wasm:w});
  const mask=axes=>axes.reduce((n,i)=>n|2**i,0);
  const work=overlap(plan.manifest,(xs,ys)=>{
    const delta=guest.kappa_eval(mask(xs),mask(ys));
    return xs.filter(i=>delta&2**i);
  });
  // Each port resumes after the asynchronous acquisition. Its stateful
  // section must be synchronous up to and including the result transfer.
  const service=base.laneProgram('lane.mjs');
  const start=service.indexOf('const payload=payloadKappa(bytes);');
  assert(start>service.indexOf('await Blob.prototype.arrayBuffer.call(source)')&&start>0);
  assert(!/\bawait\b/.test(service.slice(start)));
  assert(service.slice(start).includes('[bytes.buffer]'));
  return {key:plan.key,work,slot:coordinates(work)};
}
const {slot}=derive();

export function dispatch(){
  let s=base.dispatch();
  const before=s.indexOf('outstanding+=stride;'),issue=s.indexOf('for(const [key,i] of jobs)');
  assert(before>0&&issue>before&&s.includes('outstanding<credit'));
  assert(s.slice(before,issue).includes('if(!source.proofs.has(i*stride))proofs++;'));
  s=replace(s,'for(const [key,i] of jobs){',
    `const partition=method==='prove'&&parallel>0&&proofs>parallel
        ?team.partition(source.source,stride,proofs,parallel,credit):undefined;
    for(const [key,i] of jobs){`);
  s=replace(s,'team.prepare(key,source.source,relative,stride);',
    'team.prepare(key,source.source,relative,stride,false,partition);');
  return replace(s,'if(inflight)parallel--;','if(inflight&&!partition)parallel--;');
}

// The source map is private to the port. Shared heap verification keeps
// the original single task and never borrows a port with reads in flight.
function specialize(s){
  const edit=(a,b)=>{s=replace(s,a,b);};
  edit('proofLanes:0','overlapJobs:0,overlapBytes:0,proofLanes:0');
  edit('lane.pending?.reject(failure);',`if(lane.pending instanceof Map){
        for(const task of lane.pending.values())task.reject(failure);
      }else lane.pending?.reject(failure);`);
  edit('const task=lane.pending;',`const pending=lane.pending;
      const task=pending instanceof Map?pending.get(data?.id):pending;`);
  edit('lane.pending=null;\n        stats.peerViews++;',`if(pending instanceof Map){
          pending.delete(task.id);
          if(!pending.size)lane.pending=null;
        }else lane.pending=null;
        stats.peerViews++;`);
  edit('function prepare(key,source,relative,stride,demand){',`function partition(source,stride,count,width,credit){
    if(failure)throw failure;
    const ports=lanes.filter(l=>!l.pending).slice(0,width);
    if(![stride,count,width,credit].every(n=>Number.isSafeInteger(n)&&n>0)||
       width!==ports.length||count<=width||!Number.isSafeInteger(count*stride)||count*stride>credit)
      throw Error('Invalid proof partition');
    let ordinal=0;
    return (input,size)=>{
      if(input!==source||size!==stride||ordinal>=count)throw Error('Unbound proof partition');
      const index=ordinal++;
      ${slot}
    };
  }
  function prepare(key,source,relative,stride,demand,partition){`);
  edit('const lane=lanes.find(l=>!l.pending);',
    'const lane=partition?partition(source,stride):lanes.find(l=>!l.pending);');
  const task='{key,id,relative,demand,size:stride,resolve,reject}';
  edit('lane.pending='+task+';',`const task=${task};
    if(lane.pending){
      if(!partition||demand)throw Error('Conflicting proof owner');
      if(!(lane.pending instanceof Map))lane.pending=new Map([[lane.pending.id,lane.pending]]);
      lane.pending.set(id,task);
      stats.overlapJobs++;stats.overlapBytes+=stride;
    }else lane.pending=task;`);
  edit('stop,prepare,available:', 'stop,prepare,partition,available:');
  return s;
}
export function laneProgram(name){
  const s=base.laneProgram(name);
  return name==='lanes.mjs'?specialize(s):s;
}
export const prelude=format=>base.parent.bundle(format,{
  lower(name,text){
    const s=base.lower(name,text);
    return name==='lanes.mjs'?specialize(s):s;
  },
  modules(b){
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:dispatch(),loader:'js'}));
  }
});
