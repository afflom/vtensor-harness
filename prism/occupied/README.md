# Browser reduction support

**Keep the released browser module.** The [selector](decision.json) checks every endpoint in both launch orders and on the combined observations. No individual kernel timing can authorize delivery.

## What can be omitted

The [support compiler](../obligations/occupied.mjs) derives the group from the [exact product domain](../subwords/README.md). Each group contains 8 signed 64-bit cells. Each cell contributes at its original offset, a multiple of 8 bits. The [browser lowering](../../tools/occupied/lower.mjs) pairs cells in SIMD128 and takes the bitwise union of their representations. A zero union implies every contribution in this group is exactly zero. A nonzero union says only that some cell is nonzero. Cancellation between different shifts still takes the complete original path.

The test is local to the current chunk. Each group already contains the admitted products. A skipped merge leaves the previous bin untouched. Every carry, validation, ordered row update, narrowing, rounding and rejection remains in place. The same reduction consumes prepared operands and evolving state. No state-dependent result is inferred from another transition.

## Arithmetic observed during actual requests

The [separate observer](../../tools/occupied/meter.mjs) counts all exact reductions using the instrumented program. It samples the cumulative counters at completion on a fresh process. The [receipt](exposure.json) binds the module, matching scores or text and the [counts](demand.json). No clock from this instrumented build enters the release comparison. The counts describe source operations. The number of CPU instructions depends on the browser compiler.

| Task | Scalar products | Merge groups | Active groups | Original merge terms | Omitted terms | Remaining zero terms |
|---|---:|---:|---:|---:|---:|---:|
| prefill | 1,511,373,600 | 94,460,160 | 11,710,242 | 755,681,280 | 661,999,344 | 58,111,421 |
| stream | 2,741,551,200 | 171,344,640 | 21,340,521 | 1,370,757,120 | 1,200,032,952 | 105,825,313 |

The support test itself reads the cells, and the program still multiplies the input factors. The direct short reduction contributes scalar products but has no merge. The remaining zero terms share an active group with at least one nonzero cell. A finer partition may have a larger decision cost.

## Numerical agreement

The [edge checks](edges.json) compared 76,223 cases covering all finite input exponent pairs, cancellation, subnormal results and chunk boundaries. The [rejection checks](rejection.json) compared state and outputs after 216 failures. The [linked check](linked.json) matched the scratch requirement, state and output bytes across 72 cases on private exports from the two actual modules. The delta function contains 3 static SIMD any-true sites in the candidate. The modules contain 10,163,613 and 10,153,851 bytes respectively.

| Isolated row trials | Paired observations | Total control (ms) | Total candidate (ms) |
|---|---:|---:|---:|
| Projection | 24 | 554.424 | 528.114 |
| Replay | 24 | 302.602 | 290.908 |

The [isolated WASM runs](rows.csv) use deterministic inputs. Each row records width, gate count, projection, repetitions, reverse order, control nanoseconds and candidate nanoseconds.

## Fresh browser launches

The [Console protocol](protocol.json) binds the [verified model](delivery.json), the released worker, both module digests and the launch order. Chromium executed the public fixtures with the normal volume loader. These times cover the worker outside the chat UI. The [result](equivalence.json) checks the fresh scores, response, usage, lifecycle, damaged transfer and incomplete image.

