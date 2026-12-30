// One transaction per graph shape change. The host already charges resident
// private pages, file mappings and other processes. Reserve only outstanding
// demand, including peers that have not reached their first graph yet.
import {capacity} from './capacity.mjs';

const bytes=n=>Number.isSafeInteger(n)&&n>=0;
function requireBytes(...ns){
  if(!ns.every(bytes))throw Error('Invalid workspace evidence');
}

export function workspaces(read=capacity){
  const leases=new Set();
  function available(owner,host){
    let outstanding=0;
    requireBytes(host.bytes);
    for(const slot of leases){
      if(!slot.measure){
        if(slot!==owner)outstanding+=slot.startup;
        continue;
      }
      const {fixed,mapped,live,workspace,swap,backing}=slot.measure();
      requireBytes(fixed,mapped,live,workspace,swap,backing);
      if(workspace+backing>mapped||fixed!==live-workspace+swap-backing)
        throw Error('Contradictory workspace evidence');
      // A replacement request arrives after the old scheduler has joined
      // and unmapped scratch. The kernel is authoritative about live pages.
      if(slot===owner){
        if(mapped)throw Error('Previous graph still owns scratch');
        outstanding+=swap;
      }else{
        outstanding+=Math.max(slot.startup,fixed+Math.max(mapped,slot.graph))-live;
      }
    }
    requireBytes(outstanding);
    return Math.max(0,host.bytes-outstanding);
  }
  function open(startup=0){
    const slot={startup,graph:0};
    leases.add(slot);
    function active(){
      if(!leases.has(slot))throw Error('Workspace lease closed');
    }
    return {
      bind(measure){
        active();
        if(slot.measure||typeof measure!=='function')throw Error('Invalid worker binding');
        slot.measure=measure;
      },
      request(minimum,target,width){
        active();
        requireBytes(minimum,target,width);
        if(!slot.measure||slot.pending||!minimum||minimum>target||!width)
          throw Error('Invalid graph demand');
        const free=available(slot,read());
        if(free<minimum)throw Error('Insufficient physical workspace for one causal position');
        // Publish synchronously, before returning credit over the private pipe.
        slot.graph=Math.min(target,free);
        slot.pending={minimum,width};
        return {available:free,requested:target,granted:slot.graph};
      },
      commit(capacity,graph,width){
        active();
        requireBytes(capacity,graph,width);
        if(!slot.pending||capacity!==slot.graph||graph<slot.pending.minimum||
            graph>capacity||!width||width>slot.pending.width)
          throw Error('Unadmitted graph plan');
        slot.pending=undefined;
        slot.startup=0;
        slot.graph=graph;
      },
      close(){leases.delete(slot);}
    };
  }
  return {
    open,
    peer(primary,host=read()){
      const {minimum,fixed}=primary();
      requireBytes(minimum,fixed,minimum+fixed,host.threads);
      if(!minimum)throw Error('Missing minimum graph');
      if(leases.size>=host.threads||available(null,host)<fixed+minimum)return;
      return open(fixed+minimum);
    }
  };
}
