// A closed acquisition graph binds one immutable file grant to ordered,
// disjoint destinations. Transport buffers drain after scatter. No caller can
// observe a prepared operand until verification of the complete family.
const check=ok=>{if(!ok)throw Error('Invalid acquisition contract');};
const index=n=>Number.isSafeInteger(n)&&n>=0;

export function admission({size,transport,available,groups}){
  check(index(size)&&index(transport)&&index(available)&&Array.isArray(groups));
  let peak=0,reads=0,bytes=0,prepared=0,scopes=0;
  const locations=new Map();
  for(const {uses,batches} of groups){
    const pending=new Set();
    let offset=0;
    for(const [i,{key,at,start,end,to}] of uses.entries()){
      check(typeof key==='string'&&key&&index(start)&&index(end)&&end>start&&end<=size);
      check(index(at)&&(!i||at>=uses[i-1].at)&&to===offset);
      check(!pending.has(key));
      pending.add(key);
      const prior=locations.get(key);
      if(prior)check(prior.start===start&&prior.end===end);
      else locations.set(key,{start,end});
      offset+=end-start;
      check(index(offset)&&offset<=available);
    }
    prepared=Math.max(prepared,offset);
    for(const batch of batches){
      let active=0;
      check(batch.length);
      for(const {start,end,parts} of batch){
        let cursor=start;
        check(parts.length&&index(start)&&index(end));
        for(const i of parts){
          check(index(i)&&i<uses.length);
          const part=uses[i];
          check(pending.delete(part.key)&&part.start===cursor);
          cursor=part.end;
        }
        check(cursor===end);
        active+=end-start;
        check(index(active)&&active<=transport);
        reads++;
      }
      peak=Math.max(peak,active);
      bytes+=active;
      check(index(bytes));
    }
    check(!pending.size);
    scopes++;
  }
  return {peak,prepared,reads,bytes,scopes};
}

export async function acquire(file,plan,digest,consume,signal){
  signal?.throwIfAborted();
  check(file instanceof Blob&&file.size===plan.size);
  plan=structuredClone(plan);
  const {peak,prepared,reads,bytes,scopes}=admission(plan);
  const arena=new Uint8Array(prepared),proofs=new Set();
  let firstMs,started=performance.now(),copied=0,checks=0,proofBytes=0,readMs=0,copyMs=0,proofMs=0,visits=0;
  for(const {uses,batches} of plan.groups){
    for(const batch of batches){
      signal?.throwIfAborted();
      const startTime=performance.now();
      const results=await Promise.allSettled(batch.map(async({start,end})=>{
        const part=Blob.prototype.slice.call(file,start,end);
        const buffer=await Blob.prototype.arrayBuffer.call(part);
        check(buffer.byteLength===end-start);
        return new Uint8Array(buffer);
      }));
      readMs+=performance.now()-startTime;
      signal?.throwIfAborted();
      for(const r of results)if(r.status==='rejected')throw r.reason;
      const copy=performance.now();
      for(const [j,{start,parts}] of batch.entries()){
        const src=results[j].value;
        for(const i of parts){
          const v=uses[i];
          arena.set(src.subarray(v.start-start,v.end-start),v.to);
          copied+=v.end-v.start;
        }
        src.buffer.transferToFixedLength(0);
        results[j].value=null;
      }
      copyMs+=performance.now()-copy;
    }
    const proving=performance.now();
    for(const {key,start,end,to} of uses){
      if(proofs.has(key))continue;
      if(digest(arena.subarray(to,to+end-start))!==key)throw Error('Invalid acquisition payload');
      proofs.add(key);
      checks++;
      proofBytes+=end-start;
    }
    proofMs+=performance.now()-proving;
    signal?.throwIfAborted();
    // Emit only the logical slot and address to the receipt observer.
    // Exposing a subarray would also grant access to the full arena.
    for(const {key,at,start,end,to} of uses){
      signal?.throwIfAborted();
      check(consume(key,at,to,end-start)===undefined);
      if(firstMs===undefined)firstMs=performance.now()-started;
      visits++;
    }
  }
  signal?.throwIfAborted();
  check(copied===bytes);
  return {peak,prepared,reads,bytes,scopes,copied,checks,proofBytes,readMs,copyMs,proofMs,visits,firstMs};
}
