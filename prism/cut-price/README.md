# Can an observed browser request use its own measurements?

**Keep the published worker.** Prism selected `d6d344bd2e5e83c1b46cfd75622bcae0e5d3514cde97fbe41b96883d97911f19`. The [verified flow](equivalence.json) has address `blake3:1dbc41d096f293d94f99db81ee198cd5ef4d28ba77d087ff3b590007b6da3e43`.

## Evidence for a decision

The [Console emission](emission.json) supplies set difference for the [operand graph](../../tools/critical/lower.mjs). The [compiler](../../prism/obligations/cuts.mjs) derives the preparation steps whose inputs are already available. The browser can defer acquisition, acquire before the join, or also begin checking unresolved bytes on eligible ports. Verification and publication remain separate. No reader can acquire the new numerical view before every required proof settles and the old readers drain.

The [grant expression](../../tools/cut-price/grant.mjs) uses the shared Prism support compiler. An advance proof occupies a free proof port. The next projection also needs spare processor capacity and its own source grant. A new relationship, ordered column shape or effective concurrency changes the price scope. Observations stay with the provider. No synthetic inputs are executed.

| Candidate workload | Completed joins | Learning a missing price | Using measured prices |
| --- | --- | --- | --- |
| generation | 2,154 | 268 | 1,886 |
| prefill | 5,292 | 5,292 | 0 |

The last two columns partition completed joins across fresh launches. The planner samples the largest eligible advance set first. A fully priced decision requires a later matching demand after each eligible alternative has been measured. A missing price remains unknown. The counts do not identify the cause of every miss or establish that two different shapes cost the same.

The [Desktop proof compiler](../obligations/resolution.mjs) checks [latency](selection.json) separately from evidence that each active workload exercised a priced choice. The latter check was added after observing the first block. The unchanged two-clock test failed. Outstanding claims are latency, priced/prefill.

## Fresh browser costs

| Workload | Clock | Pairs | Control s | Candidate s | Change s |
| --- | --- | --- | --- | --- | --- |
| generation | elapsedMs | 4 | 13.277 | 13.926 | 0.649 |
| generation | wallMs | 4 | 22.523 | 23.605 | 1.082 |
| prefill | elapsedMs | 4 | 25.140 | 27.671 | 2.532 |
| prefill | wallMs | 4 | 34.907 | 38.084 | 3.178 |

| Workload | Worker | Reader B | First operand B | Re-read operand B | Logical routed MACs | Columns | Early proof jobs | Transport wait µs | Max transport B | Max runtime B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| generation | control | 1,479,478,534 | 1,459,101,696 | 12,574,720 | 8,053,063,680 | 7,680 | 0 | 2,981,120 | 3,604,480 | 2,921,500,996 |
| generation | candidate | 1,496,020,230 | 1,459,101,696 | 29,116,416 | 8,053,063,680 | 7,680 | 0 | 3,213,319 | 3,604,480 | 2,921,501,304 |
| prefill | control | 4,743,311,484 | 4,702,642,176 | 0 | 47,135,588,352 | 44,952 | 8,898 | 4,991,080 | 3,604,480 | 2,921,844,768 |
| prefill | candidate | 4,743,311,484 | 4,702,642,176 | 0 | 47,135,588,352 | 44,952 | 5,932 | 5,762,226 | 3,604,480 | 2,921,844,784 |

Each [generation](generation.json) and [prompt](prefill.json) launch used 12 workers, a fresh Chromium context and the local checkpoint. Timing includes the request alone and the entire launch separately. Each workload reverses worker order and runs in both workload orders. The [selection](selection.json) retains paired differences and sensitivity to omitting each pair. Load and file caches vary. Mean reader traffic measures API requests and includes row proof data alongside first and repeated operand reads. Peak provider accounting excludes browser internals. Transport waits overlap other work and cannot be added to elapsed time. Logical products do not count SIMD instructions.

The [lifecycle](lifecycle.json) checks scores, operand order, continuation and replay. The [withdrawal](withdraw.json) checks cancellation and survivor scores. On the separate [coding stream](stream.json), first content arrived after 45.918 s and the answer finished after 80.811 s following activation. The arithmetic WASM stayed identical. These fixtures exclude public discovery and download.

Reproduce with `bash tools/cut-price/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` from the measured checkout. The [verifier](../../tools/cut-price/verify.mjs) checks the worker selected for delivery against the site. Replay the archived comparison with `node --test test/browser-cut-price*.test.mjs`.
