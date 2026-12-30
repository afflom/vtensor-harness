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
  function available(owner,snapshot=read){
    let outstanding=0;
    for(const slot of leases){
      if(!slot.measure){
        if(slot!==owner)outstanding+=slot.startup;
        continue;
      }
      const {fixed,mapped,live,workspace,swap,backing}=slot.measure();
      requireBytes(fixed,mapped,live,workspace,swap,backing);
      requireBytes(workspace+backing,live+swap,fixed+Math.max(mapped,slot.graph,slot.minimum));
      if(workspace>live||backing>swap||workspace+backing>mapped||fixed!==live-workspace+swap-backing)
        throw Error('Contradictory workspace evidence');
      // A replacement request arrives after the old scheduler has joined
      // and unmapped scratch. The kernel is authoritative about live pages.
      if(slot===owner){
        if(mapped)throw Error('Previous graph still owns scratch');
        outstanding+=swap;
      }else{
        // Count only the unpaid part of startup. A growing private
        // footprint cannot consume the first graph's protected minimum.
        const extent=Math.max(mapped,slot.graph,slot.minimum);
        outstanding+=Math.max(slot.startup,fixed+extent)-live;
      }
    }
    requireBytes(outstanding);
    // Read host headroom after ownership. Pages faulted while collecting
    // samples must not manufacture credit against an older host snapshot.
    const {bytes,threads}=snapshot();
    requireBytes(bytes);
    return {free:Math.max(0,bytes-outstanding),threads};
  }
  function open(startup=0,minimum=0){
    requireBytes(startup,minimum);
    if(minimum>startup)throw Error('Invalid startup demand');
    const slot={startup,minimum,graph:0};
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
        const {free}=available(slot);
        if(free<minimum)throw Error('Insufficient physical workspace for one causal position');
        // Publish synchronously, before returning credit over the private pipe.
        slot.startup=0;
        slot.minimum=minimum;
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
        slot.graph=graph;
      },
      close(){leases.delete(slot);}
    };
  }
  return {
    open,
    peer(primary,snapshot=read){
      const {minimum,fixed}=primary();
      const {free,threads}=available(null,snapshot);
      requireBytes(minimum,fixed,minimum+fixed,threads);
      if(!minimum)throw Error('Missing minimum graph');
      if(leases.size>=threads||free<fixed+minimum)return;
      return open(fixed+minimum,minimum);
    }
  };
}
