import {address} from './admission.mjs';
import {bindFixed} from './fixed.mjs';
import {extentPlan} from './extents.mjs';
import {equalKappa} from './simd.mjs';
import {createVerifier} from './payload.mjs';
import artifact from '../../prism/verifier.json' with {type:'json'};

const requireThat=(ok,message)=>{if(!ok)throw Error(message);};
const integer=Number.isSafeInteger;

// The caller supplies a pinned manifest and a synchronous, stable read lease.
// Receipts belong to this particular backing. Equal labels elsewhere do not
// certify an unseen copy. No handle exported here grants whole-shard trust.
export async function openCheckpoint(shards,catalog,expected,provider){
  const pinned=Object.hasOwn(expected,'fixed')?{...expected}:expected;
  const controller=new AbortController(),{signal}=controller;
  const proofs=new Map(),sources=new Map(),byIndex=[];
  const counters={fixedBytes:0,headerBytes:0,requestedBytes:0,transportBytes:0,
    indexBytes:0,indexMicros:0,indexFlags:0,verifiedFixedLeaves:0,fixedHitBytes:0,
    authenticationBytes:0,verifiedLeafBytes:0,verifiedLeaves:0,reuseProofBytes:0,reads:0,
    verificationMicros:0,ioMicros:0,yieldMicros:0,scratchBytes:artifact.bytes+artifact.width};
  let hash,scratch,index,busy=false;
  function close(){
    if(signal.aborted)return;
    provider.signal?.removeEventListener('abort',close);
    controller.abort();
    proofs.clear();
    sources.clear();
    byIndex.length=0;
    index=hash=scratch=undefined;
    provider.close();
  }
  function check(){
    signal.throwIfAborted();
    try{provider.check();signal.throwIfAborted();}
    catch(e){close();throw e;}
  }
  function transfer(i,at,out){
    const start=performance.now();
    const n=provider.read(i,at,out);
    counters.ioMicros+=(performance.now()-start)*1000;
    signal.throwIfAborted();
    requireThat(n===out.byteLength,'Short checkpoint read');
    counters.transportBytes+=n;
    counters.reads++;
  }
  // Yield at the verifier's transfer boundary. This prevents long startup
  // scans from starving revocation on an event-loop provider.
  async function fixed(i,shard){
    hash.begin();
    for(const {start,end} of shard.parts){
      for(let at=start;at<end;at+=scratch.length){
        const chunk=scratch.subarray(0,Math.min(end-at,scratch.length));
        transfer(i,at,chunk);
        const verifyStart=performance.now();
        hash.update(chunk);
        const yieldStart=performance.now();
        counters.verificationMicros+=(yieldStart-verifyStart)*1000;
        counters.fixedBytes+=chunk.length;
        await provider.yield();
        signal.throwIfAborted();
        counters.yieldMicros+=(performance.now()-yieldStart)*1000;
      }
    }
    const start=performance.now();
    requireThat(equalKappa(hash.finish(),shard.fixed),'Checkpoint extent identity mismatch');
    counters.verificationMicros+=(performance.now()-start)*1000;
  }
  function verify(label,feed){
    const start=performance.now(),io=counters.ioMicros;
    hash.begin();
    feed();
    requireThat(equalKappa(hash.finish(),label),'Checkpoint extent identity mismatch');
    counters.verificationMicros+=(performance.now()-start)*1000-(counters.ioMicros-io);
  }
  function stream(i,start,end,consume){
    for(let at=start;at<end;at+=scratch.length){
      const chunk=scratch.subarray(0,Math.min(end-at,scratch.length));
      transfer(i,at,chunk);
      hash.update(chunk);
      consume?.(at,chunk);
    }
  }
  function guarded(out,action){
    requireThat(!busy,'Concurrent checkpoint read');
    busy=true;
    try{
      check();
      action();
      check();
      return out;
    }catch(e){
      close();
      out.fill(0);
      throw e;
    }finally{busy=false;}
  }
  // One physical transfer into the caller's destination for the entire
  // requested span. Only the two partial edges can require extra reads.
  function dense(i,segment,start,out){
    transfer(i,start,out);
    const {width,seen}=index;
    const end=start+out.length;
    let ordinal=Math.floor((start-segment.start)/width);
    for(let base=segment.start+ordinal*width;base<end;base+=width,ordinal++){
      const id=segment.first+ordinal,limit=Math.min(base+width,segment.end);
      const left=Math.max(base,start),right=Math.min(end,limit);
      if(seen[id]){
        counters.fixedHitBytes+=right-left;
        continue;
      }
      verify(index.leaf(id),()=>{
        stream(i,base,left);
        hash.update(out.subarray(left-start,right-start));
        stream(i,right,limit);
      });
      seen[id]=1;
      counters.authenticationBytes+=left-base+limit-right;
      counters.fixedBytes+=limit-base;
      counters.verifiedFixedLeaves++;
    }
  }
  function header(i,start,end){
    signal.throwIfAborted();
    const part=byIndex[i]?.parts;
    requireThat(integer(start)&&integer(end)&&end>start&&
      part?.some(p=>p.start<=start&&end<=p.end),'Unverified header range');
    const segment=index?.layouts[i].segments.get(0);
    if(index)requireThat(start>=0&&end<=segment.end,'Unverified header range');
    const out=new Uint8Array(end-start);
    return guarded(out,()=>{
      if(index)dense(i,segment,start,out);
      else transfer(i,start,out);
      counters.headerBytes+=out.length;
    }).buffer;
  }
  function selected(i,range,start,end,out){
    const {stride}=range,seen=proofs.get(range);
    for(let id=Math.floor((start-range.start)/stride);range.start+id*stride<end;id++){
      const base=range.start+id*stride,limit=base+stride;
      const left=Math.max(base,start),right=Math.min(limit,end);
      const dest=out.subarray(left-start,right-start);
      if(seen.has(id)){
        transfer(i,left,dest);
        counters.reuseProofBytes+=dest.length;
        continue;
      }
      verify(range.leaf(id),()=>{
        if(dest.length===stride){
          transfer(i,base,dest);
          hash.update(dest);
        }else stream(i,base,limit,(at,chunk)=>{
          const lo=Math.max(left,at),hi=Math.min(right,at+chunk.length);
          if(lo<hi)dest.set(chunk.subarray(lo-at,hi-at),lo-left);
        });
      });
      seen.add(id);
      counters.authenticationBytes+=stride-dest.length;
      counters.verifiedLeaves++;
      counters.verifiedLeafBytes+=stride;
    }
  }
  function bind(operands){
    check();
    const bound=new Map(),claimed=new Set();
    for(const w of operands){
      const {source,offset,bytes}=w,end=offset+bytes,shard=sources.get(source);
      requireThat(shard&&integer(offset)&&offset>=0&&integer(bytes)&&bytes>0&&end<=shard.size&&
        address({sha256:source,offset,bytes})===w.address&&!bound.has(w.address),'Invalid checkpoint operand');
      const range=shard.ranges.find(r=>offset<r.end&&end>r.start);
      if(range){
        requireThat(offset===range.start&&end===range.end&&w.name===range.name&&
          w.shape.at(-1)===range.units,'Incompatible indexed operand');
        claimed.add(range);
      }
      const segment=index?.layouts[shard.index].segments.get(offset);
      if(index&&!range)requireThat(offset>0&&segment?.end===end,'Incompatible fixed operand');
      bound.set(w.address,{i:shard.index,source,offset,bytes,range,segment});
    }
    requireThat(claimed.size===proofs.size,'Incomplete checkpoint operands');
    return (w,at,n,target)=>{
      signal.throwIfAborted();
      const b=bound.get(w.address);
      requireThat(b&&w.source===b.source&&w.offset===b.offset&&w.bytes===b.bytes&&
        integer(at)&&at>=0&&integer(n)&&n>0&&at+n<=b.bytes,'Invalid checkpoint span');
      const out=target??new Uint8Array(n);
      requireThat(out instanceof Uint8Array&&out.byteLength===n,'Invalid checkpoint destination');
      const start=b.offset+at;
      return guarded(out,()=>{
        if(b.range)selected(b.i,b.range,start,start+n,out);
        else if(index)dense(b.i,b.segment,start,out);
        else transfer(b.i,start,out);
        counters.requestedBytes+=n;
      });
    };
  }
  try{
    provider.signal?.throwIfAborted();
    provider.signal?.addEventListener('abort',close,{once:true});
    check();
    requireThat(integer(provider.capacity)&&provider.capacity>=counters.scratchBytes,'Insufficient verifier capacity');
    requireThat(shards.length&&address(shards.map(({bytes,kappa})=>({bytes,kappa})))===expected.root,
      'Unbound checkpoint manifest');
    const plan=extentPlan(shards.map(s=>s.bytes),catalog,expected);
    for(const [i,shard] of plan.shards.entries()){
      const {sha256,bytes}=shards[i];
      requireThat(sha256&&!sources.has(sha256),'Duplicate checkpoint source');
      sources.set(sha256,{...shard,index:i,size:bytes});
      for(const range of shard.ranges)proofs.set(range,new Set());
      byIndex.push(shard);
    }
    hash=await createVerifier();
    check();
    scratch=new Uint8Array(artifact.width);
    const indexed=Object.hasOwn(pinned,'fixed');
    requireThat(indexed===!!provider.fixed,'Missing or unexpected fixed evidence');
    if(indexed){
      const start=performance.now();
      index=bindFixed(plan,pinned,provider.fixed,hash,provider.capacity-counters.scratchBytes);
      counters.indexMicros=(performance.now()-start)*1000;
      counters.indexBytes=index.size;
      counters.indexFlags=index.count;
      counters.scratchBytes+=index.size+index.count;
      requireThat(index.layouts.every(l=>l.header<=provider.capacity-counters.scratchBytes),
        'Insufficient fixed header capacity');
      check();
    }else{
      // The aggregate catalog has exactly one admissible proof per shard.
      for(const [i,shard] of byIndex.entries()){
        await fixed(i,shard);
        check();
      }
    }
    const headers=index&&Object.freeze(index.layouts.map(l=>l.header));
    return Object.freeze({bind,header,headers,signal,close,check,stats:()=>({...counters})});
  }catch(e){close();throw e;}
}
