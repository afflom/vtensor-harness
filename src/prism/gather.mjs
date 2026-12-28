import {executionViews} from './executable.mjs';
import { receive, payloadReady, viewAddress } from './transport.mjs';
export { receive, payloadReady };
export { cellStore } from './cells.mjs';
import { payloadKappa } from './payload.mjs';
import { equalKappa } from './simd.mjs';
import { address, modelKappa } from './admission.mjs';

// Resolve a verified catalog selection where it is consumed. A capability
// covers exactly one tensor. Read disjoint leaves into their own final buffers.
// Only independently verified leaf bytes may reach GGML.
async function materialize(batch, generation, payloads, selected, missing, name, base, stride) {
  const {source,proofs}=generation;
  const {start, length, retention, frames} = batch;
  if (start !== base || !(source instanceof Blob) || source.size !== length ||
      length % stride || !Number.isSafeInteger(retention) || retention < 1 ||
      !Array.isArray(frames) || frames.length !== missing.length ||
      missing.length > retention) throw Error('Invalid expert extent');
  const started = performance.now();
  const known = new Map();

  const spans = new Map();
  for (const [i, offset] of missing.entries()) {
    const {payload, view} = frames[i];
    const relative = offset - start;
    if (relative > length - stride ||
        !equalKappa(view, viewAddress(payload,name,offset,stride,'expert'))) {
      throw Error('Expert view address mismatch');
    }
    if (payloads.has(payload)) known.set(payload,null);
    if (!known.has(payload) && !spans.has(payload)) {
      const proof=proofs.get(relative);
      if (proof && (proof.payload!==payload || proof.stride!==stride))
        throw Error('Conflicting immutable expert proof');
      // A proof belongs to this exact immutable slice and its source
      // generation. A new source never inherits it via a matching digest.
      const blob=proof?.blob ?? Blob.prototype.slice.call(source,relative,relative+stride);
      spans.set(payload,{relative,blob,proof});
    }
  }
  const keys = [...spans.keys()];
  // One read per distinct missing address within the admitted routing width.
  // The browser can overlap I/O with hashing. A leaf already owns its buffer,
  // so retiring one address never pins a larger pack or needs another copy.
  let hashMicros = 0;
  const verified=[];
  const reads = await Promise.allSettled(keys.map(async key => {
    const {relative,blob,proof}=spans.get(key);
    try {
      const bytes = new Uint8Array(await Blob.prototype.arrayBuffer.call(blob));
      if (bytes.length !== stride) throw Error('Incomplete expert read');
      if (!proof) {
        const begin = performance.now();
        if (!equalKappa(payloadKappa(bytes), key)) throw Error('Qwen expert identity mismatch');
        hashMicros += Math.round((performance.now()-begin)*1000);
        verified.push(key);
        proofs.set(relative,{payload:key,stride,blob});
      }
      known.set(key, bytes);
    } catch (error) {
      proofs.delete(relative);
      throw error;
    }
  }));
  for (const read of reads) if (read.status === "rejected") throw read.reason;
  for (const [i, offset] of missing.entries()) {
    const {payload,view} = frames[i];
    selected.set(offset,{bytes:known.get(payload),payload,view,retention});
  }
  return {keys, verified, hashMicros, micros:Math.round((performance.now()-started)*1000)};
}

