export const ABI_VERSION = 'uor.wasm-host.abi.v3';

// Fixed 256 MB WASM32 arena layout (matches uor.tensor-streaming.v1)
export const ARENA_BYTES = 256 * 1024 * 1024;
export const SLOT_BYTES = 4 * 1024 * 1024; // 4 MB max raw codec=0 tile
export const RING_SLOTS = 48; // 192 MB ring region; remaining 64 MB for vTensor activations, KV window & scratch
export const RING_REGION_OFFSET = 64 * 1024 * 1024;

export const SLOT_STATE = Object.freeze({
  FREE: 0,
  PREFETCHING: 1,
  READY: 2,
  IN_USE: 3,
  ERROR: 4,
});

export const PROBE_STATUS = Object.freeze({
  MISS: 0,
  L1_RING: 1,
  L2_OPFS: 2,
  L3_REMOTE: 3,
});

export const DEFAULT_AIMD = Object.freeze({
  initialCredits: 4,
  minCredits: 1,
  maxCredits: 16,
  additiveIncrease: 1,
  multiplicativeDecrease: 0.5,
  stallThresholdMs: 2.0,
});
