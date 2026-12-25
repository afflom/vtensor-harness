import { blake3Hex, canonicalJson } from '../prism/runtime.mjs';
import {
  writeObjects,
  readObjects,
  layout as inspectUorcLayout,
} from '../../node_modules/prism-code/src/uorc.mjs';
import { ABI_VERSION, ARENA_BYTES, RING_SLOTS, SLOT_BYTES } from '../protocol/constants.mjs';

export const GGUF_MAGIC = 0x46554747; // "GGUF" little-endian

/**
 * GGML quantization type descriptors (block elements & byte sizes from GGML / vTensor).
 */
export const GGML_TYPES = Object.freeze({
  0: { name: 'F32', blockElements: 1, superBlockBytes: 4 },
  1: { name: 'F16', blockElements: 1, superBlockBytes: 2 },
  2: { name: 'Q4_0', blockElements: 32, superBlockBytes: 18 },
  8: { name: 'Q8_0', blockElements: 32, superBlockBytes: 34 },
  12: { name: 'Q4_K', blockElements: 256, superBlockBytes: 144 },
  13: { name: 'Q5_K', blockElements: 256, superBlockBytes: 176 },
  14: { name: 'Q6_K', blockElements: 256, superBlockBytes: 210 },
  30: { name: 'BF16', blockElements: 1, superBlockBytes: 2 },
});

function readString(view, bytes, state) {
  const len = Number(view.getBigUint64(state.pos, true));
  state.pos += 8;
  const str = new TextDecoder().decode(bytes.subarray(state.pos, state.pos + len));
  state.pos += len;
  return str;
}

function skipMetadataValue(view, bytes, type, state) {
  switch (type) {
    case 0: case 1: case 7: state.pos += 1; return; // uint8, int8, bool
    case 2: case 3: state.pos += 2; return;         // uint16, int16
    case 4: case 5: case 6: state.pos += 4; return; // uint32, int32, float32
    case 8: readString(view, bytes, state); return; // string
    case 9: {                                       // array
      const elemType = view.getUint32(state.pos, true);
      state.pos += 4;
      const count = Number(view.getBigUint64(state.pos, true));
      state.pos += 8;
      for (let i = 0; i < count; i += 1) skipMetadataValue(view, bytes, elemType, state);
      return;
    }
    case 10: case 11: case 12: state.pos += 8; return; // uint64, int64, float64
    default:
      throw new Error(`Unsupported GGUF metadata value type: ${type}`);
  }
}

/**
 * Parse a GGUF v2/v3 binary buffer and extract exact tensor descriptors & byte ranges.
 */
export function parseGgufHeader(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 24 || view.getUint32(0, true) !== GGUF_MAGIC) {
    throw new Error('Invalid GGUF magic header');
  }

  const version = view.getUint32(4, true);
  if (version < 2 || version > 3) {
    throw new Error(`Unsupported GGUF version: ${version}`);
  }

  const tensorCount = Number(view.getBigUint64(8, true));
  const kvCount = Number(view.getBigUint64(16, true));
  const state = { pos: 24 };
  let alignment = 32;

  for (let i = 0; i < kvCount; i += 1) {
    const key = readString(view, bytes, state);
    const valType = view.getUint32(state.pos, true);
    state.pos += 4;
    if (key === 'general.alignment' && valType === 4) {
      alignment = view.getUint32(state.pos, true);
      state.pos += 4;
    } else {
      skipMetadataValue(view, bytes, valType, state);
    }
  }

  const rawTensors = [];
  for (let t = 0; t < tensorCount; t += 1) {
    const name = readString(view, bytes, state);
    const nDims = view.getUint32(state.pos, true);
    state.pos += 4;
    const shape = [];
    for (let d = 0; d < nDims; d += 1) {
      shape.push(Number(view.getBigUint64(state.pos, true)));
      state.pos += 8;
    }
    const ggmlTypeId = view.getUint32(state.pos, true);
    state.pos += 4;
    const relOffset = Number(view.getBigUint64(state.pos, true));
    state.pos += 8;

    const typeInfo = GGML_TYPES[ggmlTypeId];
    if (!typeInfo) throw new Error(`Unsupported GGML tensor type id ${ggmlTypeId} on ${name}`);

    const totalElements = shape.reduce((a, b) => a * b, 1);
    if (totalElements % typeInfo.blockElements !== 0) {
      throw new Error(`Tensor ${name} elements (${totalElements}) not divisible by block size ${typeInfo.blockElements}`);
    }
    const byteLength = (totalElements / typeInfo.blockElements) * typeInfo.superBlockBytes;
    rawTensors.push({ name, shape, ggmlType: typeInfo.name, superBlockBytes: typeInfo.superBlockBytes, blockElements: typeInfo.blockElements, relOffset, byteLength });
  }

  const dataOffset = Math.ceil(state.pos / alignment) * alignment;
  const tensors = rawTensors.map((t) => ({
    ...t,
    fileOffset: dataOffset + t.relOffset,
  }));

  return { version, alignment, dataOffset, tensors };
}

