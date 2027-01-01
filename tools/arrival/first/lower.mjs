// Compose two previously admitted effects, reading an immutable Blob
// and proving its bytes, at the earliest unclaimed point of the gather.
// A pending transfer is never reissued. An already resident proof is reused.
import {replace,prelude as bundle} from '../../ready/lower.mjs';
import {extra as events,fields as observed,transportSource as original,lowerInput} from '../lower.mjs';

const first={
  'vtensor.proof.first_jobs':'firstJobs',
  'vtensor.proof.first_bytes':'firstBytes'
};
export const extra={...events,...first};
export const fields={...observed,...first};

export function transportSource(){
  let code=original();
  const edit=(a,b)=>{code=replace(code,a,b);};
  edit('function residual(spans){','function residual(spans,team){');
  edit('stats.residualJobs+=count;',`let peers=team.free();
    for(const [key,job] of issued)if(!job.proving&&!spans.get(key).proof)peers--;
    for(const [key,span] of spans){
      if(peers<=0||count<=1)break;
      if(issued.has(key)||span.proof)continue;
      span.reader=team.prepare;
      peers--;
      count--;
    }
    stats.residualJobs+=count;`);
  edit('if(!job)return new Uint8Array(await read(span.blob));',`if(span.reader){
      if(job||span.proof)throw Error('Conflicting first-use grant');
      const result=await span.reader(key,span.blob,true);
      if(!result||result.verified!==key||result.buffer.byteLength!==stride)
        throw Error('Unbound first-use receipt');
      span.verified=result;
      return new Uint8Array(result.buffer);
    }
    if(!job)return new Uint8Array(await read(span.blob));`);
  return code;
}
export function lowerFirst(name,source){
  let code=lowerInput(name,source);
  const edit=(a,b)=>{code=replace(code,a,b);};
  if(name==='gather.mjs'){
    edit('const verify=team.batch(ahead.residual(spans));',
      'let arrivals=keys.length;const verify=team.batch(ahead.residual(spans,team),()=>arrivals);');
    edit('lastRead=performance.now();tail=0;', 'lastRead=performance.now();tail=0;arrivals--;');
  }
  if(name==='lanes.mjs'){
    edit('proofLanes:0','firstBytes:0,firstJobs:0,proofLanes:0');
    edit('function batch(count){','function batch(count,pending){');
    // Having no other verifier left to assign does not imply the owner
    // can block. It still services other independent outstanding readers.
    edit('if(remaining){','if(pending()){');
    edit('function prepare(key,source){','function prepare(key,source,first=false){');
    edit('const lane=lanes.find(l=>!l.pending);',`let lane=lanes.find(l=>!l.pending);
    if(first&&!lane&&lanes.length+1<capacity)lane=allocate();`);
    edit('lane.pending={key,id,size:source.size,resolve,reject};',
      'lane.pending={key,id,size:source.size,resolve,reject,first};');
    edit('stats.concurrentProofBytes+=task.size;\n        stats.concurrentProofJobs++;',`if(task.first){
          stats.firstBytes+=task.size;
          stats.firstJobs++;
        }else{
          stats.concurrentProofBytes+=task.size;
          stats.concurrentProofJobs++;
        }`);
    edit('return {stats,admit,batch,stop,prepare,available:',
      'return {stats,admit,batch,stop,prepare,free:()=>capacity-1-lanes.filter(l=>l.pending).length,available:');
  }
  return code;
}
export function prelude(format){
  return bundle(format,{
    modules(b){
      b.onLoad({filter:/\/tools\/ready\/transport\.mjs$/},()=>({contents:transportSource(),loader:'js'}));
    },
    lower:lowerFirst
  });
}
