# Browser operand ownership

The [browser worker](../../tools/pins/lower.mjs) embeds the WebAssembly program built by the [shared compiler](../obligations/compile.mjs). Its [binding](lifecycle.json) records the manifest, Rust and WASM identities, worker identity and measured linear memory. The original arithmetic WASM remains unchanged. The provider charges the additional 1,114,112 bytes of linear memory to the verification budget.

## One lookup for two consumers

The [observation compiler](../obligations/observation.mjs) merges equal, pure projections before combining the grants for their observed results. The [browser binding](../../tools/pins/dictionary.mjs) derives one producer. Installation needs the payload identity and confirmation needs the coordinate identity. Equal bytes at different offsets can share an installation while retaining distinct views. The generated expression runs in the browser worker. Opening a source precedes every read. Independent checks may overlap. Publication and release remain ordered effects.

The first request for a tensor passes the normal page checks. The page transfers its immutable Blob slice and a packed table of verified leaf identities. The [worker](../../tools/pins/resolve.mjs) checks table length, ownership and a seal over the table contents, model, shard, offset, stride and extent. The worker owns the fixed backing for that generation. Each selection resolves its addresses locally. Newly requested leaf bytes still require verification before publication. Retirement can free a weight without discarding its source proof.

The page retains its own admitted lookup. A [confirmation](../../tools/pins/receipts.mjs) references a grant within the current reader and the ordered coordinates of missing views. The page reconstructs the expected views independently and checks the worker's materialization, installation and accounting. Repeated demands for resident views use the existing lease protocol. Closing the worker ends its table ownership. This mechanism does not share process-local handles across tabs or restarts.

The verification budget reserves an additional 1,007,616 bytes from the catalog's actual digest lengths. The measured workload transferred 983,040 of them for 120 tensors. The remaining 24,576 bytes cover the deferred catalog entries. The reservation covers packed backing only. A Blob handle does not authorize charging its entire logical extent as resident weight bytes. Selected payloads still compete for the shared pool.

In the nine-case run, the first request opened the tables. The continuation, generation and 48-position cases then resolved 120, 687 and 1,443 new selections respectively without another dictionary transfer. In the separate fresh-worker comparison each run includes table acquisition. The [trial driver](../../tools/pins/trial.mjs) counts actual page replies at the worker boundary for both builds. The verifier reconciles worker counters with messages, bytes and score evidence.

## Parallel verification of new leaves

The [earlier experiment](../attest/README.md) assigned Blob reads to helper workers. Here the gather owner reserves each distinct missing payload and performs all file reads. Only a first encounter with an immutable source interval requires a digest check. The [dispatcher](../../tools/pins/lanes.mjs) lends a completed buffer to an idle verifier while other checks are outstanding. The owner processes the last arrival or an arrival for which all other admitted lanes are busy. Distinct ports that resolve to one materialization cause one verification. A previously verified restoration bypasses hashing.

The team width is the smaller of the host's admitted numerical worker count and the checkpoint's routing width. It includes the owner. Each additional verifier gets one private instance of the [same SIMD program](../../src/prism/payload.mjs). With twelve numerical workers and a routing width of eight, the provider budgets seven additional linear memories of 131,072 bytes each. The browser creates instances on demand and retains them for the worker lifetime. Browser thread stacks, engine memory and any internal copies remain outside this linear-memory measurement.

Each helper accepts one outstanding loan. A successful return must match that port's obligation ID, exact buffer extent and expected payload digest. The sender relinquishes the buffer on each transfer. Verification still copies stripes into WASM scratch and the owner copies the verified bytes into their reserved destination. A malformed return or worker error rejects pending loans. The ordered join drains the group before releasing reservations. The host never retries a rejected check through a different path.

The [counters](../../tools/pins/telemetry.mjs) distinguish new instances, checks, loans, returns and bytes transferred each way. Summed hash durations can overlap. The estimate for restoring a witnessed leaf uses elapsed time through the last read plus subsequent placement time. It avoids subtracting parallel hash durations from elapsed materialization time.

In the 48-position lifecycle case, 9,692 expert reads required 8,733 fresh checks. Helpers returned all 7,293 transferred buffers. The remaining 959 reads reused prior verification. The separate fresh-worker trials include initialization and have no earlier conversation proofs.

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

The first attempt at the lifecycle test ended with Chromium reporting `NotReadableError` during prefill. Disk space was low and the cause was not established. The full lifecycle, cancellation check and paired trials then completed with disposable browser profiles under a RAM-backed temporary directory. The failed attempt supplied no timing sample. Fresh trials used the same local files and excluded hosted model discovery. Host load and free memory snapshots accompany the raw results.

The [paired comparison](comparison.md) reports every fresh trial in both starting orders. The release verifier authenticates the control's measured worker and streams the previous deployment files from the named Git revision through the recorded hash function. It checks the historical delivery and lifecycle bindings against the same Prism receipt. It rebuilds this table from [the raw observations](pairs.json) and checks every result against its reference scores, input usage and executable identities.

The owner serializes changes to the lease table. Applying this reduction to workers with independent release points would require additional synchronization and a separate completion record for each consumer.

[Regression tests](../../test/browser-pins.test.mjs) check corresponding multi-use compiler decisions, cancelled transfers, stale leases, detached frames, aliased data, overlapping descriptors, capacity and incomplete rank publication. Run `node --test test/browser-pins.test.mjs test/delivery.test.mjs` with Rust's wasm32-unknown-unknown target and the original Git objects installed. Use `bash tools/pins/reproduce.sh "$prepared_tree" "$new_directory"` to regenerate the browser in a disposable checkout. The [Prism receipt](equivalence.json) commits to the build, lifecycle, withdrawal, comparison and deployment evidence.
