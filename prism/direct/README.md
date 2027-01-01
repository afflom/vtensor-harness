# Direct publication of verified browser operands

The [handoff measurements](../handoff/README.md) separated proof completion from delivery of a browser message. This qualification asks whether the consumer can use a verified destination without waiting for a message containing the operand.

## What the browser owns

The [indexed demand](../../tools/direct/definition.mjs) separates the identity of a leaf from the incidences consuming it. The leaf's source slice and an exclusive span authorize preparation. An exact selection, a successful proof and the previous reader drain authorize publication. The [compiler](../../tools/direct/lower.mjs) specializes the existing browser owner and proof lane together. The numerical WASM and its ordered reductions stay byte-identical to the control.

1. The existing route frontier discloses the next source coordinates. Resident leaves and duplicate identities need no second read. The owner can issue a write only with an available proof lane, transport credit and a [physical purchase](../../src/prism/placement.mjs) that fits alongside current readers and the control record. It cannot evict a pinned reader or wait for that reader to free space. A rejected purchase leaves the original read obligation outstanding. No failed proof is retried.
2. The [writer](../../tools/direct/port.mjs) reads the exact Blob slice, copies it into the unpublished destination and hashes the destination. It publishes the result with an atomic operation. The browser still allocates a source ArrayBuffer and copies its bytes once. A successful direct write removes the transfer of that buffer back to the owner and the owner's placement step. A transferred buffer previously changed ownership without necessarily copying physical bytes.
3. The owner checks the source generation and offsets. It observes ready writes immediately and awaits incomplete ones asynchronously. Only after the complete group succeeds can the [transaction](../../tools/direct/transaction.mjs) release the control reservations and admit the exact destination views. The existing descriptor then pins each operand until the numerical readers drain.
4. Each [receipt](../../tools/direct/shared.mjs) has its own shared backing with a status word and two service durations. The pool charges this payload from issuance through settlement. Dropping the receipt releases its logical allocation. Actual garbage collection, browser object overhead and operating-system caching are outside these counters. The receipt is separate from the WASM heap. Reusing a destination cannot reactivate an earlier receipt.
5. A route change revokes the writer and joins it before discarding the grant. A digest mismatch prevents the group from publishing. Unexpected worker failure invalidates the owner. A possibly live writer's span stays charged and inaccessible until provider teardown. An indefinitely stalled browser read can delay withdrawal. No timeout can prove the writer has stopped.

## Release decision

The [comparison](selection.json) retains the deployed worker. Each workload used four fresh Chromium launches per worker, with alternating order within each group of four. The launches used local checkpoint files, excluding remote discovery and first download. Inference starts at readiness. Wall time includes startup and teardown.

| Mean seconds | Deployed inference | Candidate inference | Deployed wall | Candidate wall |
|---|---:|---:|---:|---:|
| [48 input positions](prefill.json) | 25.485 | 24.042 | 33.924 | 32.378 |
| [Eight generated tokens](generation.json) | 10.982 | 11.398 | 18.247 | 19.147 |

No generation run issued a direct write. Both generation clocks regressed. Omitting the first pair reverses the inference difference. The measurements cannot attribute the change to the direct writer. All observations count toward the release decision.

## What changed during prompt evaluation

Every [fresh prompt](prefill.json) used 48 input positions. The reader served 4,743,311,484 bytes per run in both images. Of these, 4,702,654,128 bytes were placed as operands. The candidate placed 3,781,410,816 bytes per run through 8,898 direct writes. The control transferred buffers of the same combined length back from its proof workers. This is a change in ownership traffic. It saves no checkpoint reads.

Of 35,592 direct writes, 32,670 were complete on first observation. Mean time inside the group join was 0.343 seconds. That interval falls inside the measured transport wait, which decreased from 4.452 to 3.231 seconds and improved in all four pairs. Summed placement service increased from 1.189 to 1.444 seconds. Worker service overlaps numerical dispatch and other readers.

The route disclosed 11,067 products across 44,952 activation columns per run. The 11,604,590,592 coefficient positions induced 47,135,588,352 routed multiply-accumulates in both workers. One proof can support multiple consumers. Each distinct activation still requires its own ordered arithmetic.

Peak accounted runtime bytes were 2,921,600,392 for the control and 2,921,619,968 for the candidate. Peak transport occupancy remained 3,604,480 bytes. These peaks can overlap. The 177,960 bytes of cumulative receipt allocations per prompt are a separate measure.

The candidate won two of four prompt pairs. Omitting the largest gain changes the inference difference to a 0.110 second disadvantage. Additional independent trials would be required to establish a repeatable latency improvement.

## Delivery and remaining work

[Continuation](lifecycle.json) reused the initial and extended prefixes with zero additional source bytes on exact replay. The [cancellation test](withdraw.json) confirmed the surviving request produced its reference scores. The numerical comparisons cover the returned tokens and recorded top scores only.

A separate uncached [stream](stream.json) took 31.92 seconds to first content and 45.30 seconds to finish. It read 7,754,379,794 bytes for 75 input positions and 13 generated tokens. The Python lambda computes the requested result. The surrounding Markdown fences violate the bare-expression request. This run checks delivery and exposes that format failure. It has no paired latency control.

Further optimization should separate proof readiness from publication across the entire group. The current barrier waits for all direct writers before reserving and verifying the remaining leaves. Independent outstanding work could start earlier where the allocator proves disjointness and simultaneous capacity. Keep publication atomic and measure the whole descriptor interval. The generation runs had no direct writes, so their next comparison needs to expose the costs of sibling reads, resident misses and numerical work separately.

## Reproduce

Use the prepared browser source tree, Chromium and checkpoint shards required for the [control](../joins/README.md). The tests cover both completion orders, cancellation, insufficient simultaneous capacity, physical address reuse, grouped failure, peer termination, out-of-range writes and the exact embedded proof worker.

```sh
node --test test/browser-direct*.test.mjs
node tools/direct/verify.mjs prism/direct
work=$(mktemp -d)
bash tools/direct/qualify.sh "$WLLAMA_ROOT" "$work"
```

The [qualification script](../../tools/direct/qualify.sh) reconstructs the control, compiles the candidate and retains the raw measurements in the scratch tree. Packaging requires the existing [release decision](../../tools/joins/promote.mjs) across both workloads and both clocks. The [Console receipt](equivalence.json) binds the graph and evidence. Chromium provides the timing and numerical observations.