function inferLayerAndRole(name) {
  const layerMatch = /(?:blk|layers)\.(\d+)\./.exec(name);
  const layer = layerMatch ? Number(layerMatch[1]) : 0;
  const expertMatch = /experts\.(\d+)\./.exec(name);
  const expert = expertMatch ? Number(expertMatch[1]) : null;

  let role = 'attn_qkv';
  if (/attn_output|o_proj/.test(name)) role = 'attn_out';
  else if (/ffn_gate_inp|router/.test(name)) role = 'router_gate';
  else if (expert !== null && /down/.test(name)) role = 'moe_down';
  else if (expert !== null) role = 'moe_gate_up';
  else if (/ffn_down|down_proj/.test(name)) role = 'ffn_down';
  else if (/ffn_gate|ffn_up|gate_proj|up_proj/.test(name)) role = 'ffn_gate_up';
  else if (/token_embd|embed_tokens/.test(name)) role = 'embed_tokens';
  else if (/output\.weight|lm_head/.test(name)) role = 'lm_head';
  else if (/norm/.test(name)) role = 'norm';

  return { layer, expert, role };
}

/**
 * Build a valid minimal GGUF v3 binary in memory (useful for deterministic unit tests
 * and synthetic local end-to-end streaming trials without external downloads).
 */
export function buildSyntheticGguf({ tensors = [] } = {}) {
  const enc = new TextEncoder();
  const alignment = 32;
  const headerParts = [];

  const pushU32 = (v) => {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v, true);
    headerParts.push(b);
  };
  const pushU64 = (v) => {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, BigInt(v), true);
    headerParts.push(b);
  };
  const pushStr = (s) => {
    const sb = enc.encode(s);
    pushU64(sb.byteLength);
    headerParts.push(sb);
  };

  pushU32(GGUF_MAGIC);
  pushU32(3); // GGUF v3
  pushU64(tensors.length);
  pushU64(1); // 1 metadata KV: general.alignment = 32

  pushStr('general.alignment');
  pushU32(4); // uint32
  pushU32(alignment);

  let relOffset = 0;
  const payloads = [];
  for (const t of tensors) {
    pushStr(t.name);
    pushU32(t.shape.length);
    for (const dim of t.shape) pushU64(dim);
    pushU32(t.ggmlTypeId ?? 8); // default Q8_0
    pushU64(relOffset);
    payloads.push({ relOffset, data: t.data });
    relOffset = Math.ceil((relOffset + t.data.byteLength) / alignment) * alignment;
  }

  const headerLen = headerParts.reduce((n, p) => n + p.byteLength, 0);
  const dataOffset = Math.ceil(headerLen / alignment) * alignment;
  const out = new Uint8Array(dataOffset + relOffset);

  let cursor = 0;
  for (const part of headerParts) {
    out.set(part, cursor);
    cursor += part.byteLength;
  }
  for (const p of payloads) {
    out.set(p.data, dataOffset + p.relOffset);
  }
  return out;
}

/**
 * Pack a GGUF buffer into:
 * - GGML super-block-aligned `codec=0` raw tiles (each >= 4096 B, <= maxTileBytes)
 * - `uor.tensor-shard.v1` and `uor.tensor-catalog.v1` manifests hashed via `prism-code` `canonicalJson` + `blake3Hex`
 * - Verified UORC v6 (`MAGIC_V6`, BLAKE3-sealed) container archives via `prism-code/src/uorc.mjs` (`writeObjects` / `readObjects`)
 */
