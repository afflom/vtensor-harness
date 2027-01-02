# Sharing IQ3 groups across browser activation columns

**Retain the existing browser image.** Prism selected `ef8cf573bb948537e394ab0641b3969cc33dbd39f7ded6338c418f9df3dee9c9`. Unmet comparisons include independent / generation / elapsedMs, independent / generation / wallMs. The [Console receipt](equivalence.json) binds the decision to `blake3:2a60b63198679cef765023298df9a921866e013dafacbdc5f6d9f8dc8dcd9543`.

## Column and group order

Both schedules prepare each signed coefficient group once per block visit. The control first stores all groups, then consumes them column by column. The [browser compiler](../../tools/interchange/lower.mjs) can instead keep one group live, apply it to all columns and advance each private integer sum. It retains the checked block read, per-column SIMD expressions, horizontal reduction, scales, float order and publication checks.

The [typed relation](../../prism/obligations/interchange.mjs) compares live coefficient and partial-sum payloads. One group occupies 48 B. A column sum occupies 16 B. At 20 columns this totals 368 B. At 21 it totals 384 B, compared with 384 B for the groups together. Equal or larger footprints retain the complete group array. No column is dropped or split to force this choice. One column keeps its existing direct expression.

The live data comparison excludes stack reservation, loop overhead and access order. Only measured end-to-end outcomes authorize delivery.

## Request latency

Each Chromium launch uses the real local checkpoint, 12 workers and a fresh context. The prompt trial covers 48 uncached positions and one generated token. The generation trial uses one uncached position and eight generated tokens. Both image orders run in each block. The [first commitment](protocol.json) precedes a reversal of workload order. The same [Desktop pricing expression](../../tools/column-domain/settle.mjs) and [admission dependencies](../../tools/column-domain/resolve.mjs) apply to each block. Promotion requires an improvement and no regressions in both the independent and combined comparisons.

| Stage | Task | Clock | Pairs | Release s | Candidate s |
| --- | --- | --- | --- | --- | --- |
| initial | prefill | elapsedMs | 2 | 20.420 | 20.180 |
| initial | prefill | wallMs | 2 | 29.043 | 28.442 |
| initial | generation | elapsedMs | 2 | 12.520 | 11.038 |
| initial | generation | wallMs | 2 | 21.036 | 19.343 |
| independent | prefill | elapsedMs | 2 | 44.818 | 29.665 |
| independent | prefill | wallMs | 2 | 58.289 | 39.272 |
| independent | generation | elapsedMs | 2 | 10.622 | 11.314 |
| independent | generation | wallMs | 2 | 18.219 | 19.585 |
| combined | prefill | elapsedMs | 4 | 32.619 | 24.923 |
| combined | prefill | wallMs | 4 | 43.666 | 33.857 |
| combined | generation | elapsedMs | 4 | 11.571 | 11.176 |
| combined | generation | wallMs | 4 | 19.627 | 19.464 |

Elapsed time covers inference. Wall time includes startup and teardown. Intervals below retain every run. Host pressure includes other processes and can overlap inference and other stalls. The experiment excludes downloading the public checkpoint and rendering UI.

| Task | Image | Min inference s | Max inference s | Mean CPU pressure µs | Mean memory pressure µs | Mean I/O pressure µs |
| --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 19.897 | 69.424 | 7,963,026 | 68,802 | 317,351 |
| prefill | candidate | 19.212 | 39.758 | 4,923,009 | 94,143 | 638,050 |
| generation | control | 10.446 | 13.415 | 1,318,433 | 223,078 | 58,299 |
| generation | candidate | 11.002 | 11.553 | 1,194,671 | 1,696 | 72,524 |

The [serialized reader](../../tools/leaf-join/observe.mjs) measures intervals through each final payload arrival. The remaining inference time includes calculation and other waits. Reading, digest computation and preparation can overlap. Their durations cannot be added to the elapsed intervals.

| Task | Image | Ready s | Through payloads s | Remaining inference s | Other launch s |
| --- | --- | --- | --- | --- | --- |
| prefill | control | 10.189 | 5.197 | 27.422 | 0.858 |
| prefill | candidate | 7.927 | 4.660 | 20.263 | 1.007 |
| generation | control | 7.363 | 2.659 | 8.912 | 0.693 |
| generation | candidate | 7.449 | 2.522 | 8.654 | 0.839 |

## Sensitivity to host conditions

Each row below omits one adjacent pair and recomputes the remaining means. A negative difference favors the candidate. The release decision above retains every launch and independently checks the reversed block. No omitted-pair result controls admission.

| Task | Omitted pair | Inference difference ms | Wall difference ms |
| --- | --- | --- | --- |
| prefill | 1 | -9684.4 | -12466.6 |
| prefill | 2 | -10678.4 | -13290.8 |
| prefill | 3 | -10048.7 | -13006.3 |
| prefill | 4 | -372.4 | -473.1 |
| generation | 1 | -343.0 | -152.2 |
| generation | 2 | 277.3 | 845.3 |
| generation | 3 | -736.8 | -629.2 |
| generation | 4 | -778.6 | -716.7 |

