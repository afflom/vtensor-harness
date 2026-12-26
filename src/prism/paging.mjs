import { declaredArchitecture, declaredContext } from './context.mjs';
import model from '../../prism/harness-model.json' with { type: 'json' };
import { debit } from './admission.mjs';

export const paging = model.facets.desiredState.execution.paging;
const indices = new WeakMap();
const roles = Object.entries(paging.tensors).map(([role, pattern]) => [role, new RegExp(pattern)]);

// GGUF offsets describe physical extents, including trailing alignment.
// Only the header is read. GGML supplies the exact stride at execution.
export async function planPages(cached, gguf) {
  const blobs = await cached.open();
  const count = cached.files.filter(f => f.metadata.originalURL !== cached.mmprojUrl).length;
  let context, architecture;
  let indexedBytes = 0, workspaceBytes = 0, tensors = 0;
  const names = new Set();
  const entries = new Map();
  for (const blob of blobs.slice(0, count)) {
    const h = await gguf.readHeader(blob);
    if (context === undefined) {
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
      const dim = 8 + Number(raw.getBigUint64(0, true));
      const rank = raw.getUint32(dim, true);
      if (rank !== (kind === 'expert' ? 3 : 2)) throw new Error('Invalid indexed tensor rank');
      const units = Number(raw.getBigUint64(dim + 4 + 8 * (rank - 1), true));
      if (!Number.isSafeInteger(units) || units < 1 || units > bytes * 8) throw new Error('Invalid page count');
      const stride = bytes / units;
      if (!Number.isSafeInteger(stride)) throw Error('Ambiguous indexed tensor stride');
      entries.set(t.name, { kind, stride, bytes });
      workspaceBytes = Math.max(workspaceBytes, Math.ceil(stride / 64) * 64);
      indexedBytes += bytes;
      tensors++;
    }
  }
  const residentBytes = cached.size - indexedBytes + workspaceBytes;
  if (!Number.isSafeInteger(residentBytes) || residentBytes < workspaceBytes) throw new Error('Invalid resident weight plan');
  const plan = { context, architecture, root: cached.root, indexedBytes, residentBytes, workspaceBytes, tensors };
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

export async function checkPage(role, offset, size, blob, pages) {
  if (!pages?.tensors || !Object.hasOwn(paging.operations, role) ||
      !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) ||
      size <= 0 || offset > blob.size - size) throw new Error('Invalid vTensor page');
  debit('storageBytes', pages.workspaceBytes, size);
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
}
