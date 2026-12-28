import {placement} from './placement.mjs';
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
  const distance=Math.min(next??Infinity,p.next??Infinity,p.revisit?.()??Infinity);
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
  const entries=new Set(),locks=new Set(),planned=new Set(),exhausted=new Set();
  let invalidate,layout,describe,mapped=false;
  let used=0,peak=0,retired=0,decisions=0,heap;
  function release(p) {
    if (!entries.has(p)||p.pinned) throw Error('Live or unknown representation');
    entries.delete(p);
    planned.delete(p);
    used-=p.bytes;
  }
  function retire(victims) {
    ++decisions;
    for (const p of victims) {
      p.retire();
      release(p);
      retired+=p.bytes;
    }
  }
  function makeRoom(bytes,limit=capacity) {
    if (!natural(bytes)||!natural(limit)) throw Error('Invalid provider capacity');
    if (used+bytes>limit) {
      retire(retirements(entries,used+bytes-limit));
    }
    debit('storageBytes',limit,used+bytes);
  }
  function prepare(count,bytes) {
    if (!layout) throw Error('Unbound executable provider');
    let locked=0;
    for(const p of locks) locked+=p.bytes;
    if (locked+count*bytes>capacity) throw Error('Insufficient residency for active dependencies');
    return layout.prepare(count,bytes,capacity,exhausted);
  }
  function acquire(bytes) {return prepare(1,bytes)[0];}
  function touch(p) {
    if (!entries.has(p)) throw Error('Unknown residency dependency');
    p.pinned=true;
    locks.add(p);
  }
  const joins=[];
  function unlock() {
    while(joins.length) joins.pop()();
    for(const p of locks) {
      if (p.block) layout.consumed(p.block);
      p.pinned=false;
    }
    locks.clear();
  }
  function schedule(onChange) {
    exhausted.clear();
    invalidate?.();
    invalidate=onChange;
    for(const p of planned){
      p.next=undefined;
      if(p.block&&!p.revisit)layout.demandChanged(p.block);
    }
    planned.clear();
  }
  function consume(p){
    if(!planned.delete(p))return;
    p.next=undefined;
    if(p.block&&!p.revisit)layout.demandChanged(p.block);
  }
  function demand(p,distance) {
    if (!entries.has(p)||!natural(distance)||!distance) throw Error('Invalid dependency distance');
    const first=p.next===undefined;
    p.next=Math.min(p.next??Infinity,distance);
    if(first&&p.block&&!p.revisit)layout.demandChanged(p.block);
    planned.add(p);
  }
  // Observation consumes a disclosed use. The previous visit establishes
  // an interval, never a future dependency or a right to reuse a result.
  function observe(p,previous,clock) {
    const now=clock();
    if(!entries.has(p)||!natural(previous)||!natural(now)||previous>=now)
      throw Error('Invalid residency observation');
    const interval=now-previous;
    p.next=undefined;
    planned.delete(p);
    p.revisit=()=>Math.max(1,interval-(clock()-now));
    if(p.block)layout.demandChanged(p.block);
  }
  function claim(bytes,measure,retire,ptr,immutable=false) {
    if (!natural(bytes)||!bytes||typeof measure!=='function') throw Error('Invalid representation');
    makeRoom(bytes);
    const p={bytes,measure,retire,immutable};
    if (ptr!==undefined) p.block=layout.publish(ptr,p);
    entries.add(p);
    used+=bytes;
    peak=Math.max(used,peak);
    touch(p);
    return p;
  }
  return {
    purchase(bytes,bid,alignment=1){
      if(!natural(alignment)||!alignment)throw Error('Invalid placement alignment');
      if(!natural(bytes)||!bytes)throw Error('Invalid representation size');
      return layout.purchase(bytes,capacity,exhausted,bid,alignment);
    },
    afterRead(f){joins.push(f);},
    unpin(p){locks.delete(p);p.pinned=false;},
    exhaust(p){if (p.block) exhausted.add(p.block);},
    vacate(ptr){layout.release(ptr);},
    prepare,acquire,makeRoom,touch,unlock,release,claim,schedule,demand,observe,consume,
    // A mapped region reserves logical addresses only. Live offers, not
    // the size of the address space, count against the physical grant.
    map(ptr,size,view){
      if(layout||!natural(ptr)||!ptr||!natural(size)||!size)throw Error('Invalid provider mapping');
      heap=view;
      let tail=size;
      layout=placement(()=>{tail=0;return ptr;},undefined,()=>tail,retire,compare,quote,add,empty);
      layout.release(layout.prepare(1,size,size,exhausted)[0]);
      mapped=true;
    },
    bind(alloc,free,view,tail){
      heap=view;
      layout??=placement(alloc,free,tail,retire,compare,quote,add,empty);
    },
    // Immutable leaves enter the executable heap once. The CPU subsequently
    // receives only addresses. The source buffer is never retained here.
    install(src,restore,onRelease,at) {
      if (!natural(restore)) throw Error('Missing weight measurement');
      const ptr=at??acquire(src.length);
      try {
        const dst=heap();
        if (ptr+src.length>dst.length) throw Error('Weight extent outside heap');
        const start=performance.now();
        dst.set(src,ptr);
        const micros=restore+Math.ceil((performance.now()-start)*1000);
        const offer=claim(src.length,()=>({restore:micros,write:0}),()=>{
          onRelease();
          layout.release(ptr);
        },ptr,true);
        return {ptr,offer};
      } catch(e){layout.release(ptr);throw e;}
    },
    resize(limit){
      if(!natural(limit)) throw Error('Invalid provider capacity');
      if(!mapped)layout?.trim(limit);
      makeRoom(0,limit);
      capacity=limit;
    },
    describe(f){describe=f;},
    stats:()=>({...describe?.(),poolCapacityBytes:capacity,poolLiveBytes:used,poolPeakBytes:peak,
      poolRetiredBytes:retired,poolDecisions:decisions,...layout?.stats()})
  };
}
