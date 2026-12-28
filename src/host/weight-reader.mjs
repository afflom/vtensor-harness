export { measure } from '../prism/weights.mjs';
import graph from '../../prism/harness-model.json' with { type: 'json' };
import { product } from '../prism/qwen.mjs';
export { browserHost } from '../prism/provider.mjs';
import { sequenceGrants } from '../prism/grant.mjs';
import { payloadReady, payloadKappa } from '../prism/payload.mjs';
import { equalKappa } from '../prism/simd.mjs';
import { checkPage, fixedExtent } from '../prism/paging.mjs';
export { planPages, pageOptions, paging } from '../prism/paging.mjs';
import { browserLimits, externalMemory } from '../prism/browser.mjs';
export { browserLimits, needsSharedMemory, admitBrowser } from '../prism/browser.mjs';
import { KappaStore } from './kappa-store.mjs';
import { addressedFrame, frame, viewAddress } from '../prism/transport.mjs';
import { debit } from '../prism/admission.mjs';
import { RingArena } from './ring-arena.mjs';
import { VTensorAdapter } from './vtensor-adapter.mjs';
import { CreditAimdController } from '../protocol/credit-aimd.mjs';
import { PROBE_STATUS, DEFAULT_AIMD, RING_SLOTS, SLOT_BYTES, RING_REGION_OFFSET } from '../protocol/constants.mjs';

