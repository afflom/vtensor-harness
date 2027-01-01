# Lending shared coefficients in the browser

**Retain the existing browser image.** Prism selected `ef8cf573bb948537e394ab0641b3969cc33dbd39f7ded6338c418f9df3dee9c9`. Unmet comparisons include independent / generation / elapsedMs, independent / generation / wallMs, combined / generation / elapsedMs, combined / generation / wallMs. The [Console receipt](equivalence.json) binds the decision to `blake3:7dfd98fcbd7ee40ef66941f2bac8556a0a29fafb38faaedf74bbf3285911adcf`.

## Request latency

Each Chromium launch uses the real local checkpoint, 12 workers and a fresh context. The prompt trial covers 48 uncached positions and one generated token. The generation trial uses one uncached position and eight generated tokens. Both image orders run in each block. The [first commitment](protocol.json) precedes a reversal of workload order. The same [Desktop pricing expression](../../tools/column-domain/settle.mjs) and [admission dependencies](../../tools/column-domain/resolve.mjs) apply to each block. Promotion requires an improvement and no regressions in both the independent and combined comparisons.

| Stage | Task | Clock | Pairs | Release s | Candidate s |
| --- | --- | --- | --- | --- | --- |
| initial | prefill | elapsedMs | 2 | 32.062 | 32.154 |
| initial | prefill | wallMs | 2 | 44.564 | 44.770 |
| initial | generation | elapsedMs | 2 | 18.440 | 17.666 |
| initial | generation | wallMs | 2 | 30.479 | 29.077 |
| independent | prefill | elapsedMs | 2 | 37.468 | 27.604 |
| independent | prefill | wallMs | 2 | 50.884 | 40.642 |
| independent | generation | elapsedMs | 2 | 17.453 | 23.555 |
| independent | generation | wallMs | 2 | 27.176 | 35.366 |
| combined | prefill | elapsedMs | 4 | 34.765 | 29.879 |
| combined | prefill | wallMs | 4 | 47.724 | 42.706 |
| combined | generation | elapsedMs | 4 | 17.947 | 20.611 |
| combined | generation | wallMs | 4 | 28.828 | 32.222 |

Elapsed time covers inference. Wall time includes startup and teardown. Intervals below retain every run. Host pressure includes other processes and can overlap inference and other stalls. The experiment excludes downloading the public checkpoint and rendering UI.

| Task | Image | Min inference s | Max inference s | Mean CPU pressure µs | Mean memory pressure µs | Mean I/O pressure µs |
| --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 30.913 | 38.327 | 14,923,139 | 1,158,529 | 1,058,773 |
| prefill | candidate | 25.051 | 35.251 | 10,584,859 | 651,569 | 1,028,535 |
| generation | control | 15.794 | 19.970 | 4,525,110 | 489,998 | 242,121 |
| generation | candidate | 17.661 | 28.774 | 5,184,156 | 2,210,269 | 405,373 |

The [serialized reader](../../tools/leaf-join/observe.mjs) measures intervals through each final payload arrival. The remaining inference time includes calculation and other waits. Reading, digest computation and preparation can overlap. Their durations cannot be added to the elapsed intervals.

| Task | Image | Ready s | Through payloads s | Remaining inference s | Other launch s |
| --- | --- | --- | --- | --- | --- |
| prefill | control | 11.915 | 7.122 | 27.643 | 1.044 |
| prefill | candidate | 11.484 | 6.123 | 23.755 | 1.343 |
| generation | control | 9.906 | 3.849 | 14.098 | 0.975 |
| generation | candidate | 10.506 | 4.827 | 15.784 | 1.105 |

## Work, occupancy and ownership

Means across launches are rounded to the nearest unit. Peak columns take the largest observation. Reader traffic counts logical checkpoint bytes. Repeated bytes refer to the same request. Transport wait is already inside elapsed time. Runtime peaks exclude unmanaged browser allocations.

| Task | Image | Logical MACs | Reader B | Repeated B | Transport wait µs | Peak transport B | Peak runtime B |
| --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 47,135,588,352 | 4,743,311,484 | 0 | 7,121,820 | 3,604,480 | 2,921,844,792 |
| prefill | candidate | 47,135,588,352 | 4,743,311,484 | 0 | 6,123,263 | 3,604,480 | 2,921,845,208 |
| generation | control | 8,053,063,680 | 1,485,991,174 | 19,087,360 | 3,848,514 | 3,604,480 | 2,921,500,932 |
| generation | candidate | 8,053,063,680 | 1,494,502,662 | 27,598,848 | 4,826,898 | 3,604,480 | 2,921,501,232 |

