# Independent reads on browser verification ports

The [operand graph](../../tools/critical/lower.mjs) associates an acquisition and an integrity check with each leaf. The publication barrier needs every verified leaf, authority for the consumer and release of the earlier numerical reader. Waiting for the earlier reader before opening a disclosed immutable leaf would add a dependency.

The [projection](../obligations/overlap.mjs) derives the independent leaf axis with the Console program. The [compiler](../../tools/port-overlap/lower.mjs) distinguishes the transport reservation from the number of available verifiers. When a granted proof plan has more equal-stride leaves than idle ports, it assigns each unresolved leaf by ordinal modulo the granted width. The longest chain of checks has the smallest possible count for a fixed set of ports. Differences in read completion, contention and verification duration still affect elapsed time.

Each read consumes existing byte credit. Only its port checks the returned bytes. The check runs synchronously with a fresh payload state. The port owns every outstanding nonce until it receives the corresponding result or fails. A reply must match the port, nonce, source coordinate, length and expected content address. The original source generation and requested offsets must still match at the join. Withdrawal drains the issued promises. A stale message cannot satisfy a new lease. The ordered reduction and arithmetic module stay unchanged.

The OpenTelemetry counters `vtensor.proof.overlap_jobs` and `vtensor.proof.overlap_bytes` count requests assigned to a port that already holds an outstanding read. These requests are a subset of advance proofs. Adding them to the total would double count. The port ledger and browser objects consume memory outside the model's measured workspace. The counters do not measure physical disk concurrency.

## Verification

Run `node --test test/browser-overlap*.test.mjs` from the repository root. The tests exercise the generated worker, including concurrent acquisition, reversed completion, corruption, cancellation and reuse of the same coordinates under a new nonce. They also check the [confirmation commitment](protocol-graph.json), [dependency graph](graph.json) and [Console receipt](equivalence.json). The public checks reproduce the compiler, port and witness addresses. The original performance measurements stay local.

Run `bash tools/port-overlap/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` at this revision with the existing browser prerequisites to collect fresh evidence. The [confirmation procedure](../../tools/port-overlap/confirm.mjs) binds the first block before reversing the workload order. It requires independent and combined comparisons, including omission of each adjacent pair. The [pricing implementation](../../tools/column-domain/settle.mjs) uses Desktop's cost expression on entire launches. It keeps request and launch times separate from storage traffic, logical operations and peak occupancy. A workload that never issued overlapping reads cannot establish acceleration from this mechanism.

## Decision

The candidate moved work from verification at demand to earlier verification on the selected prompt. The generation fixture issued no overlapping assignments. The independent and combined generation comparisons both missed the latency requirement. The site retains its existing worker. Those timings cannot attribute a generation slowdown to concurrent acquisition because that path was idle.
