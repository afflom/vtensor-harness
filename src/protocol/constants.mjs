import model from '../../prism/harness-model.json' with { type: 'json' };

const { identity, storage, flowControl } = model.facets.desiredState;
export const ABI_VERSION = identity.abiVersion;
export const { ringOffset: RING_REGION_OFFSET, ringSlots: RING_SLOTS, slotBytes: SLOT_BYTES } = storage.ring;
export const ARENA_BYTES = RING_REGION_OFFSET + RING_SLOTS * SLOT_BYTES;
export const DEFAULT_COALESCING = Object.freeze(storage.coalescing);
const { profile, ...aimd } = flowControl;
export const FLOW_PROFILE = profile;
export const DEFAULT_AIMD = Object.freeze(aimd);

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
