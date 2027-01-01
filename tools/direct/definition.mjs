import {replace} from '../ready/lower.mjs';
import {fields as prior} from '../joins/lower.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {demand} from '../../prism/obligations/demand.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import verifier from '../../prism/verifier.json' with {type:'json'};
import equations from '../../prism/obligations/equations.json' with {type:'json'};

export const extra={
  'vtensor.direct.issued_bytes':'directIssuedBytes',
  'vtensor.direct.issued_jobs':'directIssuedJobs',
  'vtensor.direct.ready_jobs':'directReadyJobs',
  'vtensor.direct.accepted_bytes':'directAcceptedBytes',
  'vtensor.direct.revoked_bytes':'directRevokedBytes',
  'vtensor.direct.join_us':'directJoinMicros'
};
export const fields={...prior,...extra};
const text=name=>readFileSync('tools/direct/'+name+'.mjs','utf8');
export function program(){
  const plan=demand({
    axes:['leaf','incidence'],
    sources:[['blob','slice','immutable',['leaf']],['credit','exclusive','state',['leaf']],
      ['readers','drained','seed',['incidence']],['authority','selection','seed',['leaf','incidence']]],
    instructions:{
      prepare:{inputs:['slice','exclusive'],output:'unpublished',law:identity(text('transaction'))},
      verify:{inputs:['unpublished'],output:'proof',law:verifier.source},
      admit:{inputs:['proof','unpublished','selection','drained'],output:'lease',law:identity(equations)}
    },
    nodes:{placement:['prepare','blob','credit'],receipt:['verify','placement'],
      view:['admit','receipt','placement','authority','readers']},
    observations:[['view','lease',['leaf','incidence']]]
  });
  const {steps,release,roots}=plan.manifest;
  const last=roots[0].step;
  assert.deepEqual(release[last],steps.slice(0,last).map(s=>s.step));
  assert.deepEqual(steps[0].axes,steps[1].axes);
  assert.deepEqual(steps[last].axes.slice(0,-1),steps[0].axes);
  return plan;
}
export function lane(code){
  // A private write never produces a message containing the operand.
  const start=code.indexOf('    if(source){'),end=code.indexOf('    const start=',start);
  assert(start>0&&end>start);
  code=code.slice(0,start)+code.slice(end);
  code=replace(code,'self.onmessage=async({data:{bytes,id,source}})=>{',`self.onmessageerror=()=>self.postMessage({error:'Invalid worker grant'});
self.onmessage=async({data})=>{
  if(data.signal)return write(data);
  const {bytes,id}=data;`);
  code=replace(code,'if(source)self.postMessage({id,payload,micros,buffer:bytes.buffer},[bytes.buffer]);\n    else ','');
  return "import {write} from '../direct/port.mjs';\n"+code;
}
export function owner(code){
  const start=code.indexOf('      if(task?.key){'),end=code.indexOf('      if(!task||data',start);
  assert(start>0&&end>start);
  code=code.slice(0,start)+code.slice(end);
  code=replace(code,'const stats={','const stats={'+Object.values(extra).map(k=>k+':0,').join(''));
  code=replace(code,'function prepare(key,source){','function prepare(key,source,pool){');
  const posting=code.slice(code.indexOf('    const {promise,resolve,reject}',code.indexOf('function prepare(key')),code.indexOf('  return {stats,admit'));
  assert(posting.includes('lane.worker.postMessage({id,source})'));
  code=replace(code,posting,`    const grant=pool.advance(key,source.size);
    if(grant)return issue(lane,grant,key,source,stats);
  }
`);
  return "import {issue} from '../direct/port.mjs';\n"+code;
}

