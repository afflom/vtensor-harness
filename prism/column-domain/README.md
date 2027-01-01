# Browser column placement

**Retain the deployed image.** The selected module is `bf9c8a74c63c2b143df64f4eba7115f34b6caf5db483eb303325479a8b685bd0`. Combined regressions occurred on prefill elapsedMs, prefill wallMs, generation elapsedMs, generation wallMs. See the [decision](selection.json) and [Prism Console receipt](equivalence.json) `blake3:138f581eedddbd0251cf8ef17849b30fa8f37fd0eccb0d20c6e5875bdca56305`.

The [shared proof compiler](../obligations/resolution.mjs) resolved the verified comparisons to program `blake3:65f03670f967361b137481428707f9fdd33eade2379bf3fb6ab01ecefa5214d8`. Unmet performance conditions include `independent / prefill / elapsedMs`, `independent / prefill / wallMs`, `combined / prefill / elapsedMs`, `combined / prefill / wallMs`, `combined / generation / elapsedMs`, `combined / generation / wallMs`, `combined / improvement`.

## Compiled demand

The [Console admission program](emission.json) runs locally at build time. Its set difference identifies which result axes the immutable weight lacks. The [indexed compiler](../../prism/obligations/demand.mjs) independently checks that the column axis can share each weight while every output owns an ordered carry. The [browser binding](../../tools/column-domain/lower.mjs) projects that same domain into GGML and Rust. It preserves the numerical kernels, reduction order, mapped activation addresses and rank publication rule.

The [placement](projection.json) spans up to 76 columns per pass, compared with 16 before. Larger demands continue across passes. The simultaneous pointer vectors, result tile and private carry occupy at most 1,216 bytes inside the inherited 1,216 byte grant. The separate check matrix requires at most 784 bytes against its 1,024 byte allowance. These array bounds exclude stack spills, code, metadata and the rest of the provider.

The linked [row test](rows.json) matched 9,225,216 output values by bits across both IQ3 formats, including partial strips and the first width beyond the grant. It used authenticated weights and deterministic inputs.

## Fresh Chromium trials

Each block used candidate, control, control, candidate with 12 workers and local checkpoint files. The [sealed confirmation](protocol.json) reversed workload order. Prefill used 48 uncached positions and one generated position. Generation used one uncached position and eight generated positions. Launch includes setup and teardown. Times are means in seconds.

| Block | Workload | Clock | Pairs | Control | Candidate |
| --- | --- | --- | --- | --- | --- |
| initial | prefill | Inference | 2 | 30.601 | 40.551 |
| initial | prefill | Launch | 2 | 43.291 | 56.658 |
| initial | generation | Inference | 2 | 12.648 | 13.783 |
| initial | generation | Launch | 2 | 21.738 | 23.539 |
| independent | prefill | Inference | 2 | 25.431 | 29.352 |
| independent | prefill | Launch | 2 | 33.954 | 38.265 |
| independent | generation | Inference | 2 | 10.536 | 9.823 |
| independent | generation | Launch | 2 | 18.101 | 17.547 |
| combined | prefill | Inference | 4 | 28.016 | 34.952 |
| combined | prefill | Launch | 4 | 38.622 | 47.461 |
| combined | generation | Inference | 4 | 11.592 | 11.803 |
| combined | generation | Launch | 4 | 19.919 | 20.543 |

The [Desktop pricing expression](../../bare-metal/context/system/algebra.mjs) runs over whole observed launches in both directions. Its [browser binding](../../tools/column-domain/settle.mjs) accounts once for activation, inference and the remaining elapsed interval. An independent check compares the result with the existing promotion rule. Host load varies. These observations do not establish predictive rates for different hosts or prompts.

| Workload | Image | Mean reader B | Mean first B | Mean within-request repeat B | Transport peak B | Runtime peak B |
| --- | --- | --- | --- | --- | --- | --- |
| prefill | control | 4,743,311,484 | 4,702,642,176 | 0 | 3,604,480 | 2,921,600,352 |
| prefill | candidate | 4,743,311,484 | 4,702,642,176 | 0 | 3,604,480 | 2,921,738,808 |
| generation | control | 1,545,215,238 | 1,459,101,696 | 78,311,424 | 3,604,480 | 2,921,497,720 |
| generation | candidate | 1,550,697,734 | 1,459,101,696 | 83,793,920 | 3,604,480 | 2,921,497,900 |

Reader volume includes proof bytes. The occupancy columns are maxima reported by the runtime. The measurements do not resolve physical disk reads, process RSS or the time attributable to OS scheduling.

## Work behind one prompt

The [separate observer](exposure.json) reconciles 44,952 routed columns and 47,135,588,352 logical products. Its clock never enters admission. The earlier [grid observer](../grid-index/exposure.json) used the previous split on the same ordered operands. It was a separate diagnostic image. Calibration depends on the worker and tile geometry.

| Measure | Earlier observer | Compiled placement |
| --- | --- | --- |
| Disclosed coefficient positions | 11,604,590,592 | 11,604,590,592 |
| Tile coefficient visits | 12,205,424,640 | 11,604,590,592 |
| Repeat positions across tiles | 600,834,048 | 0 |
| Products on calibration tiles | 188,022,784 | 421,816,320 |
| Additional calibration product-equivalents | 1,316,159,488 | 2,952,714,240 |
| Total evaluated product-equivalents | 48,451,747,840 | 50,088,302,592 |

Each coefficient visit counts a position presented to a tile. Additional numerical evaluations during calibration are charged separately. Product-equivalents measure evaluation size, independent of instruction count or elapsed time.

## Reproduce

Run `node tools/column-domain/report.mjs prism/column-domain` to verify and regenerate this report. Run `node --test test/browser-column-domain.test.mjs` for the invariant checks. With the browser toolchain, Chromium, a prepared Wllama tree, checkpoint files and Console access, run `bash tools/column-domain/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`. The qualification writes to scratch only.
