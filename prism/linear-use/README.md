# Browser single-use operands

**Eligible for delivery checks.** Prism selected `ef8cf573bb948537e394ab0641b3969cc33dbd39f7ded6338c418f9df3dee9c9`. The [Console receipt](equivalence.json) binds this decision to `blake3:cc05eb8eeb35dce3ad72215c753fee96c1a3d59f7acbd7ae6bab402a8bc5138a`.

## How the representation changes

The [operand compiler](../obligations/linear.mjs) checks the axes omitted by an immutable weight against the private output coordinates. The [Console program](emission.json) resolves that difference. A joint domain has a single use exactly when each omitted extent is one. The [lowering](../../tools/linear-use/lower.mjs) then borrows the encoded block and passes each decoded group directly to its only consumer. Multiple columns still reuse a prepared block. This choice is local to each compact invocation and independent of the request type.

The source expression keeps one group in scope at a time instead of 8 groups. The group producer, signed SIMD operations, ordered integer reduction, floating scale, ordered block fold and rejection checks retain their source definitions. The [linked functions](compact.wat) contain a SIMD dot in each single-column arm. The only store in each arm publishes the final float. The shared paths retain vector stores and a block copy. These [instruction counts](instructions.json) do not measure JIT spills, physical cache misses or dynamic bytes saved.

## Numerical evidence

The linked [row comparison](rows.json) matched 9,225,216 output values by bits. The separate [scale test](scales.json) compared 190,464 finite binary16 cases on the first block of each sampled geometry. 12 representative nonfinite cases trapped before output publication. These checks do not exhaust all operand combinations.

| Grid | Width | Rows | Single column control ms | Single column candidate ms |
| --- | --- | --- | --- | --- |
| s | 2048 | 512 | 5.312 | 1.713 |
| xxs | 2048 | 512 | 1.313 | 0.920 |
| s | 512 | 2048 | 0.666 | 0.601 |

These times average two isolated compact row passes on each checkpoint fixture. The release decision uses complete Chromium requests.

## Actual compact execution

The [prompt](exposure-prefill.json) and [generation](exposure-generation.json) observers count compact work outside calibration. The block columns count coefficient blocks. A shared block can serve several column products. Logical products also include other programs. Calibration repeats are reported separately in product-equivalents.

| Workload | Routed products | Columns | Logical MACs | Single-use blocks | Shared blocks | Single-use MACs | Shared MACs | Rank publish MACs | Rank borrow MACs | Extra calibration MACs |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | 11,067 | 44,952 | 47,135,588,352 | 14,351,450 | 20,745,012 | 3,673,971,200 | 29,356,132,352 | 0 | 0 | 154,101,760 |
| generation | 7,680 | 7,680 | 8,053,063,680 | 15,075,840 | 0 | 3,859,415,040 | 0 | 1,340,080,128 | 2,150,629,376 | 626,688 |

## Complete execution

The [protocol](protocol.json) binds the initial comparison before reversing workload order. Fresh Chromium processes with 12 workers used the local checkpoint. Both image orders are represented. Wall time includes launch and teardown. The diagnostic clocks have no vote.

| Stage | Workload | Clock | Pairs | Control s | Candidate s |
| --- | --- | --- | --- | --- | --- |
| initial | prefill | elapsedMs | 2 | 38.738 | 37.487 |
| initial | prefill | wallMs | 2 | 53.481 | 50.151 |
| initial | generation | elapsedMs | 2 | 12.976 | 14.516 |
| initial | generation | wallMs | 2 | 22.416 | 24.276 |
| independent | prefill | elapsedMs | 2 | 33.604 | 29.037 |
| independent | prefill | wallMs | 2 | 45.424 | 39.036 |
| independent | generation | elapsedMs | 2 | 21.652 | 15.526 |
| independent | generation | wallMs | 2 | 32.703 | 25.582 |
| combined | prefill | elapsedMs | 4 | 36.171 | 33.262 |
| combined | prefill | wallMs | 4 | 49.453 | 44.593 |
| combined | generation | elapsedMs | 4 | 17.314 | 15.021 |
| combined | generation | wallMs | 4 | 27.560 | 24.929 |

| Workload | Image | Mean reader B | Mean repeated B | Mean proof reads B | Mean transport wait µs | Peak transport B | Peak runtime B |
| --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 4,743,311,484 | 0 | 40,669,308 | 9,517,155 | 3,604,480 | 2,921,600,312 |
| prefill | candidate | 4,743,311,484 | 0 | 40,669,308 | 6,921,984 | 3,604,480 | 2,921,844,768 |
| generation | control | 1,535,982,854 | 69,079,040 | 7,802,118 | 3,463,450 | 3,604,480 | 2,921,497,524 |
| generation | candidate | 1,522,550,022 | 55,646,208 | 7,802,118 | 3,185,094 | 3,604,480 | 2,921,501,208 |

Transport wait is nested in inference. Reader volume measures checkpoint traffic, independent of disk caching. Runtime occupancy excludes unmanaged browser allocations. The trials exclude model download and rendering.

## Reproduce

Run `node tools/linear-use/report.mjs prism/linear-use` or `node --test test/browser-linear-use.test.mjs`. With the pinned browser environment, checkpoint and Console access, run `bash tools/linear-use/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`.