export function ingress(code){
  code=replace(code,'{prepare,claim,heap,discard,abandon,retire}', '{prepare,claim,heap,discard,abandon,retire,purchase,metadata,drop}');
  code=replace(code,'const grants=new Map();',`const grants=new Map();
  const early=future({heap,purchase,metadata,drop,discard,abandon,
    claim:(ptr,size,state)=>claim(size,()=>({restore:state.restore,write:0}),owner=>{
      state.remove();retire(owner);
    },ptr,true)},grants,costs);`);
  code=replace(code,'valid(!grants.size&&keys.size);\n    const slots=prepare(keys.size,stride);',`valid(keys.size);
    for(const [key,grant] of grants)valid(keys.has(key)&&grant.target?.byteLength===stride);
    const count=keys.size-grants.size;
    const slots=count?prepare(count,stride):[];`);
  code=replace(code,'for(const key of keys){','for(const key of keys){if(grants.has(key))continue;');
  code=replace(code,'    const start=performance.now();\n    dst.set(bytes,ptr);\n    grant.micros=Math.ceil((performance.now()-start)*1000);',`    if(grant.target){
      valid(grant.target===bytes&&Number.isSafeInteger(grant.micros)&&bytes.byteOffset===dst.byteOffset+ptr);
    }else{
      const start=performance.now();
      dst.set(bytes,ptr);
      grant.micros=Math.ceil((performance.now()-start)*1000);
    }`);
  code=replace(code,'return {reserve,place,install,finish,','return {...early,reserve,place,install,finish,');
  return "import {future} from '../direct/transaction.mjs';\n"+code;
}
export function residency(code){
  code=replace(code,'for(const p of locks) {\n      if (p.block)',`for(const p of locks) {
      if(p.preparing)continue;
      if (p.block)`);
  code=replace(code,'locks.clear();','for(const p of locks)if(!p.preparing)locks.delete(p);');
  code=replace(code,'    fence(f){',`    advance(key,size){return transaction.advance(key,size);},
    resolveWrite(key,accepted){transaction.release(key,accepted);},
    fence(f){`);
  code=replace(code,'abandon,retire,discard},f.costs);',`abandon,retire,discard,
        purchase(size,control){
          return layout.purchase(size,capacity,exhausted,victims=>
            used+size+control-victims.reduce((sum,v)=>sum+v.bytes,0)<=capacity,1);
        },
        metadata(size){
          const p=claim(size,()=>({restore:0,write:0}),()=>{throw Error('Active receipt');});
          p.preparing=true;
          return p;
        },
        drop(p){
          if(!locks.delete(p)||!p.preparing)throw Error('Unbound receipt');
          p.pinned=false;
          release(p);
        }
      },f.costs);`);
  return code;
}
export function transport(code){
  code=replace(code,'transport(decide,resolve,read=', 'transport(decide,resolve,pool,reserve,read=');
  code=replace(code,'team.prepare(key,blob)','team.prepare(key,blob,pool)');
  code=replace(code,'const promise=inflight?inflight.catch(error=>({error})):request(blob);','const promise=inflight?undefined:request(blob);');
  code=replace(code,'issued.set(key,{relative,stride,promise,sibling});','issued.set(key,{relative,stride,promise,sibling,inflight,key,team});');
  code=replace(code,'    for(const item of jobs){\n      await item.promise;',`    for(const item of jobs)if(item.inflight)item.inflight.cancel();
    for(const item of jobs){
      if(item.inflight){
        await item.inflight.drain();
        pool.resolveWrite(item.key,false);
        item.team.stats.directRevokedBytes+=item.stride;
      }else await item.promise;`);
  code=replace(code,'  function match(source,spans){',`  async function bind(source,spans,keys,stride){
    if(!match(source,spans))await withdraw();
    const writes=[];
    for(const item of issued.values())if(item.inflight)writes.push(item);
    if(writes.length){
      const start=performance.now();
      const results=await Promise.allSettled(writes.map(item=>item.inflight.accept()));
      writes[0].team.stats.directJoinMicros+=Math.round((performance.now()-start)*1000);
      for(const r of results)if(r.status==='rejected')throw r.reason;
      for(const [i,item] of writes.entries()){
        if(item.stride!==stride||spans.get(item.key).proof)throw Error('Invalid direct proof domain');
        item.result=results[i].value;
      }
      for(const item of writes){
        pool.resolveWrite(item.key,true);
        item.inflight=undefined;
        item.team.stats.directAcceptedBytes+=stride;
      }
    }
    if(keys.length)reserve(new Set(keys),stride);
  }
  function match(source,spans){`);
  code=replace(code,'const result=await job.promise;','const result=job.result??await job.promise;');
  code=replace(code,'result.buffer.byteLength!==stride','result.bytes.byteLength!==stride');
  code=replace(code,'span.verified=result;', 'span.verified=result;return result.bytes;');
  return replace(code,'return {extend,match,consume,withdraw,','return {extend,match,consume,withdraw,bind,');
}
export function gather(code){
  // An issued writer has finished before the read clock closes.
  code=replace(code,'tail+=grant.micros;', 'if(!grant.target)tail+=grant.micros;');
  code=replace(code,'transport(decide,catalog.key)','transport(decide,catalog.key,pool,leases.reserve)');
  code=replace(code,'if(!ahead.match(generation,spans))await ahead.withdraw();','await ahead.bind(generation,spans,keys,stride);');
  code=replace(code,'if (pending.size) leases.reserve(pending,stride);','if (Array.isArray(response)&&pending.size) leases.reserve(pending,stride);');
  // An invalidated descriptor never confers authority on a future grant.
  code=replace(code,'    } finally {\n      leases.finish();',`    } catch(error){
      if(ahead.pending)await ahead.withdraw();
      throw error;
    } finally {
      leases.finish();`);
  return code;
}