export function packGgufToUorc(ggufBuffer, {
  modelId = 'synthetic-moe-q8',
  family = 'moe-transformer',
  maxTileBytes = 2 * 1024 * 1024,
  minTileBytes = 4096,
} = {}) {
  const bytes = ggufBuffer instanceof Uint8Array ? ggufBuffer : new Uint8Array(ggufBuffer);
  const parsed = parseGgufHeader(bytes);

  const sourceRanges = [];
  const rawTiles = [];
  const tileMeta = [];
  let maxLayer = 0;

  for (const t of parsed.tensors) {
    const { layer, expert, role } = inferLayerAndRole(t.name);
    if (layer > maxLayer) maxLayer = layer;

    const cols = t.shape[0];
    const rows = t.shape.slice(1).reduce((a, b) => a * b, 1);
    const rowBytes = (cols / t.blockElements) * t.superBlockBytes;
    if (!Number.isSafeInteger(rowBytes) || rowBytes <= 0 ||
        !Number.isSafeInteger(t.fileOffset) || t.fileOffset < parsed.dataOffset ||
        !Number.isSafeInteger(t.byteLength) || t.byteLength <= 0 ||
        t.fileOffset + t.byteLength > bytes.byteLength) {
      throw new Error('Invalid GGUF tensor range: ' + t.name);
    }
    const rowsPerTile = Math.max(1, Math.floor(maxTileBytes / rowBytes));

    for (let r0 = 0; r0 < rows; r0 += rowsPerTile) {
      const rEnd = Math.min(rows, r0 + rowsPerTile);
      const sliceStart = t.fileOffset + r0 * rowBytes;
      const rawLen = (rEnd - r0) * rowBytes;
      const slice = bytes.subarray(sliceStart, sliceStart + rawLen);

      // Pad small test tensors up to schema floor (4096 B) on super-block boundary
      let tileBytes = slice;
      if (slice.byteLength < minTileBytes) {
        tileBytes = new Uint8Array(minTileBytes);
        tileBytes.set(slice, 0);
      }

      const kappa = `blake3:${blake3Hex(tileBytes)}`;
      const tileId = `${t.name}:r${r0}-${rEnd}`;
      sourceRanges.push({ offset: sliceStart, length: rawLen });
      rawTiles.push({ tileId, kappa, bytes: tileBytes });
      tileMeta.push({
        tileId,
        kappa,
        codec: 0,
        byteLength: tileBytes.byteLength,
        layer,
        expert,
        role,
        ggmlType: t.ggmlType,
        shape: [cols, rEnd - r0],
        rowRange: [r0, rEnd],
        superBlockBytes: t.superBlockBytes,
        verifyPolicy: 'ingest_only',
      });
    }
  }

  // Group tiles into UORC v6 (format 6 = BLAKE3 seal) bundles capped at <=16 objects (APPLICATION_BUDGET)
  const uorcBundles = [];
  for (let i = 0; i < rawTiles.length; i += 16) {
    const group = rawTiles.slice(i, i + 16);
    const archiveBytes = writeObjects(group.map((g) => g.bytes), 6);
    const info = inspectUorcLayout(archiveBytes);
    // Immediate round-trip integrity check through prism-code uorc.mjs
    const verifiedObjects = readObjects(archiveBytes);
    if (verifiedObjects.length !== group.length) {
      throw new Error('UORC v6 round-trip object count mismatch');
    }
    uorcBundles.push({
      bundleIndex: uorcBundles.length,
      label: info.label,
      byteLength: archiveBytes.byteLength,
      tileKappas: group.map((g) => g.kappa),
      archiveBytes,
    });
  }

  const totalBytes = tileMeta.reduce((acc, t) => acc + t.byteLength, 0);
  const prelimCatalogSeed = new TextEncoder().encode(canonicalJson({ modelId, tileCount: tileMeta.length, totalBytes }));
  const catalogKappa = `blake3:${blake3Hex(prelimCatalogSeed)}`;

  const shardBody = {
    schemaVersion: 'uor.tensor-shard.v1',
    shardId: 'shard-0000',
    catalogKappa,
    layerRange: [0, maxLayer],
    alignmentBytes: 64,
    tiles: tileMeta,
  };
  const shardKappa = `blake3:${blake3Hex(new TextEncoder().encode(canonicalJson(shardBody)))}`;
  const shardManifest = { ...shardBody, shardKappa };

  const catalogBody = {
    schemaVersion: 'uor.tensor-catalog.v1',
    catalogKappa,
    modelId,
    architecture: {
      family,
      totalParams: Math.max(1, Math.floor(totalBytes / 2)),
      activeParams: Math.max(1, Math.floor(totalBytes / 4)),
      layers: maxLayer + 1,
      hiddenDim: parsed.tensors[0]?.shape[0] || 64,
      quantization: parsed.tensors[0]?.ggmlType || 'Q8_0',
    },
    hostRequirements: {
      abiVersion: ABI_VERSION,
      arenaBytes: ARENA_BYTES,
      ringSlots: RING_SLOTS,
      slotBytes: SLOT_BYTES,
      requiresSharedArrayBuffer: true,
    },
    shards: [
      {
        shardId: shardManifest.shardId,
        shardKappa,
        layerRange: [0, maxLayer],
        tileCount: tileMeta.length,
        byteLength: totalBytes,
      },
    ],
    totals: {
      shardCount: 1,
      tileCount: tileMeta.length,
      totalBytes,
    },
  };

  return {
    catalogManifest: catalogBody,
    shardManifest,
    rawTiles,
    sourceRanges,
    uorcBundles,
  };
}
