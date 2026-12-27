# What the provider can account for

The [checkpoint inventory](lifetime.json) reconciles all 912 GGUF tensor extents and the shard headers with the 18,543,226,176-byte checkpoint. Its UOR address binds the shard identities, names, offsets, lengths, shapes, GGUF types and roles. A tensor can have multiple simultaneous physical representations. Two views can also share a single backing allocation. The browser records alias ownership and the peak of its shared pool. Whole-process physical peak remains unknown.

## Browser admission and execution

[Paging](../src/prism/paging.mjs) subtracts indexed bytes from checkpoint size. Its admission estimate adds staging for the largest selection and space for an executable selection. Summing every tensor's routing width would imply that every selection is simultaneously live. The [inventory](lifetime.json) records the estimate, bridge allocation, GGML reports and observed pool bytes separately. Linux mappings, Wasm linear memory, browser heap and origin storage have different accounting boundaries.

[Residency](../src/prism/residency.mjs) has a single byte account for executable expert leaves, embedding rows, attention keys, values and index extents. The graph allocator quotes live scores, masks and intermediates. The browser also reserves the planned CPU scratch. Fixed weights and recurrent allocations already committed to the heap reduce its reported free space. They stay live. Selection width controls execution, with no per-tensor retention quota.

A charged payload can have multiple semantic views. Readers pin both attention operands through a barrier. A writer splits an aliased representation before modifying it. Identical sealed extents can share backing. Context growth extends the declared domain without copying previous cells. Storage credit is charged when a displaced extent needs backing. A failed write or identity check prevents settlement.

### How the worker resolves pressure

1. Exclude every operand required by the current consumer. Compile the current query's selected runs in order, skipping masked positions. Dense runs need only address arithmetic. Routed matrix visits expose future expert dependencies in ordinal order.
2. For each remaining representation, charge writeback if necessary and a single restoration if another disclosed use requires it. Missing observations are counted separately. KV transfer estimates use observed microseconds per byte in the relevant direction. Weight restoration uses observed acquisition and executable placement time. Historical hit counts never enter a quote.
3. Minimize unpriced obligations first, measured microseconds second and prefer the set whose nearest future use is farthest away on ties. Compare mixed sizes by combining cheapest prefixes within each size class. Reclaim only on capacity or allocator pressure. A newly disclosed operation replaces the previous demand schedule.

The server's independent RAM snapshot would serialize KV and recurrent data a second time when switching prompts. Both chat hosts retain the live slot and omit that copy. The sampler and server can request memory outside the numerical graph. On a refused owner allocation the Wasm malloc and aligned allocation boundaries ask the same planner to retire unpinned data. The request is reissued until placement succeeds or there is nothing eligible left. Other lanes cannot retire representations.

This is a local decision over known dependencies. It cannot predict later sampled tokens. Storage costs are observed when backing is needed. Host synchronization, page faults, implicit copies inside browser APIs, allocation metadata and physical reclamation are outside the selector's model.

### Direct weight consumption

The [replacement probe](replacement.json) reads an active Qwen expert tensor from the local checkpoint and verifies the payload at every returned address. Its fixture heap deliberately fits one complete selection to force retirement. The GGML [consumer patch](cells.patch) uses the same table format for expert products and embedding rows.

| Selection | Source bytes | Installed bytes | Address bytes | Logical bytes |
| --- | ---: | ---: | ---: | ---: |
| First | 3,604,480 | 3,604,480 | 32 | 3,604,480 |
| Disjoint replacement | 3,604,480 | 3,604,480 | 32 | 3,604,480 |
| Resident repeat | 0 | 0 | 32 | 3,604,480 |

The executable pool peaked at 3,604,480 bytes. A miss also needs transient source buffers during verification and installation. The fixture excludes the checkpoint Blob, source buffers, hash state and metadata from that pool. The repeat uses the same physical addresses and has no workspace payload copy.

## Address space

The Wasm module imports one shared linear memory with a 4 GiB maximum. In the verified geometry, 512 cells describe 12.5 MiB of KV and index data. The full 1,048,576-cell logical domain represents 25 GiB. Any number of extents can be resident together within available capacity. The [worker](../src/prism/cells.mjs) binds a tensor, cell interval and BLAKE3 payload. The file offset and Wasm pointer are local placements. The worker reuses identical payloads, returns retired offsets to the free list and verifies bytes before reuse. The backing file is temporary and private to the owning worker. Losing it does not provide crash recovery.

[Workspace planning](workspace.patch) asks the graph allocator for live bytes including scores and masks. The browser adds the CPU work plan. If the physical batch exceeds the quote, the scheduler searches for a fitting width before evaluation. The browser quote uses heap headroom and allocator free space. Linux observes available memory and applicable cgroup limits. These snapshots do not guarantee a contiguous allocation, protect against simultaneous demand, or account for every non-GGML allocation. Linux reports process memory at planning and idle boundaries. The board driver relies on its host to report remaining capacity and publish a complete immutable extent atomically.

The Wasm paging fixture compared a 2,102-token prompt against an all-resident run. Both generated “Kitty was very happy to be”. The paged run ended with 1,441,792 live KV bytes after eight extensions and 1,240 transitions. It required no storage reads or writes for KV. The [pressure tests](../test/cells.test.mjs) force writeback, verify reloaded bytes and exercise the first and last extents of the 25 GiB domain. Neither test runs a million-token inference.

## What would establish a bound

Track each backing allocation by provider, memory domain and allocation generation. Attach semantic UOR identities, representation, byte ranges and view lifetimes. Record reservation, materialization, copy start and completion, ownership transfer, retirement and allocator release. Count overlapping ranges once within a backing and count simultaneous copies separately. Measure peaks on the same timeline across workers. Distinguish owned bytes, allocator capacity, committed pages, observed physical residency and cumulative traffic. Preserve unknowns where the host cannot observe a quantity.

Exercise cache discovery, loading, prefill, decode, context growth, cancellation, retries and unload across repeated sessions. Reconcile the final live set with explicitly retained state and compare peaks against host measurements. A successful short answer cannot certify a long session or diagnose a renderer exit.

## Reproduce

Run `node tools/audit-lifetime.mjs "$build" "$log"` with Binaryen’s `wasm-dis` on PATH, the patched wllama build, local release shards and combined output from `tools/check-qwen.mjs`. This checks file extents and reported capacities. The numerical test and the [staged UI sample](chat-execution.json) use supplied weights.

Run `node tools/check-replacement.mjs "$build"` for the isolated disjoint-selection and hit probe.

Run `node tools/check-context.mjs "$build"` to compare a fresh Qwen prompt one position beyond the model's cache alignment at two physical batch widths. This diagnostic mounts local checkpoint files and records top token probabilities and KV movements. It tests the numerical path separately from cache discovery.

Run `node tools/check-chat.mjs "$build" "$profile" https://afflom.github.io/vtensor-harness/` with a dedicated, closed Chromium profile populated through the app. It checks the release link, local readiness, two visible answers, reuse from the context gauge and return to Send. A missing cache fails the test. It never injects model files or starts a download.
