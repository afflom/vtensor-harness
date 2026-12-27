// The tensor and its ordered cell range identify a view. The payload
// identifies immutable bytes. File offsets and Wasm pointers are placements.
import { address, debit, modelKappa } from './admission.mjs';
import { equalKappa } from './simd.mjs';
import { payloadKappa, payloadReady } from './payload.mjs';

const positive = n => Number.isSafeInteger(n) && n > 0;

// A single worker owns this file. Reap only abandoned scratch files in the
// application directory. Other workers hold their locks until the file closes.
async function openScratch() {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle('prism-qwen-coder-kv', {create:true});
  const name = crypto.randomUUID();
  const lock = key => 'prism-qwen-coder-kv/' + key;
  for await (const [key, entry] of dir.entries()) {
    if (entry.kind === 'file' && /^[a-f0-9-]+$/.test(key)) {
      await navigator.locks.request(lock(key), {ifAvailable:true}, async held => {
        if (held) {
          try { await dir.removeEntry(key); }
          catch (e) { if (e.name !== 'NotFoundError') throw e; }
        }
      });
    }
  }
  return new Promise((resolve,reject) => {
    navigator.locks.request(lock(name), async () => {
      const entry = await dir.getFileHandle(name, {create:true});
      const file = await entry.createSyncAccessHandle();
      try {
        await new Promise(finish => resolve({
          read:(data,at)=>file.read(data,{at}),
          write:(data,at)=>file.write(data,{at}),
          reset:()=>file.truncate(0),
          close:()=>finish()
        }));
      } finally {
        file.close();
        await dir.removeEntry(name);
      }
    }).catch(reject);
  });
}

import { residency } from './residency.mjs';

