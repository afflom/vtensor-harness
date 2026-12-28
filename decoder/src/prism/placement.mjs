// Each backing region belongs to a disclosed graph selection. Adjacent
// unoccupied intervals coalesce. Borrowers never move, including at growth.
export function placement(allocate,free,tail,retire,compare,quote,add,empty) {
  // Leaves in barrier order. Each internal node holds the largest contiguous
  // span starting at a possible zero-obligation offer. A finite return
  // distance excludes a zero-cost tie even when restoration is free.
  // Quotes for other offers and for priced intervals remain live.
  function candidatesBySpan() {
    const leaves=new Map(),blocked=new Map();
    let root;
    function measure(n) {
      n.height=1+Math.max(n.left.height,n.right.height);
      n.span=Math.max(n.left.span,n.right.span);
    }
    function replace(a,b) {
      const p=a.parent;
      b.parent=p;
      if (!p) root=b;
      else if (p.left===a) p.left=b;
      else p.right=b;
    }
    function rotate(n,tall,other) {
      const x=n[tall];
      replace(n,x);
      n[tall]=x[other];
      n[tall].parent=n;
      x[other]=n;
      n.parent=x;
      measure(n);
      measure(x);
      return x;
    }
    function balance(n) {
      while(n) {
        measure(n);
        if (Math.abs(n.left.height-n.right.height)>1) {
          const [tall,other]=n.left.height>n.right.height?['left','right']:['right','left'];
          const x=n[tall];
          if (x[other].height>x[tall].height) rotate(x,other,tall);
          n=rotate(n,tall,other);
        }
        n=n.parent;
      }
    }
    function forget(n) {
      if (!n.stop) return;
      const refs=blocked.get(n.stop);
      refs.delete(n);
      if (!refs.size) blocked.delete(n.stop);
      n.stop=undefined;
    }
    function refresh(n) {
      if (!n) return;
      const b=n.block;
      const end=n.stop?n.stop.ptr:b.region.ptr+b.region.size;
      n.span=b.offer.next!==undefined || b.offer.revisit ? 0 :
        end-(holes.has(b.left)?b.left.ptr:b.ptr);
      for (let p=n.parent;p;p=p.parent) {
        const span=Math.max(p.left.span,p.right.span);
        if (p.span===span) break;
        p.span=span;
      }
    }
    function* ordered(n,size) {
      // Follow parent links. Each leaf is yielded only once, independent
      // of tree depth. The tree is stable until the plan is committed.
      while(n){
        if(n.span>=size){
          if(!n.block){n=n.left;continue;}
          yield n.block;
        }
        while(n.parent && n.parent.right===n)n=n.parent;
        n=n.parent?.right;
      }
    }
    return {
      add(block) {
        const n={block,height:0};
        leaves.set(block,n);
        refresh(n);
        if (!root) {root=n;return;}
        let last=root;
        while(last.right) last=last.right;
        const p={left:last,right:n};
        replace(last,p);
        last.parent=n.parent=p;
        balance(p);
      },
      delete(b) {
        const n=leaves.get(b);
        if (!n) return;
        leaves.delete(b);
        forget(n);
        const p=n.parent;
        if (!p) {root=undefined;return;}
        replace(p,p.left===n?p.right:p.left);
        balance(p.parent);
      },
      refreshBlock(b) { refresh(leaves.get(b)); },
      // A warm neighbor ends the cold interval for every preceding
      // candidate in this run. No guessed reuse distance is involved.
      stopAt(offers,stop) {
        if (!offers.length) return;
        for(const offer of offers) {
          const n=leaves.get(offer.block);
          if (!n || n.stop===stop) continue;
          forget(n);
          n.stop=stop;
          if (!blocked.has(stop)) blocked.set(stop,new Set());
          blocked.get(stop).add(n);
          refresh(n);
        }
      },
      unblock(stop) {
        const refs=blocked.get(stop);
        if (!refs) return;
        blocked.delete(stop);
        for (const n of refs) {n.stop=undefined;refresh(n);}
      },
      eligible:size=>ordered(root,size)
    };
  }
  const regions=new Set(),leases=new Map(),holes=new Set(),order=candidatesBySpan();
  const widths=new Map(),firstWidths=new Map(),cold=candidatesBySpan(),warm=new Set();
  let installedBytes=0n,consumedBytes=0n;
  function detach(block) {
    order.delete(block);
    cold.delete(block);
    warm.delete(block);
    for (const index of [widths,firstWidths]) {
      const set=index.get(block.size);
      set?.delete(block);
      if (!set?.size) index.delete(block.size);
    }
  }
  function indexWidth(index,block) {
    if (!index.has(block.size)) index.set(block.size,new Set());
    index.get(block.size).add(block);
  }
  function unprotected(block) {
    // A formerly recurrent view joins the unprotected order at expiry.
    // Keep that index monotone independently of the actual last consumer.
    block.availableSince=consumedBytes;
    cold.unblock(block);
    cold.add(block);
    indexWidth(firstWidths,block);
  }
  function remember(block) {
    if (!block.offer.immutable) return;
    order.add(block);
    if (block.hot) warm.add(block);
    else unprotected(block);
    indexWidth(widths,block);
    block.barrier=consumedBytes;
  }
  let purchaseMicros=0,reserved=0,peak=0,allocations=0,reuses=0,pressure=0,planMicros=0;
  // Each free extent occurs once in the bucket for its current size.
  // Use the smallest sufficient size, then the earliest available extent.
  // Splits, joins and released regions update both indices together.
  const available=new Map();
  function insert(block) {
    holes.add(block);
    if (!available.has(block.size)) available.set(block.size,new Set());
    available.get(block.size).add(block);
  }
  function remove(block) {
    const bucket=available.get(block.size);
    if (!holes.delete(block) || !bucket?.delete(block)) throw Error('Invalid free interval');
    if (!bucket.size) available.delete(block.size);
  }
  function discard(block) {
    const region=block.region;
    remove(block);
    regions.delete(region);
    reserved-=region.size;
    free(region.ptr);
  }
  function release(ptr) {
    const block=leases.get(ptr);
    if (!block) throw Error('Unknown placement');
    leases.delete(ptr);
    detach(block);
    cold.unblock(block);
    block.offer=undefined;
    let current=block;
    if (current.left && holes.has(current.left)) {
      const before=current.left;
      remove(before);
      before.size+=current.size;
      before.right=current.right;
      if (before.right) before.right.left=before;
      current=before;
    }
    if (current.right && holes.has(current.right)) {
      const after=current.right;
      remove(after);
      current.size+=after.size;
      current.right=after.right;
      if (current.right) current.right.left=current;
    }
    insert(current);
    // Only the right neighbor can gain bytes from a growing hole.
    order.refreshBlock(current.right);
    cold.refreshBlock(current.right);
  }
  // A byte-addressed source can leave an unaligned suffix. The alignment
  // belongs to the new consumer, not the source that created the hole.
  const padding=(ptr,alignment)=>(alignment-ptr%alignment)%alignment;
  function bestHole(size,alignment=1) {
    const exact=available.get(size);
    if (exact) for(const b of exact) if (!(b.ptr%alignment)) return b;
    let best;
    for (const [width,blocks] of available) {
      if (width<=size || (best && best.size<=width)) continue;
      for(const b of blocks) if (width-size>=padding(b.ptr,alignment)) {
        best=b;
        break;
      }
    }
    return best;
  }
  function take(block,size,alignment=1) {
    const skip=padding(block.ptr,alignment);
    if(block.size-size<skip)throw Error('Invalid placement alignment');
    if(skip){
      // Both fragments remain available to byte-addressed consumers.
      take(block,skip);
      const ptr=take(block.right,size);
      release(block.ptr);
      return ptr;
    }
    remove(block);
    if (block.size>size) {
      const rest={region:block.region,ptr:block.ptr+size,size:block.size-size,
        left:block,right:block.right};
      if (rest.right) rest.right.left=rest;
      block.right=rest;
      block.size=size;
      insert(rest);
    }
    const neighbor=holes.has(block.right)?block.right.right:block.right;
    order.refreshBlock(neighbor);
    cold.refreshBlock(neighbor);
    leases.set(block.ptr,block);
    return block.ptr;
  }
  function room(limit) {
    const available=tail ? tail() : limit-reserved;
    if (!Number.isSafeInteger(available) || available<0) throw Error('Invalid contiguous capacity');
    // A mapped address domain can exceed the current physical grant.
    // It provides reusable intervals but cannot grant negative growth.
    return Math.max(0,Math.min(available,limit-reserved));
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
    insert(first);
    regions.add(region);
    reserved+=bytes;
    peak=Math.max(peak,reserved);
    ++allocations;
    return first;
  }
  // Zero-obligation releases are a minimum. A split route discloses its
  // exhausted operands. Prefer views without a witnessed return, then
  // compare the full order. Every pass respects pins and disclosed costs.
  function resolve(size,exhausted,optional=false,alignment=1) {
    for(const candidates of [exhausted,cold,order]) {
      // A failed contiguous interval also rules out every suffix for
      // this pass. A different eligibility set requires a new proof.
      const failed=new Set();
      for(const block of candidates===exhausted?exhausted:candidates.eligible(size)) {
        if (failed.has(block)) continue;
        if (!block.offer || block.offer.pinned || block.region.size<size) continue;
        let width=holes.has(block.left)?block.left.size:0;
        const need=size+padding(block.ptr-width,alignment);
        if (block.region.ptr+block.region.size-block.ptr+width<need) continue;
        const victims=[];
        for(let b=block;b;b=b.right) {
          if (!holes.has(b)) {
            if (candidates===cold && b.offer && b.hot) {
              cold.stopAt(victims,b);
              break;
            }
            if (!b.offer || b.offer.pinned || compare(quote(b.offer),empty)) break;
            failed.add(b);
            victims.push(b.offer);
          }
          width+=b.size;
          if (width>=need) {
            // A single exact interval can avoid fragmenting a region or
            // evicting a newer neighbor. It must have stood through a full
            // pool's worth of demand or precede the latest displaced input.
            // This is a tie between known zero-cost releases only.
            if (candidates!==exhausted && (width!==size || victims.length>1)) {
              let frontier=consumedBytes-BigInt(reserved);
              const age=candidates===cold?'availableSince':'barrier';
              for(const p of victims) if (p.immutable && p.block[age]>frontier)
                frontier=p.block[age];
              const index=candidates===cold?firstWidths:widths;
              for(const peer of index.get(size)??[]) {
                if (peer[age]>frontier) break;
                if (!(peer.ptr%alignment) && !peer.offer.pinned && !compare(quote(peer.offer),empty)) return [peer.offer];
              }
            }
            return victims;
          }
        }
      }
    }
    if (optional) return null;
    // Positive-cost runs. Every nonnegative interval has a shortest
    // sufficient prefix. Its right edge never moves backwards when the
    // left edge advances. Two stacks share the ordered segment reductions
    // between those prefixes. Each offer is quoted once in this pass.
    const front=[],back=[];
    let best,first,after;
    for(const region of regions){
      if(region.size<size)continue;
      let start=region.first,end=start,bytes=0,total=empty;
      front.length=back.length=0;
      while(start){
        if(bytes<size){
          if(!end)break;
          if(!holes.has(end)&&(!end.offer||end.offer.pinned)){
            // No run can cross an uncommitted or pinned interval.
            start=end=end.right;
            front.length=back.length=bytes=0;
            total=empty;
            continue;
          }
          const value=holes.has(end)?empty:quote(end.offer);
          if(start===end&&end.size>=size){
            // A sufficient leaf is already its own reduction.
            if(!best||compare(value,best)<0){
              best=value;
              first=start;
              after=end.right;
              if(!compare(value,empty))break;
            }
            start=end=end.right;
            continue;
          }
          back.push(value);
          total=back.length===1?value:add(total,value);
          bytes+=end.size;
          end=end.right;
          continue;
        }
        const cost=!front.length?total:!back.length?front.at(-1):add(front.at(-1),total);
        if(!best||compare(cost,best)<0){
          best=cost;
          first=start;
          after=end;
          if(!compare(cost,empty))break;
        }
        if(front.length)front.pop();
        else{
          // Discard the oldest element. The remaining suffixes become
          // the front of the queue, with their original order preserved.
          while(back.length>1){
            const value=back.pop();
            front.push(front.length?add(value,front.at(-1)):value);
          }
          back.length=0;
          total=empty;
        }
        bytes-=start.size;
        start=start.right;
      }
      if(best&&!compare(best,empty))break;
    }
    if(!best)throw Error('Insufficient contiguous residency for active dependencies');
    const victims=[];
    for(let b=first;b!==after;b=b.right)if(!holes.has(b))victims.push(b.offer);
    return victims;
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
    demandChanged(block) {
      cold.refreshBlock(block);
      order.refreshBlock(block);
    },
    // A new representation competes for the very same intervals. Never
    // speculate across a pin, a writeback or a disclosed future consumer.
    purchase(size,limit,exhausted,bid,alignment) {
      const start=performance.now();
      try {
        if(size>limit)return;
        let block=bestHole(size,alignment);
        if (!block && size>room(limit)) {
          const victims=resolve(size,exhausted,true,alignment);
          if(!victims)return;
          // Quote the aligned end before retiring any resident. The
          // selected run coalesces with its left hole on retirement.
          const first=victims[0].block;
          const at=holes.has(first.left)?first.left.ptr:first.ptr;
          if(!bid(victims,at+padding(at,alignment)+size))return;
          retire(victims);
          block=bestHole(size,alignment);
          if(!block)throw Error('Unresolved aligned interval');
        } else if(!bid([],block?block.ptr+padding(block.ptr,alignment)+size:undefined))return;
        if(block)++reuses;
        else {
          block=grow(size,limit);
          if(block.ptr%alignment){
            discard(block);
            return;
          }
        }
        return take(block,size,alignment);
      } finally {
        purchaseMicros+=Math.ceil((performance.now()-start)*1000);
      }
    },
    consumed(block) {
      if (!block.offer.immutable) return;
      consumedBytes+=BigInt(block.size);
      // Reuse survives relocation via the source-generation proof. Only
      // competing installations age that evidence, never resident reads.
      if (!block.seen) installedBytes+=BigInt(block.size);
      const evidence=block.offer.forecast;
      block.hot=evidence?.p!=null && evidence.p!==evidence.base ?
        evidence.p>evidence.base : (block.seen || block.offer.restored===true);
      block.seen=true;
      block.stamp=installedBytes;
      detach(block);
      remember(block);
      const frontier=installedBytes-BigInt(reserved);
      for(const p of warm) {
        if (p.stamp>frontier) break;
        warm.delete(p);
        p.hot=false;
        unprotected(p);
      }
    },
    publish(ptr,offer) {
      const b=leases.get(ptr);
      if(!b || b.offer || b.size!==offer.bytes) throw Error('Invalid placement publication');
      b.offer=offer;
      b.seen=false;
      b.hot=false;
      remember(b);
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
    stats:()=>({purchaseMicros,poolReservedBytes:reserved,poolReservedPeakBytes:peak,poolAllocations:allocations,
      poolReuses:reuses,poolPressure:pressure,poolPlanMicros:planMicros})
  };
}