## Work, occupancy and ownership

Means across launches are rounded to the nearest unit. Peak columns take the largest observation. Reader traffic counts logical checkpoint bytes. Repeated bytes refer to the same request. Transport wait is already inside elapsed time. Runtime peaks exclude unmanaged browser allocations.

| Task | Image | Logical MACs | Reader B | Repeated B | Transport wait µs | Peak transport B | Peak runtime B |
| --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 47,135,588,352 | 4,743,311,484 | 0 | 5,197,205 | 3,604,480 | 2,921,844,736 |
| prefill | candidate | 47,135,588,352 | 4,743,311,484 | 0 | 4,659,509 | 3,604,480 | 2,921,844,840 |
| generation | control | 8,053,063,680 | 1,485,217,030 | 18,313,216 | 2,659,255 | 3,604,480 | 2,921,500,984 |
| generation | candidate | 8,053,063,680 | 1,507,331,334 | 40,427,520 | 2,522,430 | 3,604,480 | 2,921,501,252 |

| Task | Image | Prepared | Shared | Acquired | Early B | Advance proofs | Demand proofs | Proof returns B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 11,731 | 104 | 11,835 | 4,702,642,176 | 8,898 | 833 | 0 |
| prefill | candidate | 11,731 | 104 | 11,835 | 4,702,642,176 | 8,898 | 833 | 0 |
| generation | control | 3,607 | 0 | 7,808 | 1,477,414,912 | 0 | 2,740 | 0 |
| generation | candidate | 3,661 | 0 | 7,808 | 1,499,529,216 | 0 | 2,695 | 0 |

| Task | Image | First expert read B | Repeat resident B | Repeat read B | Repeat verification B |
| --- | --- | --- | --- | --- | --- |
| prefill | control | 4,702,642,176 | 0 | 0 | 0 |
| prefill | candidate | 4,702,642,176 | 0 | 0 | 0 |
| generation | control | 1,459,101,696 | 1,781,559,296 | 18,313,216 | 0 |
| generation | candidate | 1,459,101,696 | 1,759,444,992 | 40,427,520 | 0 |

## Physical lifetime

The [linked functions](compact.wat) still contain the array path for large visits. The stack frame is charged for the linked function regardless of branch. Static copy sites and the volume of executed copies are separate observations.

| Entry | Control stack B | Candidate stack B | Control copies | Candidate copies |
| --- | --- | --- | --- | --- |
| prism_compact_xxs | 1104 | 1104 | 1 | 1 |
| prism_compact_s | 1104 | 1104 | 1 | 1 |

The [control](witness.json) and [candidate](target-witness.json) counters each witnessed 295,206,912 group dot instructions over 231 fixtures. The completed bulk copies inside the two compact entries moved 363,331,584 B and 273,678,336 B respectively. Timed runs contain no instrumentation. This counter excludes scalar loads and stores, private accumulators, JIT spills and cache behavior.

| Fixture | Cases | Candidate faster | Control ms | Candidate ms |
| --- | --- | --- | --- | --- |
| single | 3 | 1 | 2.979 | 2.844 |
| streamed | 57 | 56 | 102.931 | 92.362 |
| resident | 171 | 77 | 1142.944 | 1145.077 |

Each case uses a checkpoint leaf at one column count. The last two columns sum the two-pass mean execution times for each case. The fixture distribution differs from a real request. Only the complete launches govern promotion.

## Disclosed work

| Task | Phase | Shared blocks | Shared products | Streamed blocks | Streamed products | Remaining copy B | Avoided copy B |
| --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | compact | 23,888,066 | 35,324,690,432 | 22,858,752 | 28,270,200,320 | 395,256,576 | 8,777,760,768 |
| prefill | calibration | 11,212 | 38,368,768 | 9,040 | 22,487,040 | 834,048 | 3,471,360 |
| generation | compact | 0 | 0 | 0 | 0 | 0 | 0 |
| generation | calibration | 0 | 0 | 0 | 0 | 0 | 0 |

A separate diagnostic observes the candidate’s compact and calibration visits by width. The byte columns apply the linked copy law to these same visits. They estimate local array traffic only. Actual dispatches can change with measured execution costs. Verification, checkpoint reads and numerical products remain separate obligations.

## Correctness and reproduction

The linked modules matched 9,225,216 output positions by bits against the ordered reference. For each of single and shared execution, 190,464 finite scale cases matched and 12 representative nonfinite cases trapped before publication.

Run `node tools/interchange/report.mjs prism/interchange` to verify the receipts and regenerate this comparison. The complete experiment uses `bash tools/interchange/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` with the pinned compiler environment, checkpoint, Chromium dependencies, host pressure counters and Prism Console access.
