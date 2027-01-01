# Browser operand ownership

The [browser worker](../../tools/pins/lower.mjs) embeds the WebAssembly program built by the [shared compiler](../obligations/compile.mjs). Its [binding](lifecycle.json) records the manifest, Rust and WASM identities, worker identity and measured linear memory. The original arithmetic WASM remains unchanged. The provider charges the additional 1,114,112 bytes of linear memory to the verification budget.

## Scope of a read

The [indexed compiler](../obligations/demand.mjs) projects a gather onto ordered occurrences. Each occurrence of the same physical offer has an independent read obligation. The [browser binding](../../tools/pins/program.mjs) derives a shared outer borrow and its matching release. Publication identity includes the live offer, payload and representation. Reusing a pointer after retirement creates a different offer.

The [operand equations](../obligations/equations.json) ask whether any occurrence holds that offer. For this relation the entire preceding sequence can be represented by one fact, whether a hold exists. The guest evaluates that fact alongside the present occurrence. The prefix provides no permission, verification or dependency evidence for the new read. There is no limit on the number of occurrences imposed by this representation. The tests compare it with unsplit compiler programs across every evidence assignment for two and three occurrences.

The [worker](../../tools/pins/owner.mjs) takes a snapshot of the request coordinates before asynchronous transport. It resolves only the current selection. Acquiring and recording a physical hold is synchronous on the owning worker and never suspends between the two operations. The hold belongs to the enclosing numerical call. No occurrence can independently revoke it. Failure before numerical dispatch drains acquired holds on unwind. After dispatch the worker joins numerical reads before recycling their memory. Aborting a conversation withdraws delivery without prematurely reclaiming its operands.

Fixed frames transfer ownership by detaching the incoming buffer after verification. Routed inputs and mutable KV cells use the same placement pool. Releasing an occupied interval requires its current offer. Descriptors must lie outside every reserved region, including state and unrelated allocations. A signed-rank writer owns a separate destination until the numerical join and full-row witness. An incomplete destination is retired while its encoded input remains available.

This contract applies within one inference worker. Independent tabs have separate heaps. The experiment does not demonstrate shared arithmetic across simultaneous conversations.

## Evidence

All nine [local Chromium cases](lifecycle.json) matched the previous scores, usage and view derivations. The 48-position case recorded 11,835 acquisitions, 11,731 physical pins and 104 additional uses of shared pins. All 11,731 drained. Exact replay acquired zero. Byte counters report cumulative ownership events. They cannot establish peak memory or disk traffic.

In the [withdrawal check](withdraw.json), aborting one active and one queued request left no outstanding pins. The surviving request evaluated the uncached prompt, reused the 976 resident operand views without new preparation and matched the reference scores.

| Fresh 48-position trial | Ready | Inference | Total |
| --- | ---: | ---: | ---: |
| Indexed first | 16.85 s | 43.75 s | 61.54 s |
| Previous second | 16.69 s | 42.49 s | 59.85 s |
| Previous first | 16.91 s | 53.12 s | 70.72 s |
| Indexed second | 20.25 s | 61.25 s | 82.56 s |

[Both orders](pairs.json) used 12 workers, 4,743,311,484 source bytes and 3,604,480 peak transport bytes. Mean inference took 52.50 s with indexed ownership and 47.80 s with the previous worker. Mean launch through delivery took 72.05 s with indexed ownership and 65.28 s with the previous worker. Two trials per worker under varying load give limited timing evidence. These measurements use local checkpoint files and exclude online discovery and download. The [control](control.json) references the exact previous release and its Console graph.

The owner serializes changes to the lease table. Applying this reduction to workers with independent release points would require additional synchronization and a separate completion record for each consumer.

[Regression tests](../../test/browser-pins.test.mjs) check corresponding multi-use compiler decisions, cancelled transfers, stale leases, detached frames, aliased data, overlapping descriptors, capacity and incomplete rank publication. Run `node --test test/browser-pins.test.mjs test/delivery.test.mjs` with Rust's wasm32-unknown-unknown target and the original Git objects installed. Use `bash tools/pins/reproduce.sh "$prepared_tree" "$new_directory"` to regenerate the browser in a disposable checkout. The [Prism receipt](equivalence.json) commits to the build, lifecycle, withdrawal, comparison and deployment evidence.
