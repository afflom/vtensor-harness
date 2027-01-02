import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {identity} from '../../src/prism/intent.mjs';
import {destination} from '../../prism/obligations/destination.mjs';
import {replace} from '../ready/lower.mjs';
import verifier from '../../prism/verifier.json' with {type:'json'};

const url=new URL('../settle/lower.mjs?destination',import.meta.url);
const expose=registerHooks({load(path,ctx,next){
  const r=next(path,ctx);
  if(path!==url.href)return r;
  return {...r,source:Buffer.from(r.source).toString()+'\nexport {parent,lower};'};
}});
const base=await import(url).finally(()=>expose.deregister());
const read=name=>readFileSync(new URL('../pins/'+name,import.meta.url),'utf8');
const stage=read('ingress.mjs');
const peer=base.laneProgram('lane.mjs'),owner=base.laneProgram('lanes.mjs');
const counters={'vtensor.proof.destination_bytes':'destinationBytes',
  'vtensor.proof.destination_jobs':'destinationJobs','vtensor.proof.destination_us':'destinationMicros'};
export const fields={...base.fields,...counters};
export const extra={...base.extra,...counters};
export const plan=destination({read:identity(peer),prove:verifier.source,place:identity(stage),
  accept:identity(owner),expose:identity(read('owner.mjs'))});

export function ingress(source=stage){
  assert.equal(source,stage);
  const start=source.indexOf('    const grant=grants.get(key);');
  const end=source.indexOf('    const start=performance.now();');
  assert(start>0&&end>start);
  const validate=source.slice(start,end);
  const borrow=replace(validate,'bytes instanceof Uint8Array&&bytes.byteLength===offer.bytes',
    'dst.buffer instanceof SharedArrayBuffer&&!grant.target&&stride===offer.bytes');
  source=replace(source,'  function place(key,bytes){',`  place.lend=(key,stride)=>{
${borrow}    return grant.target=dst.subarray(ptr,ptr+stride);
  };
  function place(key,bytes,remote){`);
  const write=source.slice(source.indexOf('    const start=performance.now();'),source.indexOf('    grant.ready=true;'));
  assert(write.includes('dst.set(bytes,ptr);'));
  return replace(source,write,`    if(grant.target){
      valid(bytes===grant.target&&bytes.byteOffset===ptr&&remote?.verified===key&&
        remote.offset===ptr&&Number.isSafeInteger(remote.copy)&&remote.copy>=0);
      grant.micros=remote.copy;
      delete grant.target;
    }else{
      valid(remote===undefined);
${write}    }
`);
}

export function worker(source=peer){
  assert.equal(source,peer);
  source=replace(source,'bytes,id,source,relative,stride','bytes,id,source,relative,stride,target');
  const copy=stage.match(/const start=performance.now\(\);\s+dst\.set\(bytes,ptr\);\s+grant.micros=(.*?);/);
  assert(copy);
  const order=plan.manifest.steps.map(s=>s.op);
  assert.deepEqual(order,['read','place','prove','accept','expose']);
  source=replace(source,'    const start=performance.now();',`    let copy;
    if(target!==undefined){
      if(!source||!(target instanceof Uint8Array)||!(target.buffer instanceof SharedArrayBuffer)||
         target.byteLength!==stride)throw Error('Invalid proof destination');
      const dst=target,ptr=0;
      ${replace(copy[0],'grant.micros=','copy=')}
      bytes=target;
    }
    const start=performance.now();`);
  return replace(source,'if(source)self.postMessage',`if(target!==undefined){
      self.postMessage({id,relative,payload,micros,copy,offset:target.byteOffset,size:stride});
    }else if(source)self.postMessage`);
}

