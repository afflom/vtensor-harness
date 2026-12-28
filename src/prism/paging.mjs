import { declaredArchitecture, declaredContext, expertWidth, embeddingWidth } from './context.mjs';
import model from '../../prism/harness-model.json' with { type: 'json' };
import { blockInventory, extents, prediction } from './nextn.mjs';
import { address, debit } from './admission.mjs';

export const paging = model.facets.desiredState.execution.paging;
const indices = new WeakMap();
import {bindPhysical} from './physical.mjs';
import {tensorRole,routed} from './qwen.mjs';

// GGUF offsets describe physical extents, including trailing alignment.
// Only the header is read. GGML supplies the exact stride at execution.
export async function planPages(cached, gguf) {
  const blobs = await cached.open();
  const count = cached.files.filter(f => f.metadata.originalURL !== cached.mmprojUrl).length;
  let context, architecture, metadata, routingWidth;
  let concurrency = 0, workerBytes = 0, pageBytes = 0;
  let indexedBytes = 0, workspaceBytes = 0, tensors = 0;
  const names = new Set();
  const entries = new Map();
  let blocks;
  const families=new Map();
  const remaining = new Map(cached.experts);
  const alignment = paging.workspaceAlignment;
  if (!Number.isSafeInteger(alignment) || alignment < 1) throw Error('Missing workspace alignment');
  for (const [shard, blob] of blobs.slice(0, count).entries()) {
    const h = await gguf.readHeader(blob);
    if (context === undefined) {
      metadata = h;
      if (cached.root === prediction.weights) blocks = blockInventory(h);
      context = declaredContext(h);
      architecture = declaredArchitecture(h);
    }
    else if (h.kvs.some(k => k.key.endsWith('.context_length')) && declaredContext(h) !== context)
      throw new Error('Inconsistent GGUF context across shards');
    for (const {t,start,bytes} of extents(h,blob.size,names)) {
      const deferred = blocks?.deferred(shard,t,start,bytes);
      const binding=tensorRole(t.name);
      if (!binding) continue;
      const {kind,projection}=binding;
      const raw = new DataView(t.raw.buffer, t.raw.byteOffset, t.raw.byteLength);
      const word = BigUint64Array.BYTES_PER_ELEMENT;
      const dim = word + Number(raw.getBigUint64(0, true));
      const rank = raw.getUint32(dim, true);
      if (rank !== binding.rank) throw new Error('Invalid indexed tensor rank');
      const units = Number(raw.getBigUint64(dim + Uint32Array.BYTES_PER_ELEMENT + word * (rank - 1), true));
      if (!Number.isSafeInteger(units) || units < 1 || units > bytes) throw new Error('Invalid page count');
      const stride = bytes / units;
      if (!Number.isSafeInteger(stride)) throw Error('Ambiguous indexed tensor stride');
      const entry = { kind, stride, bytes };
      if (kind==='expert' && cached.experts && !deferred) {
        if (!projection) throw Error('Unbound expert projection');
        entry.projection=projection;
        if(blocks) {
          const {family}=projection;
          if(!families.has(family))families.set(family,routed.family());
          const axes=dim+Uint32Array.BYTES_PER_ELEMENT;
          const shape=Array.from({length:rank},(_,i)=>Number(raw.getBigUint64(axes+i*word,true)));
          const format=raw.getUint32(axes+word*rank,true);
          bindPhysical(families.get(family),projection,shape,format,
            projection.ports?address({root:cached.root,shard,start,bytes}):undefined);
          const [width,rows,count]=shape;
          entry.projection={...projection,operand:{definition:routed.definition,
            width,rows,units:count,format}};
        }
      }
      if (cached.experts && kind === 'expert') {
        const proof = remaining.get(t.name);
        if (!proof || proof.shard !== shard || proof.stride !== stride || proof.units !== units ||
            proof.start !== h.dataStart + t.offset) throw Error('Unbound expert extent');
        entry.leaf = proof.leaf;
        remaining.delete(t.name);
      }
      entries.set(t.name, entry);
      indexedBytes += bytes;
      if (deferred) {
        entry.deferred = true;
        continue;
      }
      let width;
      if (kind === 'expert') {
        routingWidth ??= expertWidth(metadata, architecture);
        if (routingWidth > units) throw Error('Routing width exceeds tensor');
        width = routingWidth;
      } else {
        width = embeddingWidth(metadata, architecture);
        if (width > units) throw Error('Embedding width exceeds tensor');
      }
      concurrency=Math.max(concurrency,width);
      entry.retention = width;
      // Only the executing selection must be addressable. Distinct tensors
      // share capacity and their disclosed routing widths are not quotas.
      workerBytes = Math.max(workerBytes,width * stride);
      pageBytes = Math.max(pageBytes, stride);
      workspaceBytes = Math.max(workspaceBytes, Math.ceil(stride * width / alignment) * alignment);
      tensors++;
    }
  }
  for(const family of families.values())family.finish();
  if (remaining.size) throw Error('Missing expert extent');
  const residentBytes = cached.size - indexedBytes + workspaceBytes + workerBytes;
  if (!Number.isSafeInteger(residentBytes) || residentBytes < workspaceBytes) throw new Error('Invalid resident weight plan');
  const plan = { context, architecture, root: cached.root, indexedBytes, residentBytes, workspaceBytes, workerBytes, pageBytes, routingWidth, concurrency, tensors };
  if (cached.experts) plan.catalog = cached.catalog;
  if (blocks) {
    plan.roles = blocks.finish();
    if (address(plan.roles) !== address(prediction.roles)) throw Error('Unbound NextN partition');
  }
  // wllama rewrites shard headers to fit wasm32. Bind offsets on the
  // immutable runtime Blobs, preserving the original tensor names and units.
  const byBlob = new WeakMap();
  indices.set(plan, async blob => {
    if (byBlob.has(blob)) return byBlob.get(blob);
    const header = await gguf.readHeader(blob);
    const sorted = header.tensors.slice().sort((a,b) => a.offset-b.offset);
    const spans = [];
    for (const [i,t] of sorted.entries()) {
      const entry = entries.get(t.name);
      if (!entry) continue;
      const start = header.dataStart + t.offset;
      const end = sorted[i+1] ? header.dataStart + sorted[i+1].offset : blob.size;
      if (start < header.dataStart || end > blob.size || end-start !== entry.bytes) {
        throw Error('Indexed tensor extent changed');
      }
      spans.push({ ...entry, start, end });
    }
    byBlob.set(blob, spans);
    return spans;
  });
  return plan;
}

