import {payloadKappa} from '../../src/prism/payload.mjs';
import {equalKappa} from '../../src/prism/simd.mjs';

export function spawn(script){
  const url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
  try{return new Worker(url);}finally{URL.revokeObjectURL(url);}
}

// The gather owner is already a verifier. Only simultaneous, unwitnessed
// publications can request additional lanes. A returned transfer must match
// the unique outstanding obligation on the port that issued it.
export function verification(create){
  const stats={proofLanes:0,proofJobs:0,proofTransfers:0,proofReturns:0,proofBytes:0,proofReturnBytes:0};
  const lanes=[];
  let capacity,failure;
  function admit(width){
    if(!Number.isSafeInteger(width)||width<1||capacity!==undefined&&capacity!==width)
      throw Error('Invalid verification grant');
    capacity=width;
  }
  function stop(error){
    failure??=error;
    for(const lane of lanes){
      lane.worker.terminate();
      lane.pending?.reject(failure);
      lane.pending=null;
    }
  }
  function allocate(){
    const worker=create(),lane={worker,pending:null};
    lanes.push(lane);
    stats.proofLanes++;
    worker.onerror=worker.onmessageerror=()=>stop(Error('Verification lane failed'));
    worker.onmessage=({data})=>{
      const task=lane.pending;
      if(!task||data?.id!==task.id||data.error||!(data.bytes instanceof Uint8Array)||
         !(data.bytes.buffer instanceof ArrayBuffer)||data.bytes.byteLength!==task.size||
         data.bytes.buffer.byteLength!==task.size||!Number.isSafeInteger(data.micros)||data.micros<0||
         typeof data.payload!=='string'){
        stop(Error('Invalid verification receipt'));
        return;
      }
      lane.pending=null;
      stats.proofReturns++;
      stats.proofReturnBytes+=task.size;
      task.resolve(data);
    };
    return lane;
  }
  function batch(count){
    if(!capacity||failure)throw failure??Error('Missing verification grant');
    let remaining=count;
    return async(key,bytes)=>{
      if(failure)throw failure;
      if(--remaining<0)throw Error('Undisclosed verification');
      const id=++stats.proofJobs;
      // Keep the owner available to service outstanding reads. The last
      // arrival, or the next arrival when all peers are busy, runs locally.
      let lane;
      if(remaining){
        lane=lanes.find(l=>!l.pending);
        if(!lane&&lanes.length+1<capacity)lane=allocate();
      }
      let result;
      if(lane){
        const {promise,resolve,reject}=Promise.withResolvers();
        const size=bytes.byteLength;
        lane.pending={id,size,resolve,reject};
        try{
          lane.worker.postMessage({id,bytes},[bytes.buffer]);
          stats.proofTransfers++;
          stats.proofBytes+=size;
        }catch(error){stop(error);}
        result=await promise;
      }else{
        const start=performance.now();
        const payload=payloadKappa(bytes);
        result={payload,bytes,micros:Math.round((performance.now()-start)*1000)};
      }
      if(!equalKappa(result.payload,key))throw Error('Qwen expert identity mismatch');
      return result;
    };
  }
  return {stats,admit,batch,stop};
}
