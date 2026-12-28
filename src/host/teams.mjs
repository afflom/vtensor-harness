import {createServer} from 'node:net';
import {once} from 'node:events';

// One private control channel per child. A positive width is acknowledged
// only after the previous operation has joined. No tensor data crosses it.
export async function teamChannel(path, maximum, report) {
  let peer,pending,failure,width=0;
  function fail(reason){
    failure??=reason;
    pending?.reject(failure);
    pending=undefined;
    peer?.destroy();
    server.close();
  }
  const server=createServer(socket=>{
    if(peer||failure){socket.destroy();return;}
    peer=socket;
    server.close();
    socket.on('error',fail);
    socket.on('close',()=>fail(Error('Worker grant channel closed')));
    socket.on('data',chunk=>{
      if(!pending||chunk.length>pending.word.length-pending.pos)
        return fail(Error('Unexpected worker grant'));
      const {word,pos,resolve}=pending;
      if(!word.subarray(pos,pos+chunk.length).equals(chunk))
        return fail(Error('Mismatched worker grant'));
      pending.pos+=chunk.length;
      if(pending.pos===word.length){
        width=word.readUInt32LE();
        pending=undefined;
        resolve();
      }
    });
  });
  server.listen(path);
  await once(server,'listening');
  return {
    maximum,
    get width(){return width;},
    close:fail,
    async resize(next){
      if(!Number.isSafeInteger(next)||next<=0||next>maximum)throw Error('Invalid team grant');
      // The backend binds during initialization, before the health and
      // model round trips. Reject an incompatible executable immediately.
      if(failure)throw failure;
      if(!peer)throw Error('Worker did not bind its team');
      if(pending)throw Error('Concurrent grant writes');
      if(width===next)return;
      const start=performance.now();
      const word=Buffer.alloc(Uint32Array.BYTES_PER_ELEMENT);
      word.writeUInt32LE(next);
      const receipt=Promise.withResolvers();
      pending={...receipt,word,pos:0};
      peer.write(word);
      await receipt.promise;
      report(next,performance.now()-start);
    }
  };
}

// Only the ready set participates. While a participant is starting or has
// released its graph, it consumes no compute grant. Serialize transitions,
// never inference. Shrinks must settle before any expansion can proceed.
export function shareTeams(capacity){
  let tail=Promise.resolve();
  const active=new Set();
  function update(action){
    const job=tail.then(action);
    tail=job.catch(()=>{});
    return job;
  }
  async function place(){
    if(!active.size)return;
    const total=capacity();
    if(!Number.isSafeInteger(total)||total<active.size)throw Error('Insufficient provider threads');
    const teams=[...active].sort((a,b)=>a.maximum-b.maximum);
    let left=total;
    const plan=teams.map((team,i)=>{
      const next=Math.min(team.maximum,Math.ceil(left/(teams.length-i)));
      left-=next;
      return {team,next};
    });
    for(const shrink of [true,false]){
      const changes=plan.filter(({team,next})=>next!==team.width&&(next<team.width)===shrink);
      const results=await Promise.allSettled(changes.map(({team,next})=>team.resize(next)));
      for(const result of results)if(result.status==='rejected')throw result.reason;
    }
  }
  return team=>update(async()=>{
    if(active.has(team))throw Error('Duplicate worker claim');
    active.add(team);
    try{await place();}
    catch(error){
      active.delete(team);
      await place();
      throw error;
    }
    return ()=>update(async()=>{
      if(!active.delete(team))throw Error('Unknown worker claim');
      await place();
    });
  });
}
