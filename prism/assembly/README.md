# Scheduling browser image assembly with fixed proofs

**Keep the existing Pages loader.** The [Prism Console receipt](equivalence.json) binds the evidence to `blake3:00233f79b96f53ccb502ce40293829a56b6d442687b6332407ff877624722931`. The [control](../package-source/README.md) and [candidate](../../tools/assembly/lower.mjs) use identical checkpoint data, loader commitments, numerical worker and WASM.

## What can run together

The package identifies 32,227 image ranges. Forming the entire logical checkpoint in one JavaScript call delays every fixed proof. The [compiler](../../prism/obligations/assembly.mjs) partitions the remaining range references over 69 independent proof dispatches. The provider’s existing verification capacity governs dispatch. After sending each fixed view, the page prepares its share of deferred references while the verification workers can run. The number of references apportions placement work. It does not predict the time to resolve a reference.

The [assembly journal](../../src/prism/assembly.mjs) uses the same fixed views for verification and publication. Each resolution has private state. References are ordered by logical offset, independent of reply order. Both successful verification and complete placement are required before exposing the snapshot to the loader. Deferred expert and embedding reads retain their original integrity checks. The native Blob input contract for cached shards remains unchanged.

## Fresh responses

Each launch uses a fresh Chromium process and the local image with 12 workers. It streams the [same question](../fresh-request.json) through the model runtime. The workload has 75 uncached prompt positions and 13 generated tokens. All outputs match the reference expression including its unwanted Markdown fence. This checks numerical continuity separately from strict instruction following.

All times below are seconds. The frame gap is the longest interval between animation callbacks from runtime import through the verification join, including the boundary intervals. It indicates responsiveness during preparation. It cannot establish when the UI painted an answer. The first text clock uses the streaming callback. Request clocks begin after activation. The columns including readiness add that interval once. Wall time covers process startup through teardown and excludes model download.

| Run | Arm | Frame gap | Mount + verify | Ready | First text | Ready + first | Request | Ready + request | Wall |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | control | 5.054 | 7.224 | 14.672 | 32.032 | 46.704 | 60.283 | 74.955 | 76.185 |
| 2 | candidate | 1.908 | 9.886 | 20.961 | 48.458 | 69.419 | 70.523 | 91.484 | 93.405 |
| 3 | candidate | 1.385 | 7.896 | 22.392 | 42.470 | 64.862 | 74.815 | 97.207 | 98.708 |
| 4 | control | 6.101 | 8.809 | 23.356 | 46.677 | 70.033 | 71.075 | 94.431 | 95.765 |
| 5 | candidate | 1.298 | 7.875 | 21.517 | 38.396 | 59.913 | 60.473 | 81.990 | 83.248 |
| 6 | control | 4.882 | 7.083 | 15.010 | 35.273 | 50.283 | 55.986 | 70.996 | 72.246 |
| 7 | control | 5.589 | 8.157 | 16.575 | 36.301 | 52.877 | 62.571 | 79.147 | 80.265 |
| 8 | candidate | 1.115 | 7.110 | 20.376 | 45.443 | 65.818 | 71.115 | 91.491 | 92.680 |

## Where readiness time went

The clocks below partition readiness. The candidate starts verification before finishing the ordered Blob, so the first column combines those activities. The next interval begins after the join and ends when the numerical loader starts. It includes page planning, weight preparation and any waits. These measurements cannot attribute it to one browser operation.

| Arm | Mount + verify s | Planning and preparation s | Loader s | Ready s |
| --- | --- | --- | --- | --- |
| control | 7.818 | 0.293 | 9.292 | 17.403 |
| candidate | 8.192 | 4.252 | 8.868 | 21.311 |

## Selection

The [first commitment](protocol.json) precedes the independent order reversal. [Desktop pricing](../../tools/column-domain/settle.mjs) evaluates completed launches. The [admission program](../../tools/column-domain/resolve.mjs) requires improvement without regression across the measured clocks. The table reports candidate minus control means in seconds. Each omission removes one adjacent pair from the pooled observations.

| Block | Frame gap | Ready | Ready + first | Ready + request | Wall |
| --- | --- | --- | --- | --- | --- |
| independent | -4.029 | 5.154 | 11.286 | 11.669 | 11.709 |
| combined | -3.980 | 3.908 | 10.029 | 10.661 | 10.895 |
| without-0 | -4.258 | 3.114 | 5.800 | 8.705 | 8.787 |
| without-1 | -3.734 | 5.532 | 15.096 | 13.289 | 13.546 |
| without-2 | -4.111 | 3.041 | 10.162 | 10.550 | 10.860 |
| without-3 | -3.815 | 3.944 | 9.058 | 10.100 | 10.389 |

## Physical accounting

The fixed checks cover 2,174,280,000 bytes. The numerical receiver reads 2,162,275,860 bytes before requests. Each request visits 81,744 routed columns and requires 85,714,796,544 logical routed multiply-accumulates. Reader bytes count local checkpoint calls. They cannot determine physical disk traffic. The provider peaks exclude browser-internal handles and JavaScript allocation. Wait time can overlap other work.

| Arm | Mean reader B | Mean transport wait s | Max transport B | Max runtime B |
| --- | --- | --- | --- | --- |
| control | 7,820,923,410 | 10.964 | 3,604,480 | 2,921,974,736 |
| candidate | 7,785,665,042 | 12.800 | 3,604,480 | 2,921,974,720 |

## Verification

The [prefill](prefill.json) and [lifecycle](lifecycle.json) cases check the original score and usage records. The [corrupted input](gap.json) and [changed transfer](damage.json) must fail. The [tests](../../test/browser-assembly.test.mjs) cover cancellation, interleaved ownership, reordered replies, incomplete ranges and failure before publication.

The [archived source identities](sources.json) reproduce the original timing commitment. After both timing blocks, a name collision in the damaged-transfer test prevented that negative case from starting. Its generated header map now has a distinct name. The change is confined to that case. The final receipt binds the corrected test, verifier, report and original evidence.

From the repository root run `node tools/assembly/report.mjs prism/assembly` to verify and reproduce this document. Run `bash tools/assembly/qualify.sh PREPARED_WLLAMA PACKAGE EMPTY_SCRATCH` with the pinned build tools, Chromium, local package and Console access to collect a new comparison.
