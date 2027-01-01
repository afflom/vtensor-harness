# Browser operand ownership

The [browser worker](../../tools/pins/lower.mjs) embeds the WebAssembly program built by the [shared compiler](../obligations/compile.mjs). Its [binding](lifecycle.json) records the manifest, Rust and WASM identities, worker identity and measured linear memory. The original arithmetic WASM remains unchanged. The provider charges the additional 1,114,112 bytes of linear memory to the verification budget.

## Scope of a read

The [indexed compiler](../obligations/demand.mjs) projects a gather onto ordered occurrences. Each occurrence of the same physical offer has an independent read obligation. The [browser binding](../../tools/pins/program.mjs) derives a shared outer borrow and its matching release. Publication identity includes the live offer, payload and representation. Reusing a pointer after retirement creates a different offer.

The [operand equations](../obligations/equations.json) ask whether any occurrence holds that offer. For this relation the entire preceding sequence can be represented by one fact, whether a hold exists. The guest evaluates that fact alongside the present occurrence. The prefix provides no permission, verification or dependency evidence for the new read. There is no limit on the number of occurrences imposed by this representation. The tests compare it with unsplit compiler programs across every evidence assignment for two and three occurrences.

The [worker](../../tools/pins/owner.mjs) takes a snapshot of the request coordinates before asynchronous transport. It resolves only the current selection. Acquiring and recording a physical hold is synchronous on the owning worker and never suspends between the two operations. The hold belongs to the enclosing numerical call. No occurrence can independently revoke it. Failure before numerical dispatch drains acquired holds on unwind. After dispatch the worker joins numerical reads before recycling their memory. Aborting a conversation withdraws delivery without prematurely reclaiming its operands.

Fixed frames transfer ownership by detaching the incoming buffer after verification. Routed inputs and mutable KV cells use the same placement pool. Releasing an occupied interval requires its current offer. Descriptors must lie outside every reserved region, including state and unrelated allocations. A signed-rank writer owns a separate destination until the numerical join and full-row witness. An incomplete destination is retired while its encoded input remains available.

This contract applies within one inference worker. Independent tabs have separate heaps. The experiment does not demonstrate shared arithmetic across simultaneous conversations.

## Physical ownership during transport

The [placement transaction](../../tools/pins/ingress.mjs) charges one pinned destination per distinct missing payload before starting the expert reads. A resident offer needs no new destination. While a group is waiting for I/O, the pool counts its unpublished destinations against competing claims and capacity changes.

Each completed read checks the coordinate and either verifies its bytes or resolves an existing proof for that exact immutable source generation and interval. The worker reacquires the current heap view and copies those bytes into the reserved destination. Only the placement record survives the callback. This removes the need to hold the whole group's temporary byte arrays until the last read finishes. Browser I/O buffers and garbage collection still contribute to actual memory use. The provider continues to reserve capacity for the full set of in-flight reads.

All issued reads settle before the worker exposes any numerical pointer. A rejected read releases the unpublished reservations. A successful group commits the same offers in coordinate order, irrespective of completion order. Retirement keeps the generation's proof and source coordinate without retaining a separate Blob handle for each verified leaf.

The [OpenTelemetry counters](../../tools/pins/telemetry.mjs) reconcile reserved bytes with committed plus abandoned bytes. Placed bytes count copies, including any later abandoned. Early bytes are committed expert bytes copied before the join. The placement timer for these copies lies inside materialization time. Adding the two measurements would double count work.

## Evidence

All nine [local Chromium cases](lifecycle.json) matched the previous scores, usage and view derivations. The 48-position case recorded 11,835 acquisitions, 11,731 physical pins and 104 additional uses of shared pins. All 11,731 drained. Exact replay acquired zero. Byte counters report cumulative ownership events. They cannot establish peak memory or disk traffic.

In the [withdrawal check](withdraw.json), aborting one active and one queued request left no outstanding pins. The surviving request evaluated the uncached prompt, reused the 976 resident operand views without new preparation and matched the reference scores.

The [paired comparison](comparison.md) reports every fresh trial in both starting orders. The release verifier rebuilds this table from [the raw observations](pairs.json) and checks every result against its reference scores, input usage and executable identities.

The owner serializes changes to the lease table. Applying this reduction to workers with independent release points would require additional synchronization and a separate completion record for each consumer.

[Regression tests](../../test/browser-pins.test.mjs) check corresponding multi-use compiler decisions, cancelled transfers, stale leases, detached frames, aliased data, overlapping descriptors, capacity and incomplete rank publication. Run `node --test test/browser-pins.test.mjs test/delivery.test.mjs` with Rust's wasm32-unknown-unknown target and the original Git objects installed. Use `bash tools/pins/reproduce.sh "$prepared_tree" "$new_directory"` to regenerate the browser in a disposable checkout. The [Prism receipt](equivalence.json) commits to the build, lifecycle, withdrawal, comparison and deployment evidence.
