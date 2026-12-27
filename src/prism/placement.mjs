// Each backing region belongs to a disclosed graph selection. Adjacent
// unoccupied intervals coalesce. Borrowers never move, including at growth.
export function placement(allocate,free,tail,retire,compare,quote,add,empty) {
  const regions=new Set(),leases=new Map(),holes=new Set(),order=new Set();
  let reserved=0,peak=0,allocations=0,reuses=0,pressure=0,planMicros=0;
  function discard(block) {
    const region=block.region;
    holes.delete(block);
    regions.delete(region);
    reserved-=region.size;
    free(region.ptr);
  }
  function release(ptr) {
    const block=leases.get(ptr);
    if (!block) throw Error('Unknown placement');
    leases.delete(ptr);
    order.delete(block);
    block.offer=undefined;
    let current=block;
    if (current.left && holes.has(current.left)) {
      const before=current.left;
      before.size+=current.size;
      before.right=current.right;
      if (before.right) before.right.left=before;
      current=before;
    }
    if (current.right && holes.has(current.right)) {
      const after=current.right;
      holes.delete(after);
      current.size+=after.size;
      current.right=after.right;
      if (current.right) current.right.left=current;
    }
    holes.add(current);
  }
  function bestHole(size) {
    let best;
    for (const h of holes) {
      if (h.size===size) return h;
      if (h.size>size && (!best || h.size<best.size)) best=h;
    }
    return best;
  }
  function take(block,size) {
    holes.delete(block);
    if (block.size>size) {
      const rest={region:block.region,ptr:block.ptr+size,size:block.size-size,
        left:block,right:block.right};
      if (rest.right) rest.right.left=rest;
      block.right=rest;
      block.size=size;
      holes.add(rest);
    }
    leases.set(block.ptr,block);
    return block.ptr;
  }
  function room(limit) {
    const available=tail ? tail() : limit-reserved;
    if (!Number.isSafeInteger(available) || available<0) throw Error('Invalid contiguous capacity');
    return Math.min(available,limit-reserved);
  }
  function grow(bytes,limit) {
    if (bytes>room(limit)) throw Error('Unadmitted physical span');
    const ptr=allocate(bytes);
    if (!ptr) {
      ++pressure;
      throw Error('Provider allocation refused');
    }
    const region={ptr,size:bytes};
    const first={ptr,size:bytes,region};
    region.first=first;
    holes.add(first);
    regions.add(region);
    reserved+=bytes;
    peak=Math.max(peak,reserved);
    ++allocations;
    return first;
  }
  // Zero-obligation releases are a minimum. A split route discloses its
  // exhausted operands. Otherwise break ties by the last consumer barrier
  // across the entire provider. Matching the incoming size first would
  // silently reserve separate pools for different quantization formats.
  function resolve(size,exhausted) {
    for(const candidates of [exhausted,order]) for(const block of candidates) {
      if (!block.offer || block.offer.pinned || block.region.size<size) continue;
      let width=holes.has(block.left)?block.left.size:0;
      const victims=[];
      for(let b=block;b;b=b.right) {
        if (!holes.has(b)) {
          if (!b.offer || b.offer.pinned || compare(quote(b.offer),empty)) break;
          victims.push(b.offer);
        }
        width+=b.size;
        if (width>=size) return victims;
      }
    }
    // If every feasible interval has a cost, compare the contiguous runs.
    let best;
    for (const region of regions) {
      if (region.size<size) continue;
      for (let start=region.first;start;start=start.right) {
        let cost=empty,n=0;
        const victims=[];
        for(let b=start;b;b=b.right) {
          if (!holes.has(b)) {
            if (!b.offer || b.offer.pinned) break;
            cost=add(cost,quote(b.offer));
            victims.push(b.offer);
          }
          n+=b.size;
          if (n<size) continue;
          if (!best || compare(cost,best.cost)<0) best={cost,victims};
          if (!compare(cost,empty)) return victims;
          break;
        }
      }
    }
    if (!best) throw Error('Insufficient contiguous residency for active dependencies');
    return best.victims;
  }
  function prepare(count,size,limit,exhausted) {
    if (![count,size,count*size].every(n=>Number.isSafeInteger(n)&&n>0) || count*size>limit)
      throw Error('Invalid selection span');
    const start=performance.now();
    const pointers=[];
    try {
      while (pointers.length<count) {
        let block=bestHole(size);
        if (!block) {
          const units=Math.min(count-pointers.length,Math.floor(room(limit)/size));
          if (units) block=grow(units*size,limit);
          else {
            const victims=resolve(size,exhausted);
            retire(victims);
            block=bestHole(size);
            if (!block) throw Error('Unresolved physical interval');
            ++reuses;
          }
        } else ++reuses;
        pointers.push(take(block,size));
      }
      return pointers;
    } catch (error) {
      for (const ptr of pointers) release(ptr);
      throw error;
    } finally {
      planMicros+=Math.ceil((performance.now()-start)*1000);
    }
  }
  return {
    prepare,release,
    consumed(block) {
      order.delete(block);
      order.add(block);
    },
    publish(ptr,offer) {
      const b=leases.get(ptr);
      if(!b || b.offer || b.size!==offer.bytes) throw Error('Invalid placement publication');
      b.offer=offer;
      order.add(b);
      return b;
    },
    trim(limit) {
      if (reserved<=limit) return;
      const choices=[];
      for(const region of regions) {
        let cost=empty;
        const victims=[];
        for(let b=region.first;b;b=b.right) {
          if (holes.has(b)) continue;
          if (!b.offer || b.offer.pinned) {cost=null;break;}
          victims.push(b.offer);
          cost=add(cost,quote(b.offer));
        }
        if (cost) choices.push({region,victims,cost});
      }
      choices.sort((a,b)=>compare(a.cost,b.cost));
      for (const {region,victims} of choices) {
        if (reserved<=limit) break;
        if (victims.length) retire(victims);
        if (!holes.has(region.first)||region.first.size!==region.size) throw Error('Live placement');
        discard(region.first);
      }
      if (reserved>limit) throw Error('Insufficient residency for active dependencies');
    },
    stats:()=>({poolReservedBytes:reserved,poolReservedPeakBytes:peak,poolAllocations:allocations,
      poolReuses:reuses,poolPressure:pressure,poolPlanMicros:planMicros})
  };
}
