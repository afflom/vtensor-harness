# What the provider can account for

The [v0.7.18 inventory](lifetime.json) reconciles all 912 GGUF tensor extents and the shard headers with the 18,543,226,176-byte checkpoint. Its UOR address binds the shard identities, names, offsets, lengths, shapes, GGUF types and roles. A tensor can have multiple simultaneous physical representations. Two views can also share a single backing allocation. The current provider cannot reconstruct that relationship over time. The physical peak remains unknown.

## Browser admission and execution

[Paging](../src/prism/paging.mjs) subtracts 16,368,946,176 indexed bytes from file size and adds 3,604,480 bytes of gather workspace and 407,372,064 bytes of retention capacity. The result of 2,585,256,544 still includes the headers and 33,807,360 deferred fixed bytes. The [browser contract](../src/prism/browser.mjs) compares this plus the page-rounded 29,949,952-byte bridge against a resident budget only when supplied. Without that budget the predicate passes. Treat 2,615,206,496 bytes as the weight-plan comparison value only.

| Initial buffer capacity in MiB | Browser | Native |
| --- | ---: | ---: |
| KV | 10 + 2.5 | 20,480 + 5,120 |
| Recurrent state | 63.09 | 63.09 |
| Compute | 107.12 | 7,566.35 |
| Output | 0.95 | 0.95 |

These are allocator reports from the numerical verification run. Adding the columns to the weight plan would double count some workspace. The [gather destination](../pages/gather.patch) can be inside GGML work memory. The [virtual page backend](../pages/paging.patch) gives tensors logical addresses. Its reported 2,890.64 MiB does not establish that those pages occupy RAM. File mappings, Wasm linear memory, browser heap and storage quota have different accounting boundaries.

* [Gather](../src/prism/gather.mjs) keeps the prior selection live while reading and verifying distinct missing leaves. It copies selected bytes to the compute destination before updating the retained count. During a full replacement an expert batch can add 3,604,480 bytes while the old selection is still referenced. Aliases within a selection count once. An embedding batch can temporarily select more rows than it retains. Dropping a reference gives no timestamp for physical reclamation.
* [Reader counters](../src/host/weight-reader.mjs) for the 48-position diagnostic report 4,411,490,304 local bytes, 4,702,656,000 delivered bytes and 407,372,064 retained bytes at completion. These measure different stages of the same work. Local reads may hit the page cache. A Blob slice alone says nothing about its resident pages. Transport queues, hashing scratch and overlapping copies have no common lifetime record.
* [Context growth](context.patch) starts with 512 cells in this browser trace. The logical window is 1,048,576. A growing allocation may move, temporarily overlap its predecessor and require realignment. There is no shared record covering that transition, recurrent checkpoints and temporary activations.
* [Native execution](../native/schedule.rs) invalidates aliased encodings on writes and clears active ownership on graph release. Scratch, result and column vectors can retain capacity after release. Quantized inputs and widened encodings can have different physical sizes. Static buffer reports do not measure worker high-water marks or page residency. There is no corresponding measured bare-metal trace.

## Replacement and hit measurements

The [replacement probe](replacement.json) uses GGUF routing width and the largest active expert stride. It reads one catalog tensor from the checkpoint, validates its extent and exercises the unmodified worker gather on two disjoint sets followed by an exact hit. The instrumented destination records backing identities with a WeakMap. After each delivery the probe checks the copied bytes against the selected leaf digests.

| Gather | Newly read bytes | Distinct leaf buffers during copy, bytes | Destination bytes | Retained after copy, bytes |
| --- | ---: | ---: | ---: | ---: |
| First | 3,604,480 | 3,604,480 | 3,604,480 | 3,604,480 |
| Full replacement | 3,604,480 | 7,208,960 | 3,604,480 | 3,604,480 |
| Exact hit | 0 | 3,604,480 | 3,604,480 | 3,604,480 |

The old leaves remain reachable until the worker installs the next selection. Replacing them requires 10,813,440 bytes of distinct backing across the selections and destination in this experiment. The destination is reusable. The hit still writes the whole destination. The fixture source, hasher and metadata are outside these counts. This is an ownership calculation for one tensor, separate from measuring process RSS or deployed storage.

## Address space

Binaryen reports one shared memory import with a maximum of 65,536 pages in the verified browser artifact. That permits 4 GiB. The initial 12.5 MiB across 512 cells scales to 25 GiB at the declared context, matching the Linux reservation. Even if the host had that much free RAM, the current browser layout could not address the full state. Growing the current buffers more slowly cannot change this. Full context needs independently addressable state extents with bounded working views for attention and indexing, or a different memory layout. Recurrent state must remain consistent across those views.

## What would establish a bound

Track each backing allocation by provider, memory domain and allocation generation. Attach semantic UOR identities, representation, byte ranges and view lifetimes. Record reservation, materialization, copy start and completion, ownership transfer, retirement and allocator release. Count overlapping ranges once within a backing and count simultaneous copies separately. Measure peaks on the same timeline across workers. Distinguish owned bytes, allocator capacity, committed pages, observed physical residency and cumulative traffic. Preserve unknowns where the host cannot observe a quantity.

Exercise cache discovery, loading, prefill, decode, context growth, cancellation, retries and unload across repeated sessions. Reconcile the final live set with explicitly retained state and compare peaks against host measurements. A successful short answer cannot certify a long session or diagnose a renderer exit.

## Reproduce

Run `node tools/audit-lifetime.mjs "$build" "$log"` with Binaryen’s `wasm-dis` on PATH, the patched wllama build, local release shards and combined output from `tools/check-qwen.mjs`. This checks file extents and reported capacities. The numerical test and the [staged UI sample](chat-execution.json) use supplied weights.

Run `node tools/check-replacement.mjs "$build"` for the isolated disjoint-selection and hit probe.

Run `node tools/check-chat.mjs "$build" "$profile" https://afflom.github.io/vtensor-harness/` with a dedicated, closed Chromium profile populated through the app. It checks the release link, local readiness, two visible answers, reuse from the context gauge and return to Send. A missing cache fails the test. It never injects model files or starts a download.
