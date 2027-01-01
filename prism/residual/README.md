# Shared integer coefficients in the browser

**Retain the previous browser image.** Prism selected `ef8cf573bb948537e394ab0641b3969cc33dbd39f7ded6338c418f9df3dee9c9`. Unmet requirements include independent / prefill / elapsedMs, independent / prefill / wallMs, independent / generation / wallMs, combined / generation / elapsedMs, combined / generation / wallMs. The [Console receipt](equivalence.json) binds the decision to `blake3:cc31c7a3299420d4231a46b8f5f798a4abcdcc129751be841ce48ffaf980fd13`.

## Whole requests

Each measurement uses fresh Chromium and the local checkpoint, with 12 workers. Prompt processing uses 48 uncached positions and generates one token. Generation uses one uncached position and generates eight tokens. Each block uses both image orders. The [initial commitment](protocol.json) precedes a second block with reversed workload order. The previously admitted gate checks the independent and combined means on both clocks.

| Stage | Request | Clock | Pairs | Control s | Candidate s |
| --- | --- | --- | --- | --- | --- |
| initial | prefill | elapsedMs | 2 | 105.053 | 77.781 |
| initial | prefill | wallMs | 2 | 132.606 | 112.620 |
| initial | generation | elapsedMs | 2 | 14.298 | 18.586 |
| initial | generation | wallMs | 2 | 24.859 | 32.488 |
| independent | prefill | elapsedMs | 2 | 43.909 | 53.546 |
| independent | prefill | wallMs | 2 | 58.274 | 67.940 |
| independent | generation | elapsedMs | 2 | 18.067 | 17.919 |
| independent | generation | wallMs | 2 | 28.650 | 29.016 |
| combined | prefill | elapsedMs | 4 | 74.481 | 65.664 |
| combined | prefill | wallMs | 4 | 95.440 | 90.280 |
| combined | generation | elapsedMs | 4 | 16.182 | 18.253 |
| combined | generation | wallMs | 4 | 26.755 | 30.752 |

Elapsed time covers inference. Wall time includes startup and teardown. The following ranges retain all observations. Mean stall intervals cover the entire machine, can overlap and include unrelated processes. They cannot establish causation or be subtracted from elapsed time.

| Request | Image | Inference range s | Wall range s | CPU pressure µs | Memory pressure µs | I/O pressure µs |
| --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 43.229 – 165.703 | 54.773 – 210.152 | 45,824,026 | 4,738,449 | 1,176,390 |
| prefill | candidate | 22.811 – 132.751 | 33.881 – 191.359 | 40,671,991 | 4,298,825 | 1,008,601 |
| generation | control | 13.178 – 18.854 | 24.347 – 30.366 | 2,917,482 | 65,084 | 208,482 |
| generation | candidate | 17.132 – 18.891 | 27.727 – 35.490 | 4,296,113 | 76,272 | 408,223 |

| Request | Image | Mean reader B | Mean repeated B | Mean logical MACs | Mean transport wait µs | Peak transport B | Peak runtime B |
| --- | --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 4,743,311,484 | 0 | 47,135,588,352 | 16,175,079 | 3,604,480 | 2,921,844,768 |
| prefill | candidate | 4,743,311,484 | 0 | 47,135,588,352 | 13,165,883 | 3,604,480 | 2,921,844,752 |
| generation | control | 1,497,675,014 | 30,771,200 | 8,053,063,680 | 3,265,191 | 3,604,480 | 2,921,501,304 |
| generation | candidate | 1,487,205,638 | 20,301,824 | 8,053,063,680 | 3,841,254 | 3,604,480 | 2,921,500,840 |

Reader bytes are logical checkpoint traffic. Transport wait is inside inference. Runtime occupancy excludes unmanaged browser allocations. The comparisons exclude rendering and model download.

## How much work changes

The [compiler](../../tools/residual/lower.mjs) uses the [admission program](emission.json) and the [finite integer contraction](../obligations/finite.mjs) to bind the group factor to the signed coefficient. A single consumer keeps the released borrowed view. Shared consumers use the existing scaled producer and consumer together. Each activation, ordered floating reduction and final normalization remains independent. The prepared type grows from 400 to 528 bytes per live shared block. Type size alone cannot establish physical reads, writes, JIT spills or cache pressure.

A separate [prompt](exposure-prefill.json) and [generation](exposure-generation.json) trace distinguishes compact winners from calibration, direct execution and rank operations. For each trace below, both formulas apply to that same trace’s shared compact winners. A positive difference means fewer scale multiplications. Winner selection can differ between traces. The instrumentation contributes no timings to the decision.

