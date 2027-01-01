# Signed ranks and activation order

**Retain the existing browser image.** Prism selected `ef8cf573bb948537e394ab0641b3969cc33dbd39f7ded6338c418f9df3dee9c9`. Unmet comparisons include combined / prefill / elapsedMs, combined / prefill / wallMs, combined / generation / elapsedMs, combined / generation / wallMs, combined / improvement. The [Console receipt](equivalence.json) binds the decision to `blake3:250f37b18868358c23d0748679cf29ee85c439d414bab64321c9536fe8b676ce`.

## Request latency

Each Chromium launch uses the real local checkpoint, 12 workers and a fresh context. The prompt trial covers 48 uncached positions and one generated token. The generation trial uses one uncached position and eight generated tokens. Both image orders run in each block. The [first commitment](protocol.json) precedes a reversal of workload order. The same [Desktop pricing expression](../../tools/column-domain/settle.mjs) and [admission dependencies](../../tools/column-domain/resolve.mjs) apply to each block. Promotion requires an improvement and no regressions in both the independent and combined comparisons.

| Stage | Task | Clock | Pairs | Release s | Candidate s |
| --- | --- | --- | --- | --- | --- |
| initial | prefill | elapsedMs | 2 | 21.859 | 25.840 |
| initial | prefill | wallMs | 2 | 30.973 | 35.284 |
| initial | generation | elapsedMs | 2 | 13.685 | 19.206 |
| initial | generation | wallMs | 2 | 22.278 | 28.529 |
| independent | prefill | elapsedMs | 2 | 20.697 | 19.520 |
| independent | prefill | wallMs | 2 | 29.449 | 28.161 |
| independent | generation | elapsedMs | 2 | 13.005 | 11.923 |
| independent | generation | wallMs | 2 | 21.021 | 19.971 |
| combined | prefill | elapsedMs | 4 | 21.278 | 22.680 |
| combined | prefill | wallMs | 4 | 30.211 | 31.723 |
| combined | generation | elapsedMs | 4 | 13.345 | 15.564 |
| combined | generation | wallMs | 4 | 21.650 | 24.250 |

Elapsed time covers inference. Wall time includes startup and teardown. Intervals below retain every run. Host pressure includes other processes and can overlap inference and other stalls. The experiment excludes downloading the public checkpoint and rendering UI.

| Task | Image | Min inference s | Max inference s | Mean CPU pressure µs | Mean memory pressure µs | Mean I/O pressure µs |
| --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 18.982 | 22.411 | 4,400,162 | 253,718 | 346,100 |
| prefill | candidate | 19.288 | 28.653 | 4,532,905 | 1,323,367 | 590,885 |
| generation | control | 12.301 | 14.498 | 1,841,755 | 7,142 | 92,253 |
| generation | candidate | 11.065 | 23.210 | 2,286,752 | 761,389 | 91,349 |

## Work, occupancy and ownership

Means across launches are rounded to the nearest unit. Peak columns take the largest observation. Reader traffic counts logical checkpoint bytes. Repeated bytes refer to the same request. Transport wait is already inside elapsed time. Runtime peaks exclude unmanaged browser allocations.

| Task | Image | Logical MACs | Reader B | Repeated B | Transport wait µs | Peak transport B | Peak runtime B |
| --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 47,135,588,352 | 4,743,311,484 | 0 | 3,883,455 | 3,604,480 | 2,921,844,752 |
| prefill | candidate | 47,135,588,352 | 4,743,311,484 | 0 | 5,505,294 | 3,604,480 | 2,921,844,728 |
| generation | control | 8,053,063,680 | 1,502,344,454 | 35,440,640 | 2,601,660 | 3,604,480 | 2,921,501,380 |
| generation | candidate | 8,053,063,680 | 1,505,406,214 | 38,502,400 | 3,118,743 | 3,604,480 | 2,921,501,176 |

| Task | Image | Prepared | Shared | Acquired | Early B | Advance proofs | Demand proofs | Proof returns B |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 11,731 | 104 | 11,835 | 4,702,642,176 | 8,898 | 833 | 0 |
| prefill | candidate | 11,731 | 104 | 11,835 | 4,702,642,176 | 8,898 | 833 | 0 |
| generation | control | 3,649 | 0 | 7,808 | 1,494,542,336 | 0 | 2,757 | 0 |
| generation | candidate | 3,657 | 0 | 7,808 | 1,497,604,096 | 0 | 2,569 | 0 |

