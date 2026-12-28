// A request names a mathematical target and its boundary condition.
// A proposal trace is an additional observable only if requested. Host
// grants and timing evidence are independently revocable.
import {identity} from './intent.mjs';
import {selectRealization} from './continuation.mjs';
import {isLabel} from '../../node_modules/prism-code/src/uorc.mjs';

const label=x=>typeof x==='string'&&isLabel(6,x);
export function generationPrice({binding,demand,provider,authority,program,proposal=null},schedule){
  if(![binding,demand,provider,authority,program].every(label)||proposal!==null&&!label(proposal))
    throw Error('Incomplete generation contract');
  return {binding,demand,provider,authority,program,proposal,schedule:structuredClone(schedule)};
}

// The authority determines which measurements describe the current
// workload. Estimates can cover concurrent lanes and independent reads.
// A measured duration never dictates how many tokens may be generated.
export function chooseGeneration({binding,demand,proposal=null},offers,trust){
  if(!label(binding)||!label(demand)||proposal!==null&&!label(proposal)||typeof trust!=='function')
    throw Error('Invalid generation demand');
  const subject=identity({binding,demand,proposal});
  const choices=[];
  for(const offer of offers){
    const {measurement,capacity,enabled,open}=offer;
    if(offer.binding!==binding||offer.demand!==demand||proposal!==null&&offer.proposal!==proposal)continue;
    const record=generationPrice(offer,measurement.schedule);
    const receipt=identity(record);
    if(identity(measurement)!==receipt||trust(receipt)!==true)continue;
    choices.push({subject,schedule:record.schedule,capacity,enabled,open,receipt,
      program:record.program,provider:record.provider});
  }
  const {offer,costs}=selectRealization(subject,choices);
  const {receipt,program,provider}=offer;
  function open(){
    if(offer.enabled()!==true||trust(receipt)!==true)throw Error('Revoked generation plan');
    return offer.open();
  }
  return Object.freeze({subject,receipt,program,provider,costs,open});
}
