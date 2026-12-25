/**
 * Extent-bounded coalesced slab read planner inspired by afflom/vRAM (0.5.9 / 0.6.7).
 *
 * Merges adjacent or near-adjacent tile/page reads within a single OPFS slab extent
 * (even across small selector/fill/hole gaps) into batched I/O requests before
 * scattering into RingArena slots.
 */
export function planCoalescedReads(requests, {
  maxExtentBytes = 16 * 1024 * 1024, // 16 MiB max single OPFS SyncAccessHandle.read()
  maxGapBytes = 64 * 1024,           // 64 KiB tolerated hole/selector gap
  maxItemsPerBatch = 64,             // Mirrors vRAM 64-page coalesced batching
} = {}) {
  if (!requests.length) return [];

  // Group by slabId, then sort by byte offset within each slab
  const bySlab = new Map();
  for (const req of requests) {
    let list = bySlab.get(req.slabId);
    if (!list) {
      list = [];
      bySlab.set(req.slabId, list);
    }
    list.push(req);
  }

  const batches = [];
  for (const [slabId, list] of bySlab.entries()) {
    list.sort((a, b) => a.offset - b.offset);

    let current = null;
    for (const req of list) {
      const reqEnd = req.offset + req.byteLength;
      if (!current) {
        current = {
          slabId,
          startOffset: req.offset,
          endOffset: reqEnd,
          gapBytes: 0,
          items: [req],
        };
        continue;
      }

      const gap = Math.max(0, req.offset - current.endOffset);
      const nextEnd = Math.max(current.endOffset, reqEnd);
      const nextSpan = nextEnd - current.startOffset;

      if (
        gap <= maxGapBytes &&
        nextSpan <= maxExtentBytes &&
        current.items.length < maxItemsPerBatch
      ) {
        current.endOffset = nextEnd;
        current.gapBytes += gap;
        current.items.push(req);
      } else {
        batches.push({
          ...current,
          byteLength: current.endOffset - current.startOffset,
        });
        current = {
          slabId,
          startOffset: req.offset,
          endOffset: reqEnd,
          gapBytes: 0,
          items: [req],
        };
      }
    }

    if (current) {
      batches.push({
        ...current,
        byteLength: current.endOffset - current.startOffset,
      });
    }
  }

  return batches;
}