// A routing width bounds the gather operation. The provider independently
// chooses how much verified data survives across operations and tensors.
export function tensorGather(read, confirm, pool) {
  // One route is consumed in graph order. Register the admitted physical
  // views, never an inferred list of experts for a future activation.
  const families=new Map(),projections=new Map();
  function bind(tensor,projection,prior,base,stride,units) {
    if(!projection) return;
    const {family,index,consumers}=projection;
    if(!family || !Number.isSafeInteger(index) || !Number.isSafeInteger(consumers) ||
       index<0 || index>=consumers || !Number.isSafeInteger(units) || units<=0)
      throw Error('Invalid routed projection');
    if(!families.has(family)) families.set(family,{units,consumers,views:new Map()});
    const group=families.get(family);
    if(group.units!==units || group.consumers!==consumers ||
       (group.views.has(index) && group.views.get(index).prior!==prior))
      throw Error('Inconsistent routed projections');
    if(!group.views.has(index)) {
      const view={group,index,prior,base,stride,operand:projection.operand};
      projections.set(tensor,view);
      group.views.set(index,view);
    }
  }
  const tensors = new Map(), sources = new Map(), payloads=new Map();
  let residentBytes = 0;
  const executable=executionViews(pool,delta=>{residentBytes+=delta;});
  pool.describe(executable.stats);
  return async (name, base, offsets, stride, role, heap, dest, route, ranks) => {
    if (!['expert','row'].includes(role) || !Number.isSafeInteger(base) || base < 0 ||
        !Number.isSafeInteger(stride) || stride < 1 || !Array.isArray(offsets) || !offsets.length ||
        !Number.isSafeInteger(dest) || dest < 0 || offsets.some(off =>
          !Number.isSafeInteger(off) || off < base || (off - base) % stride)) throw Error('Invalid gather');
    if (route != null && (role !== 'expert' || !Array.isArray(route) ||
        !route.every(n => Number.isSafeInteger(n) && n >= 0) ||
        offsets.some((off,i) => !route[(off-base)/stride] || (i && off <= offsets[i-1]))))
      throw Error('Invalid routing multiplicity');
    const tensor = address({ modelKappa, name, base, stride, role });
    const prior = tensors.get(tensor) ?? new Map();
    tensors.set(tensor,prior);
    const addressBytes=Uint32Array.BYTES_PER_ELEMENT;
    if (dest%addressBytes || dest+offsets.length*addressBytes>heap().byteLength)
      throw Error('Gather outside workspace');
    pool.unlock();
    pool.schedule();
    // GGML visits routed experts in ascending ordinal order. Multiplicity
    // describes the contraction, not the number of weight restorations.
    let distance=0;
    if (route) {
      // An earlier chunk of this same contraction has completed. Release
      // its inputs before competing with other, still undisclosed routes.
      // A single-chunk decode has no earlier chunk to retire.
      for (const [offset,entry] of prior) {
        if (offset<offsets[0] && route[(offset-base)/stride]) pool.exhaust(entry.physical.offer);
      }
      for(let i=(offsets.at(-1)-base)/stride+1;i<route.length;i++) {
        if (!route[i]) continue;
        ++distance;
        const p=prior.get(base+i*stride)?.physical;
        if (p) pool.demand(p.offer,distance);
      }
    }
    const selected = new Map();
    const missing = [];
    for (const offset of offsets) {
      if (selected.has(offset)) continue;
      const entry = prior?.get(offset);
      selected.set(offset, entry);
      if (!entry) missing.push(offset);
      else pool.touch(entry.physical.offer);
    }
    const started=performance.now();
    const response = missing.length ? await read(name, missing, stride, role) : [];
    await payloadReady;
    let frames, materialized;
    const metadataMicros=Math.ceil((performance.now()-started)*1000);
    let placements=[];
    if(role==='expert' && response.projection)
      bind(tensor,response.projection,prior,base,stride,response.length/stride);
    const view=projections.get(tensor);
    if(view && route) {
      if(route.length!==view.group.units) throw Error('Invalid shared route extent');
      // Gate and up consume the common encoded activation. Down uses the
      // ordered intermediate. All three address the same expert ordinals.
      for(let stage=view.index+1;stage<view.group.consumers;stage++) {
        const sibling=view.group.views.get(stage);
        for(let i=0;i<route.length;i++) if(route[i]) {
          ++distance;
          const p=sibling?.prior.get(sibling.base+i*sibling.stride)?.physical;
          if(p) pool.demand(p.offer,distance);
        }
      }
    }
    const reserve=frames=>{
      const pending=new Set(frames.map(f=>f.payload));
      for(const key of pending) {
        const p=payloads.get(key);
        if (p) {pool.touch(p.offer);pending.delete(key);}
      }
      if (pending.size) placements=pool.prepare(pending.size,stride);
    };
    try {
      if (Array.isArray(response)) {
        frames = response;
        if (frames.length !== missing.length || (missing.length && sources.has(tensor))) {
          throw Error('Incomplete gather');
        }
        for (const [i, frame] of frames.entries()) {
          const bytes = receive(frame, name, missing[i], stride, role);
          selected.set(missing[i], { bytes, payload:frame.payload, view: frame.view, retention: frame.retention });
        }
        reserve(frames);
      } else {
        if (role !== 'expert' || !response || sources.has(tensor) === (response.source !== undefined))
          throw Error('Unexpected expert capability');
        const generation=sources.get(tensor) ?? {source:response.source,proofs:new Map()};
        if (route != null && route.length * stride !== response.length)
          throw Error('Routing extent mismatch');
        reserve(response.frames);
        materialized = await materialize(response,generation,payloads,selected,missing,name,base,stride);
        sources.set(tensor,generation);
        frames = response.frames;
      }
      const width = selected.get(offsets[0]).retention;
      if (!Number.isSafeInteger(width) || width < 1 ||
          [...selected.values()].some(v => v.retention !== width) ||
          (role === 'expert' && selected.size > width)) throw Error('Invalid view residency');
      const loads=materialized?.keys.length ?? missing.length;
      // One elapsed interval for overlapping reads. Hashing occupies the
      // owner lane and is not an obligation on a witnessed restoration.
      const readMicros=materialized ? Math.max(0,materialized.micros-materialized.hashMicros) : 0;
      const restore=loads ? Math.ceil((metadataMicros+readMicros)/loads) : null;
      let installedBytes=0;
      for (const offset of missing) {
        const entry=selected.get(offset);
        const {payload}=entry;
        let p=payloads.get(payload);
        if (!p) {
          const aliases=[];
          if (!placements.length) throw Error('Unadmitted executable view');
          const {ptr,offer}=pool.install(entry.bytes,restore,()=>{
            for (const [map,key] of aliases) map.delete(key);
            payloads.delete(payload);
            residentBytes-=stride;
          },placements.pop());
          // An immutable proof survives retirement. It witnesses a prior
          // use of this address even when its executable interval is new.
          offer.restored=!!materialized && !materialized.verified.includes(payload);
          p={ptr,offer,aliases,stride,remove(){
            for (const [map,key] of aliases) map.delete(key);
            payloads.delete(payload);
            residentBytes-=p.offer.bytes;
          }};
          executable.install(stride);
          payloads.set(payload,p);
          residentBytes+=stride;
          installedBytes+=stride;
        }
        if (p.stride!==stride || (p.sealed && !ranks)) throw Error('Inconsistent weight extent');
        p.aliases.push([prior,offset]);
        delete entry.bytes;
        entry.physical=p;
        prior.set(offset,entry);
      }
      // Heap growth invalidates typed views, never the physical addresses.
      const target=heap();
      const refs=new Uint32Array(target.buffer,target.byteOffset+dest,offsets.length);
      for (const [i,offset] of offsets.entries()) refs[i]=selected.get(offset).physical.ptr;
      executable.bind(view,route,ranks,selected,offsets,heap,base,stride,dest);
      if (placements.length) throw Error('Unused executable placement');
      const operands=offsets.map(offset=>selected.get(offset).payload);
      confirm({role,stride,operands,capacity:pool.stats().poolCapacityBytes,count:offsets.length,
        views:frames.map(f=>f.view),residentBytes,materialized,installedBytes,ranked:!!ranks,descriptorBytes:(ranks?2:1)*offsets.length*addressBytes});
    } finally {
      for (const ptr of placements) pool.vacate(ptr);
    }
  };
}