| Task | Image | Prepared | Shared | Acquired | Early B | Advance proofs | Demand proofs | Proof returns B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 11,731 | 104 | 11,835 | 4,702,642,176 | 8,898 | 833 | 0 |
| prefill | candidate | 11,731 | 104 | 11,835 | 4,702,642,176 | 8,898 | 833 | 0 |
| generation | control | 3,609 | 0 | 7,808 | 1,478,189,056 | 0 | 2,611 | 0 |
| generation | candidate | 3,629 | 0 | 7,808 | 1,486,700,544 | 0 | 2,360 | 0 |

| Task | Image | First expert read B | Repeat resident B | Repeat read B | Repeat verification B |
| --- | --- | --- | --- | --- | --- |
| prefill | control | 4,702,642,176 | 0 | 0 | 0 |
| prefill | candidate | 4,702,642,176 | 0 | 0 | 0 |
| generation | control | 1,459,101,696 | 1,780,785,152 | 19,087,360 | 0 |
| generation | candidate | 1,459,101,696 | 1,772,273,664 | 27,598,848 | 0 |

## Physical lifetime

Prism derives a [borrow](../../prism/obligations/loan.mjs) when a prepared value comes entirely from immutable input, stays local to one traversal and ends with the last use in that traversal. The [browser binding](../../tools/loan/lower.mjs) retains the checked read at its original block coordinate. The read-only borrow covers the whole column loop, including the final partial strip. The integer terms, scale, ordered reduction, single-column path and publication boundary retain their definitions.

| Entry | Control stack B | Candidate stack B | Control copies | Candidate copies |
| --- | --- | --- | --- | --- |
| prism_compact_xxs | 1104 | 704 | 1 | 0 |
| prism_compact_s | 1104 | 704 | 1 | 0 |

A separate [instrumented copy](witness.json) of the control counted 363,331,584 bytes copied by these two entries across 231 checkpoint fixtures. Each completed copy transferred 384 bytes. The timed modules contain no witness instrumentation. The [linked candidate](compact.wat) writes the finite groups directly and has no additional bulk initialization. The original array constructor still produced a copy when borrowed. Filling a separate array first also added a clear. The compiler checks for both effects. Vector loads, stores and activation-dependent products remain. The frame sizes measure private WASM stack requirements per call. They cannot establish physical DRAM traffic or JIT spill volume.

| Fixture | Cases | Candidate faster | Control ms | Candidate ms |
| --- | --- | --- | --- | --- |
| single | 3 | 0 | 2.197 | 2.700 |
| shared | 228 | 123 | 1294.470 | 1283.384 |

Each case uses a checkpoint leaf at one column count. The last two columns sum the two-pass mean execution times for each case. The fixture distribution differs from a real request. Only the complete launches govern promotion.

## Disclosed work

| Task | Phase | Shared blocks | Shared products | Control copy B at this demand |
| --- | --- | --- | --- | --- |
| prefill | compact | 25,076,698 | 36,188,364,800 | 9,629,452,032 |
| prefill | calibration | 11,212 | 38,368,768 | 4,305,408 |
| generation | compact | 0 | 0 | 0 |
| generation | calibration | 0 | 0 | 0 |

The separate diagnostic counts the candidate’s visits by width. The last column estimates the original copy volume over those same visits. It is a conditional volume estimate. The running provider can choose different representations across launches. Calibration exercises the compact representation independently from ordinary dispatch. The logical checkpoint demand is unchanged by the local borrow.

## Correctness and reproduction

The linked modules matched 9,225,216 output positions by bits against the ordered reference. For each of single and shared execution, 190,464 finite scale cases matched and 12 representative nonfinite cases trapped before publication.

Run `node tools/loan/report.mjs prism/loan` to verify the receipts and regenerate this comparison. The complete experiment uses `bash tools/loan/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` with the pinned compiler environment, checkpoint, Chromium dependencies, host pressure counters and Prism Console access.