| Request | Trace | Shared blocks | Activation products | Folded scale products | Prepared scale products | Difference |
| --- | --- | --- | --- | --- | --- | --- |
| prefill | prior | 20,745,012 | 29,356,132,352 | 7,339,033,088 | 5,310,723,072 | 2,028,310,016 |
| prefill | candidate | 22,522,798 | 31,875,876,352 | 7,968,969,088 | 5,765,836,288 | 2,203,132,800 |
| generation | prior | 0 | 0 | 0 | 0 | 0 |
| generation | candidate | 0 | 0 | 0 | 0 | 0 |

The [support program](../obligations/factor-cost.mjs) reconciles every routed product with the actual dispatch. The last three columns partition executed products. Calibration runs the compact program once per priced tile alongside the other alternatives. The new representation can change how its shared inputs are prepared. All activation products remain necessary under either representation.

| Request | Logical | Extra calibration | Executed | Shared winners | Shared calibration | Outside shared program |
| --- | --- | --- | --- | --- | --- | --- |
| prefill | 47,135,588,352 | 154,101,760 | 47,289,690,112 | 31,875,876,352 | 38,368,768 | 15,375,444,992 |
| generation | 8,053,063,680 | 626,688 | 8,053,690,368 | 0 | 0 | 8,053,690,368 |

For each observed width, Prism computes the smaller scale product count of the two legal representations before summing. This bounds the opportunity on the recorded shared visits. It assumes free selection and says nothing about transfer, occupancy or elapsed time. Single consumers retain their existing program.

| Request | Phase | Folded | Prepared | Width-wise minimum | Maximum avoided vs folded |
| --- | --- | --- | --- | --- | --- |
| prefill | compact | 7,968,969,088 | 5,765,836,288 | 4,444,983,808 | 3,523,985,280 |
| prefill | calibration | 9,592,192 | 2,870,272 | 2,759,680 | 6,832,512 |
| generation | compact | 0 | 0 | 0 | 0 |
| generation | calibration | 0 | 0 | 0 | 0 |

Per group, folding multiplies 8 partials per column. Preparing multiplies 32 coefficients once. The [typed support](../obligations/factor-cost.mjs) counts these operations independently of elapsed time. The following classes are derived observations only. The execution planner never treats their crossover as a latency threshold.

| Request | Phase | Scale products | Observed columns | Blocks | Activation products |
| --- | --- | --- | --- | --- | --- |
| prefill | compact | unchanged | 1 | 13,655,704 | 3,495,860,224 |
| prefill | compact | more | 2, 3 | 12,651,872 | 7,672,107,008 |
| prefill | compact | equal | 4 | 2,153,968 | 2,205,663,232 |
| prefill | compact | fewer | 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 39, 42, 43, 45, 47 | 7,716,958 | 21,998,106,112 |
| prefill | calibration | unchanged | 1 | 612 | 156,672 |
| prefill | calibration | more | 2, 3 | 1,152 | 737,280 |
| prefill | calibration | equal | 4 | 576 | 589,824 |
| prefill | calibration | fewer | 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 39, 42, 43, 45, 47 | 9,484 | 37,041,664 |
| generation | compact | unchanged | 1 | 19,332,036 | 4,949,001,216 |
| generation | calibration | unchanged | 1 | 612 | 156,672 |

## Numerical evidence

The [linked oracle](rows.json) reproduced all 9,225,216 outputs and matched every previous fixture digest. Each shared width below compares mean time over two row passes. Shapes are reported individually because their deployment frequencies differ.

| Grid | Input width | Rows | Shared widths | Candidate faster |
| --- | --- | --- | --- | --- |
| s | 2048 | 512 | 76 | 66 |
| xxs | 2048 | 512 | 76 | 72 |
| s | 512 | 2048 | 76 | 73 |

The [unit](scales.json) and [shared](shared.json) boundary checks each exercised 190,464 finite binary16 cases across the sampled geometries, checking every consumer. Each rejected 12 representative nonfinite cases before output publication. The [component test](layout.json) also checked 66,048 generated inputs. These fixtures do not exhaust every possible activation.

## Reproduce

Run `node tools/residual/report.mjs prism/residual` or `node --test test/browser-residual.test.mjs`. With the registered checkpoint, original browser toolchain, Linux pressure counters and Console access, run `bash tools/residual/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`.
