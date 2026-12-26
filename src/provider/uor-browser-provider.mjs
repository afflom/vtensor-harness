import { blake3Hex } from '../../node_modules/prism-code/src/blake3.mjs';
import { planCoalescedReads } from './coalesced-slab-reader.mjs';

const KERNEL_CACHE = 'uor-tensor-kernels-v1';

/**
 * Main-thread facade for UorBrowserProvider:
 * - Dedicated Worker (OPFS FileSystemSyncAccessHandle slabs + IndexedDB kappa index)
 * - Cache API lane for .wasm / .holo binaries
 * - Node/in-memory slab fallback when OPFS Worker is unavailable (for Node tests & CI)
 */
export class UorBrowserProvider {
  constructor({ workerUrl = new URL('./opfs-worker.mjs', import.meta.url), forceMemory = false } = {}) {
    this.workerUrl = workerUrl;
    this.forceMemory = forceMemory || typeof Worker === 'undefined' || typeof navigator === 'undefined';
    this.worker = null;
    this._seq = 0;
    this._pending = new Map();

    // In-memory slab store fallback (mirrors OPFS slab geometry for Node benchmarks/tests)
    this._memSlabs = new Map(); // slabId -> Uint8Array (dynamic chunks)
    this._memIndex = new Map(); // kappa -> { slabId, offset, byteLength, data }
    this._memCursor = 0;
  }

  async init() {
    if (this.forceMemory) {
      return { mode: 'memory-slab', indexedTiles: this._memIndex.size };
    }
    this.worker = new Worker(this.workerUrl, { type: 'module' });
    this.worker.onmessage = (event) => {
      const { id, ok, result, error } = event.data;
      const entry = this._pending.get(id);
      if (!entry) return;
      this._pending.delete(id);
      if (ok) entry.resolve(result);
      else entry.reject(new Error(error));
    };
    const info = await this._call('init', {});
    return { mode: 'opfs-sync-access-handle', ...info };
  }

  _call(op, payload, transfer = []) {
    return new Promise((resolve, reject) => {
      const id = ++this._seq;
      this._pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, op, payload }, transfer);
    });
  }

  async ingestTile(kappa, bytes, { verify = true } = {}) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (this.forceMemory) {
      if (verify && kappa !== `blake3:${blake3Hex(data)}`) throw new Error('BLAKE3 mismatch on ingest');
      const offset = this._memCursor;
      this._memCursor += data.byteLength;
      const entry = {
        kappa,
        slabId: 'mem-slab-0000',
        offset,
        byteLength: data.byteLength,
        verified: verify,
        data: new Uint8Array(data),
      };
      this._memIndex.set(kappa, entry);
      return entry;
    }
    return this._call('ingest', { kappa, bytes: data, verify });
  }

  async probe(kappa) {
    if (this.forceMemory) return this._memIndex.has(kappa);
    return this._call('probe', { kappa });
  }

  async readBatchIntoArena(requests, arenaBuffer, { verifyEveryLoad = false, blake3HexFn = null } = {}) {
    if (this.forceMemory) {
      const resolved = requests.map((r) => {
        const meta = this._memIndex.get(r.kappa);
        if (!meta) throw new Error(`Memory slab miss for ${r.kappa}`);
        return { ...meta, targetOffset: r.targetOffset };
      });
      const batches = planCoalescedReads(resolved);
      const target = new Uint8Array(arenaBuffer);
      let totalReadBytes = 0;
      let totalVerifyMs = 0;

      for (const batch of batches) {
        totalReadBytes += batch.byteLength;
        for (const item of batch.items) {
          if (verifyEveryLoad && blake3HexFn) {
            const t0 = performance.now();
            const digest = `blake3:${blake3HexFn(item.data)}`;
            totalVerifyMs += performance.now() - t0;
            if (digest !== item.kappa) {
              throw new Error(`BLAKE3 mismatch on load for ${item.kappa}`);
            }
          }
          target.set(item.data, item.targetOffset);
        }
      }
      return {
        batchCount: batches.length,
        tileCount: resolved.length,
        totalReadBytes,
        totalVerifyMs,
      };
    }

    // Posting an unshared arena to a worker would silently fill a clone.
    const shared = typeof SharedArrayBuffer !== 'undefined' && arenaBuffer instanceof SharedArrayBuffer;
    const { tiles, ...stats } = await this._call('readBatch', {
      requests, sharedBuffer: shared ? arenaBuffer : null, verifyEveryLoad,
    });
    const target = new Uint8Array(arenaBuffer);
    for (const { data, offset } of tiles) target.set(data, offset);
    return stats;
  }

  async cacheKernel(url, response) {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open(KERNEL_CACHE);
    await cache.put(url, response.clone());
    return true;
  }

  async loadCachedKernel(url) {
    if (typeof caches === 'undefined') return null;
    const cache = await caches.open(KERNEL_CACHE);
    return cache.match(url);
  }

  async flush() {
    if (this.forceMemory) return { flushedSlabs: 1 };
    return this._call('flush', {});
  }

  async close() {
    if (this.worker) {
      try {
        await this.flush();
      } finally {
        this.worker.terminate();
        this.worker = null;
      }
    }
  }
}
