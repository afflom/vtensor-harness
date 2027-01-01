// Contract an exclusive read with its sole proof consumer. Only the
// immutable slice on a dedicated port has this lifetime. The gather
// owner must remain able to receive other reads and cancellations.
import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {demand} from '../../prism/obligations/demand.mjs';
import {replace} from '../ready/lower.mjs';
import verifier from '../../prism/verifier.json' with {type:'json'};

export const extra={
  'vtensor.proof.worker_read_us':'workerReadMicros',
  'vtensor.proof.worker_verify_us':'workerVerifyMicros',
  'vtensor.proof.round_trip_us':'workerRoundTripMicros'
};
const read='await Blob.prototype.arrayBuffer.call(source)';
const digest='const payload=payloadKappa(bytes);';
const transfer='self.postMessage({id,payload,micros,buffer:bytes.buffer},[bytes.buffer]);';

export function compile(lane,owner){
  const boundary=['await payloadReady;',read,digest,transfer];
  let last=-1;
  for(const effect of boundary){
    assert.equal(lane.split(effect).length,2,effect);
    const next=lane.indexOf(effect);
    assert(next>last,'Unordered proof');
    last=next;
  }
  // Reject further suspension points on the read -> proof -> transfer path.
  assert(!lane.slice(lane.indexOf(read)+read.length,last).includes('await '));
  const chain=['const lane=lanes.find(l=>!l.pending);','if(!lane)return;',
    'lane.pending={key,id,size:source.size,resolve,reject};','lane.worker.postMessage({id,source})'];
  last=owner.indexOf('function prepare(key,source)');
  assert(last>=0);
  for(const effect of chain){
    last=owner.indexOf(effect,last);
    assert(last>=0,effect);
  }
  assert(owner.includes('!equalKappa(data.payload,task.key)'));
  const plan=demand({
    axes:['grant'],
    sources:[['slice','immutable-blob','immutable',['grant']],['request','ticket','seed',['grant']]],
    instructions:{
      retrieve:{inputs:['immutable-blob'],output:'bytes',law:identity({read})},
      attest:{inputs:['bytes'],output:'proof',law:verifier.source},
      returnView:{inputs:['ticket','bytes','proof'],output:'receipt',law:identity({transfer,chain})}
    },
    nodes:{view:['retrieve','slice'],proof:['attest','view'],reply:['returnView','request','view','proof']},
    observations:[['reply','receipt',['grant']]]
  });
  const {schedule,release,roots}=plan.manifest;
  assert.equal(schedule.length,1);
  assert.deepEqual(release[roots[0].step],schedule[0].steps.slice(0,-1));
  return plan;
}

export function lowerLane(text){
  let code=replace(text,'self.onmessage=', 'let reader;\nself.onmessage=');
  code=replace(code,'if(source){','let readMicros;\n    if(source){\n      const entered=performance.now();');
  code=replace(code,read,'(reader??=new FileReaderSync()).readAsArrayBuffer(source)');
  code=replace(code,'if(bytes.byteLength!==source.size)',
    'readMicros=Math.round((performance.now()-entered)*1000);\n      if(bytes.byteLength!==source.size)');
  return replace(code,transfer,transfer.replace('micros,buffer','micros,readMicros,buffer'));
}

export function lowerOwner(text){
  const fields=Object.values(extra).map(name=>name+':0').join(',');
  let code=replace(text,'concurrentProofJobs:0','concurrentProofJobs:0,'+fields);
  code=replace(code,'lane.pending={key,id,size:source.size,resolve,reject};',
    'lane.pending={key,id,size:source.size,resolve,reject,issued:performance.now()};');
  code=replace(code,'data.buffer.byteLength!==task.size||',
    'data.buffer.byteLength!==task.size||!Number.isSafeInteger(data.readMicros)||data.readMicros<0||');
  return replace(code,'stats.concurrentProofBytes+=task.size;',`stats.workerReadMicros+=data.readMicros;
        stats.workerVerifyMicros+=data.micros;
        stats.workerRoundTripMicros+=Math.round((performance.now()-task.issued)*1000);
        stats.concurrentProofBytes+=task.size;`);
}