export function team(source=owner){
  assert.equal(source,owner);
  const edit=(a,b)=>{source=replace(source,a,b);};
  edit('proofLanes:0',Object.values(counters).map(k=>k+':0,').join('')+'proofLanes:0');
  // A rejected sibling is not a write barrier. Keep other writers pending
  // until each port has reported its own terminal event, even on failure.
  edit('function stop(error){','function stop(error,closed){');
  edit('lane.worker.terminate();','if(lane!==closed&&lane.pending?.target)continue;\n      lane.worker.terminate();');
  edit("stop(Error('Verification lane failed'))","stop(Error('Verification lane failed'),lane)");
  edit('const task=lane.pending;',`const task=lane.pending;
      if(failure)return stop(failure,lane);`);
  edit("stop(Error('Invalid concurrent proof'))","stop(Error('Invalid concurrent proof'),lane)");
  edit('!(data.buffer instanceof ArrayBuffer)||data.relative!==task.relative||data.buffer.byteLength!==task.size||',
    `data.relative!==task.relative||
           (task.target ? data.buffer!==undefined||data.offset!==task.target.byteOffset||data.size!==task.size||
             !Number.isSafeInteger(data.copy)||data.copy<0 :
             !(data.buffer instanceof ArrayBuffer)||data.buffer.byteLength!==task.size)||`);
  edit('task.resolve({verified:task.key,buffer:data.buffer,micros:data.micros});',`if(task.target){
          stats.destinationBytes+=task.size;stats.destinationMicros+=data.copy;stats.destinationJobs++;
          task.resolve({verified:task.key,target:task.target,offset:data.offset,copy:data.copy,micros:data.micros});
        }else task.resolve({verified:task.key,buffer:data.buffer,micros:data.micros});`);
  edit('function prepare(key,source,relative,stride,demand){',
    'const borrow='+plan.expression+';\n  function prepare(key,source,relative,stride,demand,claim){');
  edit('lane.pending={key,id,relative,demand,size:stride,resolve,reject};',
    `const target=claim&&borrow(claim.issued,claim.witnessed,!!lane,!!claim.place)
      ?claim.place.lend(key,stride):undefined;
    lane.pending={key,id,relative,demand,target,size:stride,resolve,reject};`);
  edit('try{lane.worker.postMessage({id,source,relative,stride});}catch(error){stop(error);}',
    'try{lane.worker.postMessage({id,source,relative,stride,target});}catch(error){stop(error,lane);}');
  return source;
}
export function transport(){
  let source=base.dispatch();
  source=replace(source,'consume(source,key,span,stride,team){','consume(source,key,span,stride,team,place){');
  source=replace(source,'team.prepare(key,source.source,relative,stride,true)',
    'team.prepare(key,source.source,relative,stride,true,{issued:!!job,witnessed:!!span.proof,place})');
  const part=source.slice(source.indexOf('const result=await transfer;'),source.indexOf('      const blob=',source.indexOf('const result=await transfer;')));
  assert(part.includes('span.verified=result;')&&part.includes('return new Uint8Array(result.buffer);'));
  return replace(source,part,replace(replace(part,'result.buffer.byteLength','result.target.byteLength'),
    'return new Uint8Array(result.buffer);','return result.target;'));
}
function lower(name,text){
  text=base.lower(name,text);
  if(name==='lane.mjs')return worker(text);
  if(name==='lanes.mjs')return team(text);
  if(name!=='gather.mjs')return text;
  text=replace(text,'ahead.consume(generation,key,spans.get(key),stride,team)',
    'ahead.consume(generation,key,spans.get(key),stride,team,place)');
  // Peer placement is inside lastRead. Only charge local post-receipt work
  // to the tail of the critical interval.
  return replace(text,'const grant=place(key,bytes);\n      tail+=grant.micros;',
    `const receipt=spans.get(key).verified;
      const grant=place(key,bytes,receipt?.target?receipt:undefined);
      if(!receipt?.target)tail+=grant.micros;`);
}
export function prelude(format){
  return base.parent.bundle(format,{lower,modules(b){
    b.onLoad({filter:/\/tools\/pins\/ingress\.mjs$/},()=>({contents:ingress(),loader:'js'}));
    b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:transport(),loader:'js'}));
  }});
}
export const prior=base.prelude;