export function cellStore(report, open = openScratch, estimate = () => navigator.storage.estimate()) {
  const pool=residency(), owners=new Map(), canonical=new Map(), free=new Map();
  let deallocate, heap, disk, end=0, limit=0, live=0, stored=0, reserved=0, failure;
  let forecast;
  let last, readTime=0, readBytes=0, writeTime=0, written=0;
  const plan={graphCapacityBytes:0,graphBytes:0,graphScratchBytes:0,graphBatch:0};
  const costs={kvClaimBytes:0,kvReleaseBytes:0,kvRestoreMicros:0,kvReadBytes:0,
    kvWriteBytes:0,kvReusedBytes:0,kvTransitions:0,kvHits:0};
  const micros=start=>Math.ceil((performance.now()-start)*1000);
  function identity(view,payload) {
    const {tensor,bytes,stride}=view.owner;
    const cells=bytes/stride;
    return address({tensor,firstCell:view.page*cells,cells,payload});
  }
  function bytes(p) {
    const data=heap();
    if (!positive(p.ptr) || p.ptr+p.size>data.length) throw Error('Invalid provider extent');
    return data.subarray(p.ptr,p.ptr+p.size);
  }
  function releaseMemory(p) {
    deallocate(p.ptr);
    p.ptr=p.offer=undefined;
    live-=p.size;
    costs.kvReleaseBytes+=p.size;
  }
  function unlink(p) {
    if (p.payload) canonical.delete(p.payload);
    if (p.at!==undefined) {
      if (!free.has(p.size)) free.set(p.size,[]);
      free.get(p.size).push(p.at);
      stored-=p.size;
      p.at=undefined;
    }
    p.payload=undefined;
  }
  function discard(p) {
    unlink(p);
    if (p.offer) {
      pool.release(p.offer);
      releaseMemory(p);
    }
  }
  function attach(v,p) {
    p.refs.add(v);
    v.p=p;
    v.id=p.payload && identity(v,p.payload);
  }
  function seal(p) {
    if (p.payload) return p;
    const payload=payloadKappa(bytes(p)), same=canonical.get(payload);
    if (same && same!==p) {
      if (same.size!==p.size) throw Error('KV extent mismatch');
      for (const v of p.refs) attach(v,same);
      p.refs.clear();
      costs.kvReusedBytes+=p.size;
      return same;
    }
    p.payload=payload;
    canonical.set(payload,p);
    for (const v of p.refs) v.id=identity(v,payload);
    return p;
  }
  function retire(p) {
    try {
      if (seal(p)===p && p.at===undefined) {
        const at=free.get(p.size)?.pop() ?? end;
        debit('storageBytes',limit,at+p.size);
        const start=performance.now();
        if (disk.write(bytes(p),at)!==p.size) throw Error('Short KV write');
        writeTime+=micros(start);
        written+=p.size;
        end=Math.max(end,at+p.size);
        stored+=p.size;
        costs.kvWriteBytes+=p.size;
        p.at=at;
      }
      releaseMemory(p);
    } catch(e) {failure=e;throw e;}
  }
  function price(p) {
    const restore=readBytes?Math.ceil(p.size*readTime/readBytes):null;
    const write=p.at!==undefined?0:written?Math.ceil(p.size*writeTime/written):null;
    let next=Infinity;
    if (forecast) for (const v of p.refs) {
      if (v.owner===forecast.k || v.owner===forecast.v)
        next=Math.min(next,forecast.distance(v.page));
    }
    return {restore,write,next};
  }
  function materialize(p,source) {
    p.ptr=pool.acquire(p.size);
    try {
      const dst=bytes(p);
      if (source) dst.set(bytes(source));
      else if (p.at!==undefined) {
        const start=performance.now();
        if (disk.read(dst,p.at)!==p.size || !equalKappa(payloadKappa(dst),p.payload))
          throw Error('Unverified KV restoration');
        readTime+=micros(start);
        readBytes+=p.size;
        costs.kvReadBytes+=p.size;
      } else dst.fill(0);
      p.offer=pool.claim(p.size,()=>price(p),()=>retire(p));
      live+=p.size;
      costs.kvClaimBytes+=p.size;
    } catch(e) {deallocate(p.ptr);p.ptr=undefined;throw e;}
  }
  function borrow(id,page,dirty,pair) {
    const t=owners.get(id);
    if (!t || !Number.isSafeInteger(page) || page<0 || page>=t.pages) throw Error('Unbound KV dependency');
    let v=t.views.get(page);
    const preparing=forecast && !dirty && (t===forecast.k || t===forecast.v)
      && page===forecast.page && forecast.preparing;
    if (!preparing && !pair) {
      if (forecast) pool.schedule();
      pool.unlock();
    }
    if (preparing && pair) forecast.preparing=false;
    if (v && last===v && v.p.offer?.pinned && Boolean(v.p.payload)!==Boolean(dirty))
      return v.p.ptr;
    if (!v) {
      v={owner:t,page};
      attach(v,{size:t.bytes,refs:new Set()});
      t.views.set(page,v);
    }
    let p=v.p;
    if (p.payload && !equalKappa(v.id,identity(v,p.payload))) throw Error('Invalid KV identity');
    if (!dirty && p.ptr && !p.payload) {
      const shared=seal(p);
      if (shared!==p) {pool.unpin(p.offer);discard(p);p=shared;}
    }
    if (p.ptr) {
      pool.touch(p.offer);
      if (last!==v) {
        costs.kvReusedBytes+=p.size;
        ++costs.kvHits;
      }
    } else materialize(p);
    if (dirty && p.refs.size>1) {
      // Alias lifetimes diverge. Only the writer needs a new representation.
      const writer={size:p.size,refs:new Set()};
      materialize(writer,p);
      p.refs.delete(v);
      attach(v,writer);
      p=writer;
    } else if (dirty && p.payload) {
      unlink(p);
      v.id=undefined;
    }
    if (last!==v) ++costs.kvTransitions;
    last=v;
    return p.ptr;
  }
  return {
    pool,
    bind(alloc,free,view) {deallocate=free;heap=view;pool.bind(alloc,free,view);},
    reclaimable:()=>pool.stats().poolLiveBytes,
    // Compile disclosed attention runs once per query. Dense ranges need no
    // index. For sparse rows keep only run boundaries, in consumer order.
    forecast(key,value,rows,columns,width,cursor) {
      const k=owners.get(key),v=owners.get(value);
      if (!k || !v || !positive(width) || !positive(columns) ||
          !Number.isSafeInteger(cursor) || cursor<0 || cursor>=columns ||
          (rows && rows.length!==columns)) throw Error('Invalid attention dependencies');
      pool.unlock();
      if (!cursor) {
        pool.schedule(()=>{forecast=undefined;});
        const runs=new Map();
        if (rows) {
          let previous;
          for (let i=0;i<columns;i++) {
            if (rows[i]<0) continue;
            const page=Math.floor(rows[i]/width);
            if (page===previous) continue;
            if (!runs.has(page)) runs.set(page,{starts:[],index:0});
            runs.get(page).starts.push(i);
            previous=page;
          }
        }
        forecast={k,v,runs,distance(page) {
          if (!rows) return page*width>this.cursor && page*width<columns ?
            page*width-this.cursor : Infinity;
          const run=runs.get(page);
          return run && run.index<run.starts.length ? run.starts[run.index]-this.cursor : Infinity;
        }};
      }
      if (forecast?.k!==k || forecast.v!==v) throw Error('Stale attention plan');
      while (rows && cursor<columns && rows[cursor]<0) ++cursor;
      const page=Math.floor((rows?rows[cursor]:cursor)/width);
      if (rows) {
        const run=forecast.runs.get(page);
        if (!run || run.starts[run.index++]!==cursor) throw Error('Unexpected attention run');
      }
      Object.assign(forecast,{cursor,page,preparing:true});
      // Both dependencies are live before fetching either member of a pair.
      for (const owner of [k,v]) {
        const p=owner.views.get(page)?.p;
        if (p?.offer) pool.touch(p.offer);
      }
    },
    plan(capacity,graph,scratch,batch) {
      if (![capacity,graph,batch].every(positive) || !Number.isSafeInteger(scratch) || scratch<0)
        throw Error('Invalid graph plan');
      pool.unlock();
      pool.schedule();
      pool.resize(debit('storageBytes',capacity,graph+scratch));
      Object.assign(plan,{graphCapacityBytes:capacity,graphBytes:graph,graphScratchBytes:scratch,graphBatch:batch});
    },
    register(id,name,bytes,stride) {
      if (!name || owners.has(id) || !positive(bytes) || !positive(stride) || bytes%stride)
        throw Error('Invalid KV tensor');
      const tensor=address({modelKappa,name,stride});
      owners.set(id,{tensor,bytes,stride,views:new Map(),pages:0});
    },
    async reserve(cells) {
      if (failure) throw failure;
      if (!positive(cells) || !owners.size) throw Error('Invalid KV reservation');
      let need=0;
      const bounds=new Map();
      for (const t of owners.values()) {
        const pages=Math.ceil(cells*t.stride/t.bytes);
        if (pages<t.pages) throw Error('Shrinking a live KV sequence');
        bounds.set(t,pages);
        need+=pages*t.bytes;
      }
      const {quota,usage}=await estimate();
      if (!positive(need) || !positive(quota) || !Number.isSafeInteger(usage) || usage<0 || usage>quota)
        throw Error('Missing KV capacity');
      // Logical cells consume no file credit. Charge only displaced payloads.
      await payloadReady;
      disk ??= await open();
      limit=quota-usage+end;
      for (const [t,pages] of bounds) t.pages=pages;
      reserved=need;
    },
    borrow(id,page,dirty,pair=false) {
      if (failure) throw failure;
      const start=performance.now();
      try {return borrow(id,page,dirty,pair);}
      catch(e){failure=e;throw e;}
      finally {costs.kvRestoreMicros+=micros(start);}
    },
    release(id,dispose) {
      pool.unlock();
      pool.schedule();
      last=undefined;
      const t=owners.get(id);
      if (!t) throw Error('Unknown KV tensor');
      for (const v of t.views.values()) {
        v.p.refs.delete(v);
        if (!v.p.refs.size) discard(v.p);
      }
      t.views.clear();
      if (dispose) {
        owners.delete(id);
        reserved-=t.bytes*t.pages;
      }
      if (!stored && disk && end) {
        disk.reset();
        free.clear();
        end=0;
      }
      if (!owners.size && disk) {
        disk.close();
        disk=undefined;
        reserved=limit=0;
      }
    },
    stats:()=>({...costs,...plan,...pool.stats(),kvFileBytes:end,kvResidentBytes:live,
      kvStoredBytes:stored,kvReservedBytes:reserved}),
    settle() {
      if (failure) throw failure;
      pool.unlock();
      pool.schedule();
      last=undefined;
      if (plan.graphBatch) report(this.stats());
    }
  };
}