export async function createWeightReader(wasm, geometry = {}, budgets = {}, pages = null, weights, activation) {
  if (weights === product.root && (!activation || geometry !== activation.ring || pages?.root !== weights))
    throw Error('Unbound browser activation');
  const reserve = weights && sequenceGrants(weights, budgets.outputTokens,
    graph.facets.desiredState.execution.browserGraph,activation);
  const { ringSlots = RING_SLOTS, slotBytes = SLOT_BYTES, ringOffset = RING_REGION_OFFSET } = geometry;
  if (ringSlots > browserLimits.occupancyBits) throw new RangeError('vRAM occupancy supports at most ' + browserLimits.occupancyBits + ' slots');
  const capacity = ringSlots * slotBytes;
  debit('storageBytes', budgets.storageBytes ?? capacity, capacity);
  await payloadReady;
  const store = new KappaStore();
  const pending = new Map();
  const arena = new RingArena({
    useWasm: true, packTiles: true, ringSlots, slotBytes, ringOffset, arenaBytes: ringOffset + capacity,
    async tileLoader(key, view) {
      const bytes = pending.get(key) ?? await store.resolve(key);
      view.set(bytes);
      return bytes.length;
    }
  });
  const adapter = new VTensorAdapter({ arena });
  await adapter.loadWasm(wasm);
  const kernels = adapter.wasmInstance.exports;
  const credits = new CreditAimdController({
    initialCredits: Math.min(ringSlots, DEFAULT_AIMD.initialCredits),
    maxCredits: Math.min(ringSlots, DEFAULT_AIMD.maxCredits)
  });
  let delivered = 0;
  let reusedAddressBytes = 0;
  const paged = { expert: 0, row: 0, bytes: 0 };
  let occupied = 0n; // Updated only while a checked placement is pinned.
  let pendingViews;
  const opened = new WeakSet();
  const localKeys = new Set();
  const experienced=new Set(),current=new Set();
  const demand={};
  for (const epoch of ['first','within','cross'])
    for(const action of ['Visit','Read','Verify','Install','Resident']) {
      demand[epoch+action+'Bytes']=0;
      demand[epoch+action+'Count']=0;
    }
  let residentBytes = 0;
  const cells = {poolPlanMicros:0,poolAllocations:0,poolReuses:0,poolPressure:0,poolDecisions:0,poolRetiredBytes:0,kvHits:0,kvClaimBytes:0,kvReleaseBytes:0,kvRestoreMicros:0,kvReadBytes:0,kvWriteBytes:0,kvReusedBytes:0,kvTransitions:0};
  const placement=externalMemory(arena.buffer.byteLength,capacity,pages,budgets.residentBytes);
  let transportPeakBytes=0;
  const memory = {graphExtraBytes:0,arenaBytes:0,verificationBytes:0,transportReservedBytes:0,graphFixedBytes:0,graphOutputBytes:0,
    runtimeBytes:0,runtimePeakBytes:0,wasmCommittedBytes:0,wasmTailBytes:0,poolReservedBytes:0,poolReservedPeakBytes:0,graphSamplerBytes:0,poolLiveBytes:0,poolPeakBytes:0,poolCapacityBytes:0,graphCapacityBytes:0,graphBytes:0,graphScratchBytes:0,graphBatch:0,kvFileBytes:0,kvResidentBytes:0,kvStoredBytes:0,kvReservedBytes:0};
  const ranks={rankRestoredMicros:0,rankRestoredBytes:0,rankPriced:0,rankDeclined:0,rankDisplacedBytes:0,rankOffers:0,rankPublishes:0,rankHits:0,rankIncomplete:0,rankReads:0,rankClaimBytes:0,rankReleaseBytes:0,rankSourceBytesAvoided:0,rankPlanningMicros:0,observations:0,scored:0,adaptiveError:0,pooledError:0};
  const movement = { gathers: 0, gatheredBytes: 0, installedBytes:0, descriptorBytes:0, workerHits: 0, acceptedBytes: 0,
    waitMicros: 0, identifyMicros: 0, queueMicros: 0, addressHits: 0, forwardedBytes: 0 };
  const local = { localBytes:0, localRuns:0, leafReads:0, hashMicros:0, localMicros:0, localUniqueBytes:0,
    localAddressHits:0, expertHandles:0 };
  const counters = () => {
    const source = store.stats();
    return {
      packedTiles: arena.metrics.packedTiles,
      hits: arena.metrics.l1Hits,
      reads: arena.metrics.l2Hits,
      stalls: credits.stats.backpressureEvents,
      reusedAddressBytes,
      ...source,...ranks, ...movement, ...local, ...cells, ...demand,
      sourceBytes:source.sourceBytes + local.localBytes,
      ringRuns:source.sourceRuns,
      sourceRuns:source.sourceRuns + local.localRuns,
      uniqueBytes:source.uniqueBytes + local.localUniqueBytes,
      uniqueTiles:source.uniqueTiles + localKeys.size,
    };
  };

  async function stage(part, entry) {
    const { key } = entry;
    if (entry.known) movement.addressHits++;
    if (entry.bytes) pending.set(key, entry.bytes);
    let pinned;
    try {
      const id = arena.ring_prefetch(key, part.length);
      // Backpressure is a lack of room for another independent placement.
      // File latency alone says nothing about whether a slot is available.
      const saturated = arena.slots.every(s => s.refCount || s.reservations);
      pinned = await arena.ring_wait(id, key);
      occupied = kernels.uor_ring_occupancy_set(occupied, id, true);
      const relative = pinned.offset - arena.slots[id].offset + part.skip;
      // An exact Blob read owns its transferable ArrayBuffer. Once the ring
      // holds its verified copy, hand the original to the worker. Never
      // transfer a coalesced buffer, a shared view or the ring itself.
      if (!part.target && entry.bytes && !entry.bytes.byteOffset &&
          entry.bytes.buffer instanceof ArrayBuffer && entry.bytes.buffer.byteLength === part.length) {
        part.target = entry.bytes;
        movement.forwardedBytes += part.length;
      } else {
        part.target ??= new Uint8Array(part.length);
        part.target.set(arena.slotView(id, relative, part.take), part.dest);
      }
      if (part.length === part.target.length && part.take === part.length) part.payload = key;
      return saturated;
    } finally {
      pending.delete(key);
      if (pinned) {
        arena.ring_release(pinned.slotId);
        if (!arena.slots[pinned.slotId].refCount) {
          occupied = kernels.uor_ring_occupancy_set(occupied, pinned.slotId, false);
        }
      }
    }
  }

  // A completed placement immediately returns its credit. A slow extent
  // cannot hold up independent reads. Drain all issued work before failure.
  async function execute(blob, runs, targets) {
    let sources=0;
    transportPeakBytes=Math.max(transportPeakBytes,targets);
    let cursor = 0, failure;
    async function dispatch(run) {
      const started = performance.now();
      const bytes=run.resident?0:run.length;
      sources+=bytes;
      transportPeakBytes=Math.max(transportPeakBytes,targets+sources);
      credits.onDispatch();
      try {
        const entries = run.resident
          ? [{key:run.resident, known:true}]
          : await store.identifyRun(blob, run);
        movement.identifyMicros += Math.round((performance.now() - started) * 1000);
        let blocked = false;
        for (const [i, part] of run.parts.entries()) {
          const saturated = await stage(part, entries[i]);
          blocked ||= saturated && cursor < runs.length;
        }
        movement.waitMicros += Math.round((performance.now() - started) * 1000);
        if (blocked) credits.onBackpressure();
        else credits.onConfirm();
      } catch (error) {
        credits.onReject();
        failure ??= {error};
      } finally { sources-=bytes; }
    }
    await new Promise(resolve => {
      function refill() {
        if (!failure && cursor < runs.length && credits.canDispatch()) {
          const free = credits.availableCredits();
          const count = kernels.uor_advise_read_window(runs.length - cursor, free, false);
          if (count < 1 || count > Math.min(free, runs.length - cursor)) {
            failure = {error:Error('Invalid vRAM read window')};
          } else {
            for (let i = 0; i < count; i++) dispatch(runs[cursor++]).then(refill);
          }
        }
        if (!credits.inFlight) resolve();
      }
      refill();
    });
    if (failure) throw failure.error;
    if (!kernels.uor_ring_is_empty(occupied)) throw Error('Unreleased weight slot');
  }

  async function transfer(blob, offset, size, role) {
    const span = role && await checkPage(role, offset, size, blob, pages);
    if (![offset, size].every(Number.isSafeInteger) || offset < 0 || size < 0 || offset > blob.size)
      throw new RangeError('Invalid weight range');
    // The upstream stdio cache speculatively requests a whole block. Give
    // it a short read at the boundary, never an unverified expert byte.
    const {lower,upper} = role ? {lower:offset,upper:offset+size} : await fixedExtent(blob, offset, pages);
    const end = offset + Math.min(size, upper - offset);
    debit('transportBytes', budgets.transportBytes ?? size, end - offset);
    const target = new Uint8Array(end - offset);
    const runs = [];
    for (let start = Math.max(lower, offset - offset % slotBytes); target.length && start < end; start += slotBytes) {
      const length = Math.min(slotBytes, upper - start);
      const begin = Math.max(start, offset);
      const part = { start, length, target, dest: begin - offset, skip: begin - start,
        take: Math.min(end, start + length) - begin };
      runs.push({ start, length, parts:[part] });
    }
    await execute(blob, runs, target.byteLength);
    if (span?.leaf) {
      const key = runs[0].parts[0].payload ?? payloadKappa(target);
      if (!equalKappa(key, span.leaf((offset - span.start) / size))) throw Error('Qwen expert identity mismatch');
    }
    delivered += target.length;
    if (role) { paged[role]++; paged.bytes += target.length; }
    return { buffer: target.buffer, payload: runs[0]?.parts[0].payload };
  }

  // The worker hands us only the unique, nonresident views of one tensor.
  async function gather(blob, offsets, stride, name, role) {
    if (pendingViews || !offsets.length || new Set(offsets).size !== offsets.length) throw Error('Invalid view batch');
    if (role === 'expert' && offsets.length > pages.routingWidth) throw Error('Invalid routing width');
    const bytes = offsets.length * stride;
    const tensor = await checkPage(role, offsets[0], stride, blob, pages);
    if (role === 'expert' && pages.catalog) {
      if (offsets.length > tensor.retention) throw Error('Invalid expert request');
      // The admitted catalog already supplies the payload addresses. Share
      // one immutable file-backed tensor handle, never a second weight pack.
      if (!tensor.leaf || tensor.deferred) throw Error('Missing expert proof');
      debit('storageBytes', pages.workspaceBytes, bytes);
      const frames = offsets.map(offset => {
        if (!Number.isSafeInteger(offset) || offset < tensor.start ||
            offset > tensor.end - stride || (offset - tensor.start) % stride) throw Error('Gather crosses tensor');
        const payload = tensor.leaf((offset - tensor.start) / stride);
        return {payload,view:viewAddress(payload,name,offset,stride,role)};
      });
      const first = !opened.has(tensor);
      const source = first ? blob.slice(tensor.start, tensor.end) : undefined;
      opened.add(tensor);
      pendingViews = {role, stride, views:frames.map(f=>f.view), keys:new Set(frames.map(f=>f.payload)), first};
      return {source, projection:tensor.projection, start:tensor.start, length:tensor.bytes, retention:tensor.retention, frames};
    }
    debit('transportBytes', budgets.transportBytes ?? bytes, bytes);
    const runs = [], parts = new Map();
    for (const off of offsets.slice().sort((a,b) => a-b)) {
      if (!Number.isSafeInteger(off) || off < tensor.start || off > tensor.end - stride ||
          (off - tensor.start) % stride) throw Error('Gather crosses tensor');
      const target = stride > slotBytes ? new Uint8Array(stride) : null;
      const ordinal = (off - tensor.start) / stride;
      const leaf = tensor.leaf?.(ordinal);
      for (let dest = 0; dest < stride; dest += slotBytes) {
        const start = off + dest, length = Math.min(slotBytes, stride - dest);
        const part = { start, length, target, dest, leaf, skip: 0, take: length };
        if (!dest) parts.set(off, part);
        // Look up a whole expert by the checkpoint's κ even on the first
        // visit to this coordinate. Partial extents have independent keys.
        const key = length === stride && leaf ? leaf : store.lookup(blob, start, length);
        const resident = key && arena.kappa_probe(key) === PROBE_STATUS.L1_RING ? key : null;
        const prev = runs.at(-1);
        const fits = prev && !prev.resident && !resident && prev.start + prev.length === start &&
          prev.length + length <= slotBytes;
        // Ordinals are relative to this tensor. The kernel needs only their
        // distance, so even a backing file larger than wasm32 stays exact.
        const action = kernels.uor_mixed_read_step(!prev, !!fits, 0, prev ? ordinal - prev.last : 0);
        if (action === 2 && fits) {
          prev.parts.push(part);
          prev.length += length;
          prev.last = ordinal;
        } else if (action === 0 || action === 1) {
          runs.push({ start, length, parts:[part], last:ordinal, resident });
        } else throw Error('Invalid vRAM mixed read');
      }
    }
    await execute(blob, runs, bytes);
    const frames = offsets.map(off => {
      const { target, payload, leaf } = parts.get(off);
      const identity = payload ?? payloadKappa(target);
      if (leaf && !equalKappa(identity, leaf)) throw Error('Qwen expert identity mismatch');
      if (payload) reusedAddressBytes += stride;
      return addressedFrame(target.buffer, identity, name, off, stride, role);
    });
    for (const frame of frames) frame.retention = tensor.retention;
    delivered += bytes;
    pendingViews = { role, stride, views: frames.map(f => f.view) };
    return frames;
  }

  function confirm({ role, operands, capacity, stride, count, views, residentBytes: retained, materialized, installedBytes, descriptorBytes, ranked }) {
    if (failed || !['expert','row'].includes(role) || !Number.isSafeInteger(count) || count < 1 ||
        !Number.isSafeInteger(stride) || stride < 1 || !Number.isSafeInteger(count * stride) ||
        !Number.isSafeInteger(retained) || retained < 0 || !Number.isSafeInteger(capacity) || retained > capacity || !Array.isArray(views) || count < views.length ||
        (pendingViews ? pendingViews.stride !== stride || pendingViews.role !== role ||
          pendingViews.views.length !== views.length || views.some((v,i) => v !== pendingViews.views[i]) : views.length)) {
      failed = Error('Invalid worker confirmation');
      throw failed;
    }
    let loaded = views.length;
    if (pendingViews?.keys || materialized !== undefined) {
      const {keys, verified, micros, hashMicros} = materialized ?? {};
      if (!pendingViews?.keys || !Array.isArray(keys) || new Set(keys).size !== keys.length ||
          !Array.isArray(verified) || new Set(verified).size!==verified.length ||
          verified.some(key=>!keys.includes(key)) ||
          keys.some(key=>!localKeys.has(key)&&!verified.includes(key)) ||
          keys.some(key => !pendingViews.keys.has(key)) ||
          [...pendingViews.keys].some(key => !localKeys.has(key) && !keys.includes(key)) ||
          !Number.isSafeInteger(hashMicros) || hashMicros < 0 || !Number.isSafeInteger(micros) || micros < 0) {
        failed = Error('Invalid expert materialization');
        throw failed;
      }
      loaded = keys.length;
      local.expertHandles += Number(pendingViews.first);
      local.localRuns += Number(loaded > 0);
      transportPeakBytes=Math.max(transportPeakBytes,loaded*stride);
      local.localBytes += loaded * stride;
      local.localMicros += micros;
      local.leafReads += loaded;
      local.hashMicros += hashMicros;
      for (const key of keys) {
        if (localKeys.has(key)) local.localAddressHits++;
        else { localKeys.add(key); local.localUniqueBytes += stride; }
      }
    } else {
      movement.acceptedBytes += loaded * stride;
    }
    if (!Number.isSafeInteger(installedBytes) || installedBytes<0 ||
        installedBytes%stride || installedBytes>loaded*stride ||
        descriptorBytes!==(ranked?2:1)*count*Uint32Array.BYTES_PER_ELEMENT) {
      failed=Error('Invalid executable weight accounting');
      throw failed;
    }
    if (!Array.isArray(operands) || operands.length!==count || operands.some(k=>typeof k!=='string')) {
      failed=Error('Invalid operand receipt');
      throw failed;
    }
    // The expert catalog is the authoritative mapping. Classify all visits,
    // including hits that never requested frames, in their logical order.
    if (role==='expert' && pages.catalog) {
      const reads=new Set(materialized?.keys), checks=new Set(materialized?.verified);
      if (reads.size*stride!==installedBytes || [...reads].some(key=>!operands.includes(key))) {
        failed=Error('Inconsistent expert installation');
        throw failed;
      }
      for (const key of operands) {
        const epoch=current.has(key)?'within':experienced.has(key)?'cross':'first';
        const add=action=>{
          demand[epoch+action+'Bytes']+=stride;
          demand[epoch+action+'Count']++;
        };
        add('Visit');
        if (reads.delete(key)) {add('Read');add('Install');}
        else add('Resident');
        if (checks.delete(key)) add('Verify');
        current.add(key);
        experienced.add(key);
      }
    }
    movement.installedBytes+=installedBytes;
    movement.descriptorBytes+=descriptorBytes;
    pendingViews = undefined;
    residentBytes = retained;
    movement.gathers++;
    movement.gatheredBytes += count * stride;
    movement.workerHits += count - loaded;
    paged[role] += count;
    paged.bytes += count * stride;
  }

  // A worker can have one suspended request. Its physical runs share AIMD credits.
  let tail = Promise.resolve();
  let failed;
  const enqueue = (blob, offset, size, role, name) => {
    const queued = performance.now();
    const job = tail.then(() => {
      if (failed) throw new Error('Weight reader closed after failed transfer', { cause: failed });
      movement.queueMicros += Math.round((performance.now() - queued) * 1000);
      if (Array.isArray(offset)) return gather(blob, offset, size, name, role);
      return transfer(blob, offset, size, role);
    });
    tail = job.then(() => {}, error => { failed ??= error; });
    return job;
  };
  const reader = {
    async read(blob, offset, size, role) {
      return (await enqueue(blob, offset, size, role)).buffer;
    },
    async send(blob, offset, size, name, role) {
      if (Array.isArray(offset)) return enqueue(blob, offset, size, role, name);
      const { buffer, payload } = await enqueue(blob, offset, size, role);
      if (!payload) return frame(buffer, name, offset, size, role);
      reusedAddressBytes += buffer.byteLength;
      return addressedFrame(buffer, payload, name, offset, size, role);
    },
    grant(request, context) {
      if (failed) throw Error('Weight reader closed after failed transfer');
      if (!delivered) throw new Error('Model has no addressed weights');
      if (!reserve) throw Error('Unbound model identity');
      const before = { ...paged, ...counters() };
      transportPeakBytes=0;
      const grant=reserve(request, context, () => {
        if (!pages) return;
        const after = { ...paged, ...counters() };
        for (const name of Object.keys(after)) after[name] -= before[name];
        return { ...after, ...memory, transportPeakBytes, residentBytes, unconfirmed: pendingViews?.views.length ?? 0 };
      });
      current.clear();
      return grant;
    },
    stats: () => ({ ...counters(), ...memory, transportPeakBytes, residentBytes, unconfirmed: pendingViews?.views.length ?? 0, failed: Boolean(failed), delivered,
      paged: { ...paged }, inFlight: credits.inFlight })
  };
  reader.send.placement=Object.freeze(placement);
  reader.send.cells = sample => {
    for (const [key,prior] of Object.entries({...cells,...memory})) {
      if (!Number.isSafeInteger(sample[key]) || sample[key] < (key in cells ? prior : 0))
        throw Error('Invalid state cost ' + key);
    }
    if (sample.arenaBytes!==placement.arenaBytes || sample.verificationBytes!==placement.verificationBytes ||
        sample.transportReservedBytes!==placement.transportReservedBytes ||
        sample.graphOutputBytes>sample.graphFixedBytes ||
        sample.runtimeBytes+sample.poolReservedBytes!==sample.wasmCommittedBytes ||
        sample.runtimePeakBytes<sample.runtimeBytes ||
        sample.poolLiveBytes > sample.poolReservedBytes || sample.poolReservedBytes>sample.poolCapacityBytes ||
        sample.poolReservedPeakBytes<sample.poolReservedBytes ||
        sample.poolLiveBytes < sample.kvResidentBytes ||
        sample.poolCapacityBytes !== sample.graphCapacityBytes-sample.graphBytes-sample.graphScratchBytes-sample.graphSamplerBytes-sample.graphExtraBytes ||
        sample.kvClaimBytes-sample.kvReleaseBytes !== sample.kvResidentBytes ||
        sample.graphBytes+sample.graphScratchBytes > sample.graphCapacityBytes ||
        sample.kvStoredBytes > sample.kvFileBytes || sample.kvStoredBytes > sample.kvReservedBytes) throw Error('Unreserved KV state');
    for(const key in ranks){
      if(!Number.isFinite(sample[key]) || sample[key]<ranks[key])throw Error('Invalid rank observation '+key);
      ranks[key]=sample[key];
    }
    residentBytes=sample.poolLiveBytes-sample.kvResidentBytes;
    for (const key in cells) cells[key] = sample[key];
    for (const key in memory) memory[key] = sample[key];
  };
  reader.send.confirm = confirm;
  return reader;
}
