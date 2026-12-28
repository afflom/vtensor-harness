// Execution times are evidence about a particular provider and demand.
// A physical root is one means of satisfying a causal key. Its price
// conveys no rights to read it. Keep inputs and leases out of the record.
import {identity} from './intent.mjs';
import {timeline} from './schedule.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';

const check=ok=>{if(!ok)throw Error('Invalid frontier evidence');};
const label=v=>typeof v==='string'&&isLabel(6,v);

function origin({kind,address,store}){
  if(kind==='prefill')return {kind};
  check(kind==='restore'&&label(address)&&typeof store?.scope==='string'&&store.scope);
  return {kind,address,scope:store.scope};
}

// Observed serial execution is one schedule. Concurrent providers may
// supply their measured DAG directly. Never add sub-timers to wall time.
export function serialSchedule(events,bytes){
  check(events.length&&Number.isSafeInteger(bytes)&&bytes>0);
  const tasks=events.map(({id,kind,micros,transportBytes},i)=>({
    id,kind,micros,transportBytes,lanes:['provider'],requires:i?[events[i-1].id]:[]
  }));
  return {resources:{provider:0},tasks,
    reservations:[{from:tasks[0].id,through:tasks.at(-1).id,bytes}]};
}

export function frontierRecord(context,{key,demand},choice,schedule){
  check([context,key,demand].every(label));
  const plan=structuredClone(schedule);
  const {micros,peakBytes}=timeline({steps:[]},plan);
  check(micros>0&&peakBytes>0);
  return {context,key,demand,origin:origin(choice),schedule:plan};
}

// Receipts come from an independent measurement authority. Snapshot the
// exact schedule before consulting it. Validate this invocation's bytes,
// scope and physical source, including after transport between processes.
export function priceFrontier(context,target,choices,trust){
  check(typeof trust==='function');
  const result=[];
  for(const {kind,address,store,inputs,measurement} of choices){
    const choice={kind,address,store,inputs};
    const record=frontierRecord(context,target,choice,measurement.schedule);
    const receipt=identity(record);
    if(identity(measurement)!==receipt||trust(receipt)!==true)continue;
    check(kind!=='prefill'||inputs!=null);
    result.push({...choice,schedule:record.schedule,receipt,scope:record.origin.scope});
  }
  return result;
}
