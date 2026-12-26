import { declaredContext } from './context.mjs';
import model from '../../prism/harness-model.json' with { type: 'json' };
import { debit } from './admission.mjs';

export const paging = model.facets.desiredState.execution.paging;
const roles = Object.entries(paging.tensors).map(([role, pattern]) => [role, new RegExp(pattern)]);

// GGUF offsets describe physical extents, including trailing alignment.
// Only the header is read. GGML supplies the exact stride at execution.
export async function planPages(cached, gguf) {
  const blobs = await cached.open();
  const count = cached.files.filter(f => f.metadata.originalURL !== cached.mmprojUrl).length;
  let context;
  let indexedBytes = 0, workspaceBytes = 0, tensors = 0;
  const names = new Set();
  for (const blob of blobs.slice(0, count)) {
    const h = await gguf.readHeader(blob);
    if (context === undefined) context = declaredContext(h);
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
      workspaceBytes = Math.max(workspaceBytes, Math.ceil(bytes / units / 64) * 64);
      indexedBytes += bytes;
      tensors++;
    }
  }
  const residentBytes = cached.size - indexedBytes + workspaceBytes;
  if (!Number.isSafeInteger(residentBytes) || residentBytes < workspaceBytes) throw new Error('Invalid resident weight plan');
  return { context, indexedBytes, residentBytes, workspaceBytes, tensors };
}

export function pageOptions(options, pages) {
  if (!pages?.tensors) return options;
  return { ...options, rpc_workers: paging.rpcWorkers, n_gpu_layers: paging.gpuLayers,
    moe_disk: true, token_embd_on_gpu: false, warmup: false };
}

export function checkPage(role, offset, size, fileSize, pages) {
  if (!pages?.tensors || !Object.hasOwn(paging.operations, role) ||
      !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(size) ||
      size <= 0 || offset > fileSize - size) throw new Error('Invalid vTensor page');
  debit('storageBytes', pages.workspaceBytes, size);
}
