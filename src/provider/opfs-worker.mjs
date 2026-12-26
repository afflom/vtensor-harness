import { debit } from '../prism/admission.mjs';
import { planCoalescedReads } from './coalesced-slab-reader.mjs';
import { blake3Hex } from '../../node_modules/prism-code/src/blake3.mjs';

const DB_NAME = 'uor-tensor-provider-v1';
const STORE_NAME = 'kappa_index';
const DEFAULT_SLAB_MAX_BYTES = 256 * 1024 * 1024; // 256 MiB append-only OPFS slabs

let rootDir = null;
let db = null;
const slabHandles = new Map(); // slabId -> { handle, cursor }
const indexCache = new Map();  // kappa -> { slabId, offset, byteLength, verified }
let activeSlabId = 'slab-0000';
let slabSeq = 0;

function openIndexDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'kappa' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(entry) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbLoadAll() {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function getSlab(slabId) {
  let slab = slabHandles.get(slabId);
  if (slab) return slab;
  const fh = await rootDir.getFileHandle(`${slabId}.slab`, { create: true });
  const handle = await fh.createSyncAccessHandle();
  slab = { slabId, handle, cursor: handle.getSize() };
  slabHandles.set(slabId, slab);
  return slab;
}

async function init() {
  rootDir = await navigator.storage.getDirectory();
  db = await openIndexDb();
  const entries = await idbLoadAll();
  for (const e of entries) {
    if (e.verified) indexCache.set(e.kappa, e);
    const seq = Number(e.slabId.split('-').pop());
    if (seq > slabSeq) { slabSeq = seq; activeSlabId = e.slabId; }
  }
  await getSlab(activeSlabId);
  return { indexedTiles: indexCache.size, activeSlabId };
}

async function ingestTile({ kappa, bytes, verify = true, maxSlabBytes = DEFAULT_SLAB_MAX_BYTES }) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (verify) {
    const actual = `blake3:${blake3Hex(data)}`;
    if (kappa && actual !== kappa) {
      throw new Error(`BLAKE3 mismatch on ingest: expected ${kappa}, got ${actual}`);
    }
    kappa = actual;
  }

  const existing = indexCache.get(kappa);
  if (existing) return existing;
  debit('storageBytes', maxSlabBytes, data.byteLength);
  let slab = await getSlab(activeSlabId);
  if (slab.cursor + data.byteLength > maxSlabBytes) {
    slabSeq += 1;
    activeSlabId = `slab-${String(slabSeq).padStart(4, '0')}`;
    slab = await getSlab(activeSlabId);
  }

  const offset = slab.cursor;
  const written = slab.handle.write(data, { at: offset });
  if (written !== data.length) throw new Error('Incomplete OPFS tile write');
  slab.cursor += written;

  const entry = {
    kappa,
    slabId: slab.slabId,
    offset,
    byteLength: written,
    verified: Boolean(verify),
  };
  await idbPut(entry);
  indexCache.set(kappa, entry);
  return entry;
}

async function readBatchCoalesced({ requests, sharedBuffer, verifyEveryLoad = false }) {
  const resolved = [];
  for (const req of requests) {
    const meta = indexCache.get(req.kappa);
    if (!meta) throw new Error(`L2 OPFS miss for ${req.kappa}`);
    if (req.byteLength !== meta.byteLength) throw new Error('Tile extent mismatch');
    resolved.push({ ...meta, targetOffset: req.targetOffset });
  }

  const batches = planCoalescedReads(resolved);
  let totalReadBytes = 0;
  let totalVerifyMs = 0;
  const tiles = [];
  const target = sharedBuffer ? new Uint8Array(sharedBuffer) : null;

  for (const batch of batches) {
    const slab = await getSlab(batch.slabId);
    const scratch = new Uint8Array(batch.byteLength);
    if (slab.handle.read(scratch, { at: batch.startOffset }) !== scratch.length) throw new Error('Incomplete slab read');
    totalReadBytes += batch.byteLength;

    for (const item of batch.items) {
      const rel = item.offset - batch.startOffset;
      const slice = scratch.subarray(rel, rel + item.byteLength);
      if (verifyEveryLoad) {
        const t0 = performance.now();
        const digest = `blake3:${blake3Hex(slice)}`;
        totalVerifyMs += performance.now() - t0;
        if (digest !== item.kappa) {
          throw new Error(`BLAKE3 mismatch on L2->L1 load for ${item.kappa}`);
        }
      }
      if (target) {
        target.set(slice, item.targetOffset);
      } else {
        tiles.push({ data: slice, offset: item.targetOffset });
      }
    }
  }

  return {
    tiles,
    transferBytes: target ? 0 : totalReadBytes,
    batchCount: batches.length,
    tileCount: resolved.length,
    totalReadBytes,
    totalVerifyMs,
  };
}

self.onmessage = async (event) => {
  const { id, op, payload } = event.data;
  try {
    let result;
    if (op === 'init') result = await init();
    else if (op === 'lookup') result = indexCache.get(payload.kappa) ?? null;
    else if (op === 'probe') result = indexCache.has(payload.kappa);
    else if (op === 'ingest') result = await ingestTile(payload);
    else if (op === 'readBatch') result = await readBatchCoalesced(payload);
    else if (op === 'flush') {
      for (const slab of slabHandles.values()) slab.handle.flush();
      result = { flushedSlabs: slabHandles.size };
    } else if (op === 'stats') {
      let totalSlabBytes = 0;
      for (const slab of slabHandles.values()) totalSlabBytes += slab.cursor;
      result = { indexedTiles: indexCache.size, slabCount: slabHandles.size, totalSlabBytes };
    } else {
      throw new Error(`Unknown op: ${op}`);
    }
    const buffers = new Set(result?.tiles?.map(tile => tile.data.buffer));
    self.postMessage({ id, ok: true, result }, [...buffers]);
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
