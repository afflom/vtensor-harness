import { equalKappa } from '../prism/simd.mjs';
import { debit } from '../prism/admission.mjs';
import { blake3Hex } from '../../node_modules/prism-code/src/blake3.mjs';
import { planCoalescedReads } from './coalesced-slab-reader.mjs';

const KERNEL_CACHE = 'uor-tensor-kernels-v1';

/**
 * Main-thread facade for UorBrowserProvider:
 * - Dedicated Worker (OPFS FileSystemSyncAccessHandle slabs + IndexedDB kappa index)
 * - Cache API lane for .wasm / .holo binaries
 * - Explicit Node memory slabs for benchmarks and tests
 */
export class UorBrowserProvider {
  constructor({ workerUrl = new URL('./opfs-worker.mjs', import.meta.url), forceMemory = false } = {}) {
    this.workerUrl = workerUrl;
    if (forceMemory !== false && (forceMemory !== true || typeof window !== 'undefined' ||
        !globalThis.process?.versions?.node)) throw new Error('Memory slabs require an explicit Node benchmark');
    this.forceMemory = forceMemory;
    this.worker = null;
    this._seq = 0;
    this._pending = new Map();

    // Node slab store (mirrors OPFS slab geometry for Node benchmarks/tests)
    this._memSlabs = new Map(); // slabId -> Uint8Array (dynamic chunks)
    this._memIndex = new Map(); // kappa -> { slabId, offset, byteLength, data }
    this._memCursor = 0;
    this.storedBytes = 0;
    this.reusedBytes = 0;
    this.payloadBytes = 0;
  }

  async init() {
    if (this.forceMemory) {
      return { mode: 'memory-slab', indexedTiles: this._memIndex.size };
    }
    if (typeof Worker !== 'function' || !globalThis.navigator?.storage?.getDirectory) {
      throw new Error('OPFS and a dedicated worker are required');
    }
    this.worker = new Worker(this.workerUrl, { type: 'module' });
    this.worker.onerror = this.worker.onmessageerror = () => {
      const error = new Error('OPFS worker failed');
      for (const request of this._pending.values()) request.reject(error);
      this._pending.clear();
      this.worker?.terminate();
      this.worker = null;
    };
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

  async ingestTile(kappa, bytes) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (!equalKappa(kappa, `blake3:${blake3Hex(data)}`)) throw new Error('BLAKE3 mismatch on ingest');
    let entry;
    if (this.forceMemory) {
      entry = this._memIndex.get(kappa);
      if (entry) {
        this.reusedBytes += data.length;
        return { ...entry, reused: true };
      }
      entry = { kappa, slabId: 'mem-slab-0000', offset: this._memCursor,
        byteLength: data.length, verified: true, data: new Uint8Array(data) };
      this._memCursor += data.length;
      this._memIndex.set(kappa, entry);
    } else {
      // Ask by address before sending a payload across the worker boundary.
      entry = await this._call('lookup', { kappa });
      if (entry) {
        this.reusedBytes += data.length;
        return { ...entry, reused: true };
      }
      entry = await this._call('ingest', { kappa, bytes: data });
      this.payloadBytes += data.length;
    }
    this.storedBytes += data.length;
    return entry;
  }

  async probe(kappa) {
    if (this.forceMemory) return this._memIndex.has(kappa);
    return this._call('probe', { kappa });
  }

  async readBatchIntoArena(requests, arenaBuffer, { verifyEveryLoad = false } = {}) {
    for (const { targetOffset, byteLength } of requests) {
      if (!Number.isSafeInteger(targetOffset) || targetOffset < 0) throw new Error('Invalid target');
      debit('transportBytes', arenaBuffer.byteLength - targetOffset, byteLength);
    }
    if (this.forceMemory) {
      const resolved = requests.map((r) => {
        const meta = this._memIndex.get(r.kappa);
        if (!meta) throw new Error(`Memory slab miss for ${r.kappa}`);
        if (meta.byteLength !== r.byteLength) throw new Error('Tile extent mismatch');
        return { ...meta, targetOffset: r.targetOffset };
      });
      const batches = planCoalescedReads(resolved);
      const target = new Uint8Array(arenaBuffer);
      let totalReadBytes = 0;
      let totalVerifyMs = 0;

      for (const batch of batches) {
        totalReadBytes += batch.byteLength;
        for (const item of batch.items) {
          if (verifyEveryLoad) {
            const t0 = performance.now();
            const digest = `blake3:${blake3Hex(item.data)}`;
            totalVerifyMs += performance.now() - t0;
            if (!equalKappa(digest, item.kappa)) {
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
    const expected = new Map(requests.map(req => [req.targetOffset, req]));
    for (const { data, offset } of tiles) {
      const req = expected.get(offset);
      if (!req || data.length !== req.byteLength || !equalKappa(`blake3:${blake3Hex(data)}`, req.kappa)) {
        throw new Error('Invalid worker tile');
      }
      expected.delete(offset);
      target.set(data, offset);
    }
    if (!shared && expected.size) throw new Error('Incomplete worker batch');
    this.payloadBytes += stats.transferBytes;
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
