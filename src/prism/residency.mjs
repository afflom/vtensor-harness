import { debit } from './admission.mjs';

const natural = n => Number.isSafeInteger(n) && n >= 0;
const empty = {unknown:0,micros:0,distance:Infinity};
const add = (a,b) => ({unknown:a.unknown+b.unknown,micros:a.micros+b.micros,
  distance:Math.min(a.distance,b.distance)});
const compare = (a,b) => a.unknown-b.unknown || a.micros-b.micros ||
  (a.distance===b.distance ? 0 : b.distance-a.distance);

// Retirement incurs a write only for unbacked data. A single reload serves
// the next disclosed use, however many queries consume it while resident.
// An unmeasured transfer is an independent obligation, never a time estimate.
export function quote(p) {
  const {restore,write,next}=p.measure ? p.measure() : p;
  const distance=Math.min(next??Infinity,p.next??Infinity);
  const reload=distance===Infinity ? 0 : restore;
  if (![write,reload].every(v=>v===null||natural(v)) ||
      (distance!==Infinity && (!natural(distance)||!distance))) throw Error('Invalid residency quote');
  return {unknown:Number(write===null)+Number(reload===null),
    micros:(write??0)+(reload??0),distance};
}

// Within a size class the cheapest k offers form an optimal prefix.
// Combine prefixes, coalescing equivalent byte counts. Tie-break on the
// farthest next dependency. Locks are non-negotiable until the barrier.
export function retirements(candidates, required) {
  if (!natural(required)) throw Error('Invalid residency demand');
  if (!required) return [];
  const groups=new Map(), dead=[];
  let free=0;
  for (const p of candidates) {
    if (p.pinned) continue;
    if (!natural(p.bytes) || !p.bytes) throw Error('Invalid residency offer');
    const cost=quote(p);
    if (!cost.unknown && !cost.micros && cost.distance===Infinity) {
      dead.push(p);
      free+=p.bytes;
      // No other admissible set can improve a zero-obligation plan.
      if (free>=required) return dead;
    }
    if (!groups.has(p.bytes)) groups.set(p.bytes,[]);
    groups.get(p.bytes).push({p,cost});
  }
  let frontier=new Map([[0,{cost:empty}]]);
  const sizes=[...groups.keys()].sort((a,b)=>b-a);
  for(const size of sizes) {
    const items=groups.get(size).sort((a,b)=>compare(a.cost,b.cost));
    const next=new Map(), prefix=[empty];
    for (const item of items) {
      if ((prefix.length-1)*size>=required) break;
      prefix.push(add(prefix.at(-1),item.cost));
    }
    for(const [prior,plan] of frontier) {
      const need=Math.ceil((required-prior)/size);
      for(let count=size===sizes.at(-1)?need:0;count<=need && count<prefix.length;count++) {
        const bytes=Math.min(required,prior+size*count);
        const cost=add(plan.cost,prefix[count]);
        if (!next.has(bytes)||compare(cost,next.get(bytes).cost)<0)
          next.set(bytes,{cost,plan,items,count});
      }
    }
    frontier=next;
  }
  let best=frontier.get(required);
  if (!best) throw Error('Insufficient residency for active dependencies');
  const result=[];
  while (best.plan) {
    for(let i=0;i<best.count;i++) result.push(best.items[i].p);
    best=best.plan;
  }
  return result;
}

// One account per activation. Each physical representation has one charge,
// regardless of how many views refer to it. No tensor has a slot count.
export function residency(capacity=0) {
  const entries=new Set(),locks=new Set(),planned=new Set();
  let invalidate,pressure=0;
  let used=0,peak=0,retired=0,decisions=0,allocate,deallocate,heap;
  function release(p) {
    if (!entries.has(p)||p.pinned) throw Error('Live or unknown representation');
    entries.delete(p);
    planned.delete(p);
    used-=p.bytes;
  }
  function makeRoom(bytes,limit=capacity) {
    if (!natural(bytes)||!natural(limit)) throw Error('Invalid provider capacity');
    if (used+bytes>limit) {
      const victims=retirements(entries,used+bytes-limit);
      ++decisions;
      for(const p of victims) {
        p.retire();
        release(p);
        retired+=p.bytes;
      }
    }
    debit('storageBytes',limit,used+bytes);
  }
  // A byte quote alone cannot promise a contiguous extent. An allocator
  // refusal is direct evidence of placement pressure. Resolve another
  // admissible retirement before issuing the same dependency again.
  function relieve(bytes) {
    if (!natural(bytes) || !bytes) throw Error('Invalid allocation demand');
    let available=used;
    for (const p of locks) available-=p.bytes;
    if (!available) return false;
    ++pressure;
    // An external consumer (for example the sampler) may also need
    // contiguous space. Never revoke a live lease in order to satisfy it.
    makeRoom(Math.min(bytes,available),used);
    return true;
  }
  function acquire(bytes) {
    makeRoom(bytes);
    let ptr;
    do {ptr=allocate(bytes);} while (!ptr && relieve(bytes));
    if (!ptr) throw Error('Provider allocation refused');
    return ptr;
  }
  function touch(p) {
    if (!entries.has(p)) throw Error('Unknown residency dependency');
    p.pinned=true;
    locks.add(p);
  }
  function unlock() {
    for(const p of locks) p.pinned=false;
    locks.clear();
  }
  function schedule(onChange) {
    invalidate?.();
    invalidate=onChange;
    for(const p of planned) p.next=undefined;
    planned.clear();
  }
  function demand(p,distance) {
    if (!entries.has(p)||!natural(distance)||!distance) throw Error('Invalid dependency distance');
    p.next=Math.min(p.next??Infinity,distance);
    planned.add(p);
  }
  function claim(bytes,measure,retire) {
    if (!natural(bytes)||!bytes||typeof measure!=='function') throw Error('Invalid representation');
    makeRoom(bytes);
    const p={bytes,measure,retire};
    entries.add(p);
    used+=bytes;
    peak=Math.max(used,peak);
    touch(p);
    return p;
  }
  return {
    unpin(p){locks.delete(p);p.pinned=false;},
    relieve,acquire,makeRoom,touch,unlock,release,claim,schedule,demand,
    bind(alloc,free,view){allocate=alloc;deallocate=free;heap=view;},
    // Immutable leaves enter the executable heap once. The CPU subsequently
    // receives only addresses. The source buffer is never retained here.
    install(src,restore,onRelease) {
      if (!natural(restore)) throw Error('Missing weight measurement');
      const ptr=acquire(src.length);
      try {
        const dst=heap();
        if (ptr+src.length>dst.length) throw Error('Weight extent outside heap');
        const start=performance.now();
        dst.set(src,ptr);
        const micros=restore+Math.ceil((performance.now()-start)*1000);
        const offer=claim(src.length,()=>({restore:micros,write:0}),()=>{
          onRelease();
          deallocate(ptr);
        });
        return {ptr,offer};
      } catch(e){deallocate(ptr);throw e;}
    },
    resize(limit){makeRoom(0,limit);capacity=limit;},
    stats:()=>({poolCapacityBytes:capacity,poolLiveBytes:used,poolPeakBytes:peak,
      poolRetiredBytes:retired,poolDecisions:decisions,poolPressure:pressure})
  };
}
