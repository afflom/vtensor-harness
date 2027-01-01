// Hooks in the admitted proof port, before the worker bundle is emitted.
import {state,finish,complete,settle,costs,revoke} from './shared.mjs';
import {equalKappa} from '../../src/prism/simd.mjs';
import {payloadKappa,payloadReady} from '../../src/prism/payload.mjs';

export async function write({target,signal,key,source}){
  try{
    await payloadReady;
    if(Atomics.load(signal,0)===state.revoked)return finish(signal,state.drained);
    const bytes=new Uint8Array(await Blob.prototype.arrayBuffer.call(source));
    if(bytes.byteLength!==target.byteLength||!(target.buffer instanceof SharedArrayBuffer))
      throw Error('Invalid operand span');
    if(Atomics.load(signal,0)===state.revoked)return finish(signal,state.drained);
    const start=performance.now();
    target.set(bytes);
    const placed=performance.now();
    const digest=payloadKappa(target);
    const micros=Math.round((performance.now()-placed)*1000);
    if(!equalKappa(digest,key))throw Error('Invalid direct operand');
    complete(signal,micros,Math.ceil((placed-start)*1000));
  }catch{
    finish(signal,state.failed);
  }
}

export function issue(lane,grant,key,source,stats){
  const {target,signal}=grant;
  const task={reject(){finish(signal,state.poison);}};
  lane.pending=task;
  try{lane.worker.postMessage({target,signal,key,source});}
  catch{finish(signal,state.failed);}
  stats.directIssuedBytes+=target.byteLength;
  stats.directIssuedJobs++;
  function collect(){
    if(task.collected)return;
    if(lane.pending!==task)throw Error('Lost operand writer');
    const status=Atomics.load(signal,0);
    if(status===state.poison||status===state.writing||status===state.revoked)throw Error('Unsettled operand writer');
    lane.pending=null;
    task.collected=true;
  }
  return {grant,
    cancel(){revoke(signal);},
    async drain(){
      await settle(signal);
      collect();
    },
    async accept(){
      if(Atomics.load(signal,0)===state.ready)stats.directReadyJobs++;
      else await settle(signal);
      collect();
      const {micros,placement}=costs(signal);
      grant.micros=placement;
      stats.concurrentProofJobs++;
      stats.concurrentProofBytes+=target.byteLength;
      stats.proofJobs++;
      return {verified:key,bytes:target,micros};
    }
  };
}