export function pageOptions(options, pages) {
  if (!pages?.tensors) return options;
  return { ...options, rpc_workers: paging.rpcWorkers, n_gpu_layers: paging.gpuLayers,
    moe_disk: true, token_embd_on_gpu: false, warmup: false };
}

// An untyped read may address only bytes covered by the fixed digest.
export async function fixedExtent(blob, start, plan) {
  let lower = 0, upper = blob.size;
  if (plan?.catalog) {
    const resolve = indices.get(plan);
    if (!resolve) throw Error('Unbound page index');
    for (const span of await resolve(blob)) {
      if (!span.leaf) continue;
      if (start < span.start) { upper = span.start; break; }
      if (start < span.end) throw Error('Untyped expert read');
      lower = span.end;
    }
  }
  return {lower,upper};
}

export async function checkPage(role, offset, size, blob, pages) {
  if (!pages?.tensors || !Object.hasOwn(paging.operations, role) ||
      !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) ||
      size <= 0 || offset > blob.size - size) throw new Error('Invalid vTensor page');
  debit('storageBytes', pages.pageBytes, size);
  const resolve = indices.get(pages);
  if (!resolve) throw Error('Unbound page index');
  const spans = await resolve(blob);
  let lo = 0, hi = spans.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (spans[mid].end <= offset) lo = mid + 1;
    else hi = mid;
  }
  const span = spans[lo];
  if (!span || span.deferred || span.kind !== role || size !== span.stride || offset < span.start ||
      offset + size > span.end || (offset - span.start) % size !== 0) {
    throw Error('Read is outside the admitted tensor page');
  }
  return span;
}
