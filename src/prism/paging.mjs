import { declaredArchitecture, declaredContext, expertWidth, embeddingWidth } from './context.mjs';
import model from '../../prism/harness-model.json' with { type: 'json' };
import { inventory, prediction } from './nextn.mjs';
import { address, debit } from './admission.mjs';

export const paging = model.facets.desiredState.execution.paging;
const indices = new WeakMap();
const roles = Object.entries(paging.tensors).map(([role, pattern]) => [role, new RegExp(pattern)]);

// GGUF offsets describe physical extents, including trailing alignment.
// Only the header is read. GGML supplies the exact stride at execution.
export async function planPages(cached, gguf) {
  const blobs = await cached.open();
  const count = cached.files.filter(f => f.metadata.originalURL !== cached.mmprojUrl).length;
  let context, architecture, metadata, routingWidth;
  let workerBytes = 0, pageBytes = 0;
  let indexedBytes = 0, workspaceBytes = 0, tensors = 0;
  const names = new Set();
  const entries = new Map();
  const headers = [];
  const remaining = new Map(cached.experts);
  const alignment = paging.workspaceAlignment;
  if (!Number.isSafeInteger(alignment) || alignment < 1) throw Error('Missing workspace alignment');
  for (const [shard, blob] of blobs.slice(0, count).entries()) {
    const h = await gguf.readHeader(blob);
    headers.push({header:h,size:blob.size});
    if (context === undefined) {
      metadata = h;
      context = declaredContext(h);
      architecture = declaredArchitecture(h);
    }
    else if (h.kvs.some(k => k.key.endsWith('.context_length')) && declaredContext(h) !== context)
      throw new Error('Inconsistent GGUF context across shards');
    const sorted = h.tensors.slice().sort((a,b) => a.offset-b.offset);
    for (const [i,t] of sorted.entries()) {
      if (names.has(t.name)) throw new Error('Duplicate GGUF tensor');
      names.add(t.name);
      const bytes = (sorted[i+1]?.offset ?? blob.size - h.dataStart) - t.offset;
      if (!Number.isSafeInteger(bytes) || bytes < 1 || t.offset < 0 || t.offset % h.alignment) {
        throw new Error('Invalid GGUF extent');
      }
      const kind = roles.find(([,pattern]) => pattern.test(t.name))?.[0];
      if (!kind) continue;
      const raw = new DataView(t.raw.buffer, t.raw.byteOffset, t.raw.byteLength);
      const word = BigUint64Array.BYTES_PER_ELEMENT;
      const dim = word + Number(raw.getBigUint64(0, true));
      const rank = raw.getUint32(dim, true);
      if (rank !== (kind === 'expert' ? 3 : 2)) throw new Error('Invalid indexed tensor rank');
      const units = Number(raw.getBigUint64(dim + Uint32Array.BYTES_PER_ELEMENT + word * (rank - 1), true));
      if (!Number.isSafeInteger(units) || units < 1 || units > bytes) throw new Error('Invalid page count');
      const stride = bytes / units;
      if (!Number.isSafeInteger(stride)) throw Error('Ambiguous indexed tensor stride');
      const entry = { kind, stride, bytes };
      if (cached.experts && kind === 'expert') {
        const proof = remaining.get(t.name);
        if (!proof || proof.shard !== shard || proof.stride !== stride || proof.units !== units ||
            proof.start !== h.dataStart + t.offset) throw Error('Unbound expert extent');
        entry.leaf = proof.leaf;
        remaining.delete(t.name);
      }
      entries.set(t.name, entry);
      let width;
      if (kind === 'expert') {
        routingWidth ??= expertWidth(metadata, architecture);
        if (routingWidth > units) throw Error('Routing width exceeds tensor');
        width = routingWidth;
      } else {
        width = embeddingWidth(metadata, architecture);
        if (width > units) throw Error('Embedding width exceeds tensor');
        entry.retention = width;
      }
      workerBytes += width * stride;
      pageBytes = Math.max(pageBytes, stride);
      workspaceBytes = Math.max(workspaceBytes, Math.ceil(stride * width / alignment) * alignment);
      indexedBytes += bytes;
      tensors++;
    }
  }
  if (remaining.size) throw Error('Missing expert extent');
  const residentBytes = cached.size - indexedBytes + workspaceBytes + workerBytes;
  if (!Number.isSafeInteger(residentBytes) || residentBytes < workspaceBytes) throw new Error('Invalid resident weight plan');
  const plan = { context, architecture, root: cached.root, indexedBytes, residentBytes, workspaceBytes, workerBytes, pageBytes, routingWidth, tensors };
  if (cached.experts) plan.catalog = cached.catalog;
  if (cached.root === prediction.weights) {
    plan.roles = inventory(headers);
    if (address(plan.roles) !== address(prediction.roles)) throw Error('Unbound NextN partition');
    Object.freeze(plan.roles);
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
  if (!span || span.kind !== role || size !== span.stride || offset < span.start ||
      offset + size > span.end || (offset - span.start) % size !== 0) {
    throw Error('Read is outside the admitted tensor page');
  }
  return span;
}
