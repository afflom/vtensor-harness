# Sharing rotary coefficients across an execution graph

[Qwen and Muse](../src/prism/decoders.mjs) both rotate pairs split across two halves of a declared axis. They have different phase laws. Muse uses a power at each frequency, rounds that frequency and its positional angle to binary32, then rounds the sine and cosine. Qwen advances the pinned Verdant spectrum in binary32. The pooled index uses the start of the pool. The provider cannot infer phase equivalence merely from matching dimensions.

The [pair definition](../tools/derive-planes.mjs) lowers to [JavaScript](../src/prism/plane-kernel.mjs) and [allocation-free Rust](products/planes.rs). Each product rounds separately before the final addition or subtraction. Both coordinates are loaded before either result is written. Trailing coordinates outside the rotation pass through unchanged. The Qwen [coefficient producer](products/phases.rs) uses the same Verdant spectrum as the complete guest operation.

## Dependency lifetime

The [planner](../src/prism/planes.mjs) groups by pair law, phase law, base, rotated extent and relative coordinate. Absolute position is bound to the active frame and checked on reuse. Different head counts and row widths may share coefficients. The executor derives next-use distances independently for the full and causal prefix schedules across layer boundaries. A schedule with no later use releases its table immediately after consumption.

The residency pool charges a table before the provider constructs it. The provider records construction time including guest movement, pins only while reading or writing, and discloses the next consumer to the same pool as weights and workspace. Retirement removes the representation from the live index. Exceptions and frame termination release outstanding claims. [Tests](../test/planes.test.mjs) force displacement and reconstruction as well as failure during construction. This release does not retain phases across independent causal evaluations.

## Numerical and physical checks

The [Qwen trace](planes-trunk.json) covers five positions of the 40-layer main graph against native observations. The [layer trace](planes-layers.json) includes independently computed Muse and Qwen activation and successor observations. The new executor reproduced all 82,406,400 observed intermediate words and 1,241,600 vocabulary scores in the Qwen main graph. The separate pair check used 40 cases and 75,776 output words across model dimensions, partial rotations, signed zeros, the Muse window boundary and the largest signed position admitted by the spectrum ABI.

| Qwen main graph | [Previous activation guest](equations-trunk.json) | Coefficient guest |
| --- | ---: | ---: |
| Full rotary guest calls | 150 | 0 |
| Coefficient guest calls | 0 | 5 |
| Rotary bytes into guest | 1,024,000 | 0 |
| Rotary bytes out of guest | 1,024,000 | 1,280 |
| Total activation bytes in both directions | 106,935,520 | 104,888,800 |

The earlier guest writes and reads the same number of rotary lanes. The input traffic difference is therefore its full rotary input volume. The output difference leaves five 64-word coefficient tables. These are internal WASM transfers. Checkpoint reads and the arithmetic of applying the rotations remain separate costs.

[OpenTelemetry observations](coverage.json) on the three interleaved graphs recorded 170 phase demands, 11 constructions, 159 hits and zero live tables after closure. All four measured providers moved 4,036,981,248 model bytes during the evaluation steps. The compiled row provider won the single calibration at 21.428 s. A new process took 21.973 s against the direct control’s 24.315 s. The change reduced coefficient construction and transfer. This experiment establishes no end-to-end speedup.

## Software upgrade

The [handoff](coverage-restart.json) ran the writer from the previous checkout with its own [runtime](row-runtime.json) and [comparison grants](row-coverage.json). The new process independently admitted the new runtime, compiled projections and coefficient guest. All three saved states matched their causal and numerical addresses. Restoring read 68,525,544 bytes in 0.814752 s with no projection products or model reads during restore. Opening the model and executing subsequent positions cost additional time. All six resumed steps matched uninterrupted evaluation. The [new prompt result](prompt-demand.json) and [earlier result](row-prompt.json) remain separate observations tied to their actual runtime addresses.

Run `bash tools/check-planes.sh` to compare the Rust and JavaScript realizations and compile for bare-metal ARM and WebAssembly. The native test executes the pair arithmetic with coefficients produced by the reference profiles. The firmware target was compiled only. To rebuild the guest, set `VTENSOR_SRC` to the pinned checkout and run `bash tools/build-nonlinear.sh "$BUILD_DIR" planes`. Use the numerical check command in [row functions](row-functions.md) with `planes` as the final argument. See [coverage](coverage.md) for the comparison and upgrade commands. The graphs run as local conformance trials. The site and installed service still use the released code.
