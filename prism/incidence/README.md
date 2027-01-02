# Browser image acquisition across ordered expert projections

**Keep the deployed worker.** Reading neighboring operands together reduced the number of file operations in a closed replay. The improvement in total preparation time did not repeat in the confirmation block. The first operand also became available later. [Timing decision](decision.json) · [Prism verification](equivalence.json)

## What the live browser disclosed

The [released arithmetic worker](stream.json) ran the public coding fixture from the local [browser image](../image/README.md) with no prompt cache hit. It processed 75 positions and generated 13 tokens, with the first text callback after 33.29 s and the last after 50.63 s. It returned the expected lambda inside Markdown fences. The fences still violate the requested bare-expression format. These times exclude [mounting](stream-mount.json), initialization and UI rendering.

The [recorder](../../tools/incidence/capture.mjs) observes successful receipts after the browser accepts them. The [compiler](../../tools/incidence/compile.mjs) projects the physical image through the authenticated directory onto the existing expert catalog. It checks each index in the [affine map](map.json) during capture and reconstructs the public [ordered trace](trace.json) against the catalog during replay. The compact trace includes only public fixture operand ordinals, disposition and aggregate counters. The pin must come from the trusted release. Rechecking the physical mapping requires the local package.

- All 520 families used matching ordered expert selections across their projections. The 3,084 gathers included 24,279 operand visits, 18,178 reads and 14,568 first verifications. The receiver accounted for 7,710,752,768 expert bytes and 6,190,891,008 distinct verified bytes.
- The worker reported 81,744 routed columns and 85,714,796,544 logical multiply-accumulates. These describe the original inference only.
- No two requested intervals could be merged within the same gather. Joining every adjacent requested interval across each family would require 4,212 reads. This is a geometric lower bound under no overread and one file interval per read.

## Why physical lifetime matters

The [typed lifetime expression](../obligations/incidence.mjs) charges an entire shared buffer from its earliest through its latest consumer. The shortest lifetime for each uninterrupted read assumes acquisition at first use and immediate release at last use. Subviews keep the backing buffer alive. With those 4,212 reads, the [peak](results.json) would be 190,586,880 B. Counting just unconsumed slices yields 129,310,720 B. Both exceed the measured 7,208,960 B transport reservation in 143 families.

The [browser acquisition experiment](../../tools/incidence/acquisition.mjs) instead copies each range directly to its ordered destination and detaches the source buffer. It drains all issued reads on failure before allowing any publication. Each proof belongs to one immutable file and location for the duration of a run. The observer receives the logical slot and identity only. A typed array could expose other consumers through its backing buffer.

The [partition compiler](../obligations/partition.mjs) evaluates legal cuts at consumer boundaries. It minimizes the number of file reads, then publication barriers, within that partition class. Actual latency is compared independently. The constrained experiment uses the recorded difference between capacity and peak occupancy, 3,991,424 B. This is a hypothetical destination allowance. No live allocator has granted it.

| Closed replay | Reads | Transport peak B | Destination B | First operand ms | Complete s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Gather | 18,178 | 3,604,480 | 3,604,480 | 122.7 | 20.87 |
| Whole family | 4,263 | 7,208,960 | 190,586,880 | 548.0 | 18.13 |
| Constrained partition | 17,017 | 3,809,280 | 3,809,280 | 143.7 | 24.82 |

The two reservations overlap in time. They exclude the verifier, browser metadata, heap, OS caches and checkpoint. Initial and final Chromium heap samples are snapshots. They cannot establish total process peak memory. Every alternative copied the same 7.71 GB, verified the same 6.19 GB with the released SIMD verifier and delivered the same ordered address sequence. File-request counts do not measure disk activity.

## Pricing and limits

The [initial block](initial-0.json) measured gather, family, family, gather, then two constrained launches. The [sealed protocol](protocol.json) fixed the [second block](confirm-0.json) to constrained, gather, family, family, gather, constrained. Each ran in a fresh offline Chromium process with the actual image. Means above combine four trials per alternative. The first clock runs from the start of reading through the first verified slot. Completion includes host plan construction and browser admission, reads, scatter, verification and receipt observation. It excludes graph reconstruction, driver serialization, navigation and browser launch.

| Block | Gather s | Whole family s | Constrained s |
| --- | ---: | ---: | ---: |
| Initial | 21.72 | 16.10 | 20.10 |
| Confirmation | 20.02 | 20.15 | 29.53 |

The [price comparison](../../tools/incidence/price.mjs) requires the confirmation and combined means to preserve both clocks. These observations are sensitive to contention and file cache state. The whole-family plan would require 186,595,456 B more than the observed slack. Neither alternative qualifies.

The isolated experiment grants a complete recorded set of reads. Future cache misses cannot authorize live work. These runs use a single verifier and scoped destinations. They exclude numerical execution, live verifier parallelism, concurrent users and the opportunity cost of evicting other state. They cannot establish an inference speedup. The [dependency verifier](../../tools/incidence/verify.mjs) keeps simultaneous authority, exclusive destination ownership, ordered numerical use and full-request performance outstanding even for a favorable replay. Console verifies the dependency graph and its seals. Chromium performs the measurements.

## Reproduce

From a complete checkout with dependencies installed, replay the recorded evidence with

```sh
node tools/incidence/verify.mjs prism/incidence
node --test test/browser-incidence*.test.mjs
```

To recapture the trace and run new trials with a [prepared Wllama tree](../volume/README.md#reproduction), an empty work directory, and the verified browser package, use

```sh
bash tools/incidence/qualify.sh "$WLLAMA" "$WORK" "$PACKAGE"
```

The two Console calls transmit operation identifiers, dependency edges, credits and content digests. Keep the full private diagnostic and package outside the repository.