The diagnostic uses a separately linked image. Each ordinary rank group publishes once per prepared coefficient block. Both the publication call and every borrow previously permuted the activation. Calibration also tries each representation, but those temporary weights cannot serve a later request. The formulas below use the same observed calls for both placements. A change to the provider’s choice of representation can change those calls.

| Task | Publish products | Borrow products | Original activation shuffles | New publication groups | Calibration shuffles before | Calibration groups after | All routed products including calibration |
| --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | 0 | 0 | 0 | 0 | 4,815,680 | 94,592 | 47,289,690,112 |
| generation | 1,180,696,576 | 1,476,395,008 | 166,068,224 | 36,896,768 | 19,584 | 4,896 | 8,053,690,368 |

These counts cover different operations. The new publication group permutes bytes and exchanges fields using masks, shifts and XOR. It also incurs local load and store work. Neither operation counts nor the size of a type determine request latency. Direct, compact and lookup visits have no signed-rank permutation to move.

## Derivation and numerical checks

The [compiler](../../prism/obligations/permutation.mjs) inverts the consumer coordinates and derives a byte permutation and common field exchange. The resulting [layout](layout.json) is confined to an unpublished private block. The browser consumes contiguous activation halves and retains the existing publication barrier, grant size, row witness, factors and ordered floating-point fold. Original checkpoint bytes stay immutable. A changed layout cannot borrow a block produced under the other encoding. The rank pool is local to one compiled instance.

The exact integer bound covers arbitrary signed activation bytes and every partial reduction within a 256-coefficient block. The checks cover 65,536 packed word values, 786,432 signed coefficient cases and 26,112 generated output comparisons including changed activations and a partial strip.

| Linked function | Vector loads | Vector stores | Shuffles | Swizzles | Signed dots |
| --- | --- | --- | --- | --- | --- |
| control | 3 | 4 | 2 | 2 | 1 |
| candidate | 4 | 5 | 1 | 2 | 1 |

Static instruction counts come from the linked rank function. The [isolated oracle](rows.json) adds an export to a private module copy. At each shape and width, both modules publish and borrow against the ordered reference. It clears the encoded input for borrowing, checks that the prepared data stays unchanged and verifies 9,225,216 output positions. Each case compares the mean of the two visits per build. The results describe isolated row execution. They do not determine the production dispatch frequency.

| Operation | Widths | Cases | Candidate faster |
| --- | --- | --- | --- |
| publish | all | 231 | 220 |
| publish | single | 3 | 1 |
| borrow | all | 231 | 229 |
| borrow | single | 3 | 3 |

## Comparing placement on either operand

A separate [isolated trial](peers.json) compiles three visits together. One keeps the original shuffles inside each term. One changes the weight on publication. The [dual visit](axes.mjs) prepares the activation block once for all rows in a tile and keeps the original signed ranks. It uses the private output tile for ordered carries. Each plan receives the same call boundaries, identical input bytes and the admitted row height. The two visits per shape run in opposite orders. Original and activation-side rank bytes must also match exactly.

All three placements matched 8,988,672 output positions. The counts below assign each geometry and width to the lowest mean for each phase. A borrowed visit requires a valid earlier publication. The counts do not weight frequency or establish an end-to-end improvement. Only the linked weight candidate entered the full request comparison.

| Operation | Columns | Original wins | Weight wins | Activation wins | Ties |
| --- | --- | --- | --- | --- | --- |
| publish | single | 0 | 1 | 2 | 0 |
| publish | multiple | 11 | 183 | 31 | 0 |
| borrow | single | 1 | 0 | 2 | 0 |
| borrow | multiple | 7 | 215 | 3 | 0 |

## Reproduction

Run `node tools/rank-layout/report.mjs prism/rank-layout` or `node --test test/browser-rank-layout.test.mjs`. With the prepared Wllama tree, pinned build environment, local checkpoint, host pressure counters and Console access, run `bash tools/rank-layout/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`.
