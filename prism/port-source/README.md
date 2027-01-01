# When does a browser source binding save time?

The [deployed worker](../settle/README.md) sends an immutable Blob handle with each peer read. The [indexed lowering](../../tools/port-source/lower.mjs) separates that handle from each request for a byte range. A binding depends on the port and its current source generation. The ordered view, proof and result additionally depend on the individual request. No numerical instruction or checkpoint content changes.

The experiment keeps the deployed worker. The candidate substantially reduced handle sends on the prompt and **increased** elapsed time on both prompt clocks.

## Port lifetime

Each proof port is exclusive. A validated reply establishes the binding for that source on that port. The owner may omit the handle on the next request only for the identical immutable Blob object. Each request still has a fresh nonce, exact coordinate, stride, digest and transfer. The owner checks both the binding generation and the request. A new Blob starts a new generation even for identical bytes. This also applies on returning to A after B. A failed proof cannot be retried or republished. Termination clears the owner binding and stops its worker. The worker keeps the current source until replacement or termination, including idle time. The provider already owns the source in its catalog. Browser handle memory and file caching are outside the runtime byte counters.

## Paired launches

Each mean covers four fresh Chromium launches per image on the same host with local checkpoint files. The [driver](../../tools/port-source/measure.sh) reverses both workload and image order. The [selection](selection.json) includes all 16 launches, their adjacent differences and sensitivity to removing any one pair. The two clocks are compared separately for each workload. Neither replay nor the extra diagnostic launch can select the executable.

| Workload | Control inference | Candidate inference | Control whole launch | Candidate whole launch |
| --- | ---: | ---: | ---: | ---: |
| [48 input positions](prefill.json) | 23.25 s | 25.92 s | 31.99 s | 34.78 s |
| [Eight generated tokens](generation.json) | 14.32 s | 11.67 s | 23.32 s | 20.07 s |

Each fresh prompt exercised 8,891 joins across 9,731 peer jobs. Only 840 messages needed a source handle. All 9,731 jobs still returned their verified byte ranges. Each image read 4,743,311,484 bytes including proof data, used 3,604,480 bytes of peak transport and executed 47,135,588,352 routed multiply-accumulates across 44,952 columns. Peak accounted runtime bytes were 2,921,600,296 on control and 2,921,600,376 on candidate. The figures describe logical checkpoint traffic and runtime accounting. Physical disk reads and total process memory were not measured.

None of the four candidate generation launches joined a binding. Their lower mean cannot establish a benefit from source reuse. The [comparison](../../tools/port-source/observe.mjs) records exposure to the optimization separately from the release verdict. Load and free memory snapshots accompany each launch. Variance and contention limit causal inference.

## Where the owner waited

The [diagnostic](history.json) runs separately. It tracks the last use of an identical source on each port with weak keys. It distinguishes the first binding, consecutive uses and returns across intervening sources. Every completed gather identifies its last accepted leaf. The [clock partition](../../tools/port-source/check.mjs) covers execution once, using only owner timestamps.

| Disjoint owner interval | Prompt | Generation |
| --- | ---: | ---: |
| Outside expert preparation and publication | 20.373 s | 8.149 s |
| Issuing advance work | 1.329 s | 0.208 s |
| Other publication work | 1.438 s | 0.722 s |
| Dispatched through penultimate acceptance | 10.950 s | 2.808 s |
| Last outstanding leaf | 0.927 s | 0.512 s |

In this generation probe 840 first bindings, 1,984 returns across other sources and two consecutive uses accounted for 2,826 peer reads. Sending the 1,984 returning handles occupied 26.805 ms of owner time. Returning sources settled last in 587 groups with 344.890 ms between penultimate and final acceptance. This includes the underlying read, verification, scheduling and delivery. The posting intervals are nested and cannot be added to the table. A handle dictionary would still owe the bytes and proofs. These observations do not price a larger dictionary or establish its admissibility.

The largest part of the leaf interval in both probes preceded the final dependency. Price the entire interval from disclosure through publication alongside the concurrent numerical work before choosing how to materialize sources. The residual outside these phases includes other operations and synchronization. It cannot all be attributed to arithmetic.

## Reproduction

Run `bash tools/port-source/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` with the project toolchain and existing checkpoint. Run `node tools/port-source/verify.mjs prism/port-source` in a full checkout to check the source, recorded worker identities, numerical evidence, selected site and Prism Console receipt. [Lifecycle](lifecycle.json) checks include zero-read replay and an incremental continuation. [Withdrawal](withdraw.json) covers cancellation and an independent survivor. The [stream](stream.json) records worker content delivery before rendering. The local fixtures exclude public discovery and initial download.

The stream showed its first content at 28.36 seconds and ended at 41.93 seconds. It returned the reference lambda inside Markdown fences. The expression was correct, but the request specified a bare expression, so this is a formatting failure.
