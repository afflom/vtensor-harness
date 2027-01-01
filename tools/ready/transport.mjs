// Immutable transport is a separate domain from executable placement. A
// read can run while the previous gather owns *all* available heap grants.
// No following gather is allowed to mutate a descriptor or pin a destination
// until the current numerical consumer has joined.
export function transport(decide,resolve,read=blob=>Blob.prototype.arrayBuffer.call(blob)){
  const stats={issuedBytes:0,joinedBytes:0,withdrawnBytes:0,transportLeadMicros:0,transportWaitMicros:0,
    transportFrontiers:0,transportColumns:0,transportProducts:0};
  const issued=new Map();
  let generation,started;
  function request(blob){
    // Observe a failed read even if the numerical consumer is withdrawn.
    // Failure cannot produce a buffer and is never retried.
    return read(blob).then(buffer=>({buffer}),error=>({error}));
  }
  function extend(source,route,offsets,stride,resident,team){
    if(!source||!route)return;
    if(issued.size||source.length!==route.length*stride)throw Error('Unsettled transport domain');
    const begin=(offsets.at(-1)-source.start)/stride+1;
    if(!Number.isSafeInteger(begin)||begin<=0||begin>route.length)throw Error('Unbound route frontier');
    for(const offset of offsets){
      const columns=route[(offset-source.start)/stride];
      if(!Number.isSafeInteger(columns)||columns<1)throw Error('Invalid route column count');
      stats.transportColumns+=columns;
      stats.transportProducts++;
    }
    // The browser discloses the ordered gather indices. Bound simultaneous
    // source buffers by the very same reservation used by a synchronous
    // gather. Resident inputs need no transport. No output is anticipated.
    const credit=source.retention*stride;
    if(!Number.isSafeInteger(credit)||credit<=0||credit>source.capacity)
      throw Error('Invalid transport capacity');
    let outstanding=0;
    for(let i=begin;i<route.length&&outstanding<credit;i++){
      if(!route[i])continue;
      outstanding+=stride;
      const key=resolve(source,i);
      if(issued.has(key)||!decide(true,true,resident.has(key),false).prepare)continue;
      if(!issued.size){
        generation=source;started=performance.now();stats.transportFrontiers++;
      }
      const relative=i*stride;
      const blob=Blob.prototype.slice.call(source.source,relative,relative+stride);
      const inflight=team&&!source.proofs.has(relative)&&team.prepare(key,blob);
      const promise=inflight?inflight.catch(error=>({error})):request(blob);
      issued.set(key,{relative,stride,promise});
      stats.issuedBytes+=stride;
    }
  }
  async function withdraw(){
    const jobs=[...issued.values()];
    issued.clear();
    generation=undefined;
    for(const item of jobs){
      await item.promise;
      stats.withdrawnBytes+=item.stride;
    }
  }
  function match(source,spans){
    if(!issued.size)return true;
    if(source!==generation)return false;
    for(const [key,job] of issued)if(spans.get(key)?.relative!==job.relative)return false;
    stats.transportLeadMicros+=Math.round((performance.now()-started)*1000);
    return true;
  }
  async function consume(source,key,span,stride){
    const job=issued.get(key);
    if(!job)return new Uint8Array(await read(span.blob));
    if(generation!==source||job.relative!==span.relative||job.stride!==stride)
      throw Error('Unbound transport receipt');
    issued.delete(key);
    if(!issued.size)generation=undefined;
    const result=await job.promise;
    stats.joinedBytes+=stride;
    if('error' in result)throw result.error;
    if(result.verified){
      if(result.verified!==key||result.buffer.byteLength!==stride)throw Error('Unbound proof result');
      span.verified=result;
    }
    return new Uint8Array(result.buffer);
  }
  return {extend,match,consume,withdraw,stats,get pending(){return issued.size;}};
}
