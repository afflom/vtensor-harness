// Diagnostic only. The counter is an observation of completion of the
// digest operation. It can never authorize a payload or publish a view.
import {replace} from '../ready/lower.mjs';
import {bundle} from './lower.mjs';
import {lowerOwner,lowerLane,extra as service} from './definition.mjs';

export const counters={
  'vtensor.probe.issued':'probeIssued',
  'vtensor.probe.computed':'probeComputed',
  'vtensor.probe.received':'probeReceived',
  'vtensor.probe.groups':'probeGroups',
  'vtensor.probe.ready':'probeReady',
  'vtensor.probe.ready_tail_us':'probeReadyTailUs',
  'vtensor.probe.open_tail_us':'probeOpenTailUs'
};
export function watch(stats){
  const done=new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT));
  let issued=0,received=0,join;
  function issue(){
    if(join)throw Error('Overlapping admission');
    issued++;
    return done;
  }
  function arrive(){
    if(++received>issued)throw Error('Duplicate reply');
    if(join&&received===issued)settle();
  }
  function settle(){
    const elapsed=Math.round((performance.now()-join.entered)*1000);
    if(join.ready)stats.probeReadyTailUs+=elapsed;
    else stats.probeOpenTailUs+=elapsed;
    if(Atomics.exchange(done,0,0)!==issued)throw Error('Incomplete digest set');
    issued=received=0;
    join=undefined;
  }
  function request(){
    if(!issued)return;
    if(join)throw Error('Overlapping request');
    const entered=performance.now(),computed=Atomics.load(done,0);
    if(computed<received||computed>issued)throw Error('Impossible digest count');
    stats.probeGroups++;
    stats.probeIssued+=issued;
    stats.probeComputed+=computed;
    stats.probeReceived+=received;
    join={entered,ready:computed===issued};
    if(join.ready)stats.probeReady++;
    if(received===issued)settle();
  }
  return {issue,request,arrive};
}
function lane(text){
  text=replace(text,'data:{bytes,id,source}','data:{bytes,id,source,done}');
  return replace(text,'if(source)self.postMessage','if(source)Atomics.add(done,0,1);\n    if(source)self.postMessage');
}
function owner(text){
  const fields=Object.values(counters).map(k=>k+':0').join(',');
  text=replace(text,'proofLanes:0','proofLanes:0,'+fields);
  text=replace(text,'const lanes=[];', 'const observe=('+watch.toString()+')(stats);const lanes=[];');
  text=replace(text,'lane.worker.postMessage({id,source})','lane.worker.postMessage({id,source,done:observe.issue()})');
  text=replace(text,'function batch(count){','function batch(count){observe.request();');
  return replace(text,'stats.concurrentProofJobs++;','stats.concurrentProofJobs++;observe.arrive();');
}
export function profile(candidate){
  const port=candidate?{lane:text=>lane(lowerLane(text)),owner:text=>owner(lowerOwner(text))}:{lane,owner};
  return {extra:candidate?{...service,...counters}:counters,prelude:format=>bundle(format,port)};
}