| Order | Task | Endpoint | Control (s) | Candidate (s) |
|---|---|---|---:|---:|
| forward | prefill | elapsedMs | 31.204 | 17.534 |
| forward | prefill | wallMs | 44.540 | 30.158 |
| forward | stream | elapsedMs | 41.755 | 45.575 |
| forward | stream | wallMs | 54.899 | 61.261 |
| forward | stream | firstMs | 28.307 | 30.434 |
| forward | stream | afterFirstMs | 13.448 | 15.142 |
| reverse | prefill | elapsedMs | 20.924 | 19.458 |
| reverse | prefill | wallMs | 33.767 | 32.480 |
| reverse | stream | elapsedMs | 46.957 | 55.050 |
| reverse | stream | wallMs | 60.272 | 70.201 |
| reverse | stream | firstMs | 30.172 | 38.685 |
| reverse | stream | afterFirstMs | 16.785 | 16.365 |
| combined | prefill | elapsedMs | 26.064 | 18.496 |
| combined | prefill | wallMs | 39.153 | 31.319 |
| combined | stream | elapsedMs | 44.356 | 50.313 |
| combined | stream | wallMs | 57.586 | 65.731 |
| combined | stream | firstMs | 29.240 | 34.559 |
| combined | stream | afterFirstMs | 15.117 | 15.753 |

| Order | Task | Arm | Reader bytes | Routed MACs | Runtime peak bytes | Retired bytes | Transport wait (s) |
|---|---|---|---:|---:|---:|---:|---:|
| forward | prefill | candidate | 4,743,311,484 | 47,135,588,352 | 2,921,844,768 | 3,344,965,632 | 3.391 |
| forward | prefill | control | 4,743,311,484 | 47,135,588,352 | 2,921,844,752 | 3,344,965,632 | 7.541 |
| forward | stream | candidate | 7,903,187,474 | 85,714,796,544 | 2,921,974,672 | 6,854,739,898 | 9.106 |
| forward | stream | control | 7,759,188,498 | 85,714,796,544 | 2,921,974,592 | 6,449,610,960 | 7.845 |
| reverse | prefill | control | 4,743,311,484 | 47,135,588,352 | 2,921,844,744 | 3,344,965,632 | 3.870 |
| reverse | prefill | candidate | 4,743,311,484 | 47,135,588,352 | 2,921,844,776 | 3,344,965,632 | 3.505 |
| reverse | stream | control | 7,742,788,114 | 85,714,796,544 | 2,921,974,616 | 6,429,770,370 | 8.302 |
| reverse | stream | candidate | 7,942,853,138 | 85,714,796,544 | 2,921,974,640 | 6,900,705,098 | 10.896 |

Reader bytes include cache hits. Runtime peaks exclude the browser process and OS caches. Retirement is cumulative. Transport wait can include verification and other work. These observations cannot be added to elapsed time. Each order has one observation per arm and task. Host contention and placement can differ between runs.

## Streaming displacement

| Order | Arm | Distinct expert bytes | Repeated expert bytes | Other reader bytes | Peak pool bytes |
|---|---|---:|---:|---:|---:|
| forward | candidate | 6,190,891,008 | 1,633,845,248 | 78,451,218 | 1,368,935,696 |
| forward | control | 6,190,891,008 | 1,489,846,272 | 78,451,218 | 1,368,935,696 |
| reverse | control | 6,190,891,008 | 1,473,445,888 | 78,451,218 | 1,368,935,696 |
| reverse | candidate | 6,190,891,008 | 1,673,510,912 | 78,451,218 | 1,368,935,696 |

- In forward order, the candidate minus control difference was 143,998,976 repeated expert bytes and 405,128,938 retired bytes.
- In reverse order, the candidate minus control difference was 200,065,024 repeated expert bytes and 470,934,728 retired bytes.

These are logical reader and provider counters. The measurements do not isolate physical disk reads or establish that retirement caused the elapsed time difference. A placement comparison needs to control the ordered stream of demands and their overlap.

## Reproduce

Use the [prepared browser tree](../shell/README.md), the [offline bundle](../offline/README.md) and an empty scratch directory. The first two commands require Console access. The report replays the receipts locally.

~~~sh
bash tools/occupied/qualify.sh "$WLLAMA" "$BUNDLE/model" "$SCRATCH"
bash tools/occupied/diagnose.sh "$SCRATCH" "$BUNDLE/model"
node tools/occupied/report.mjs prism/occupied
~~~
