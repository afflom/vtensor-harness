# Lowering ordered row functions

The [expressions](../src/prism/row-functions.mjs) define RMS normalization, sigmoid, softmax and gated hyper-connection mixing. Each operation uses an ordered lane domain. Tensor names, matrix heights and layer numbers play no part in these expressions. The [lowering](../tools/derive-row-functions.mjs) checks scalar and lane domains, extracts ordered reductions, binds shared scalar values outside loops and emits allocation-free Rust. The pinned Verdant exponential and the rounded root implementation are shared with the recurrent computation.

* RMS squares each lane in binary32, accumulates in binary64, divides by the extent and rounds before adding epsilon. The rounded root precedes the reciprocal.
* Sigmoid preserves separate binary32 operations. The strided mixing realization applies the same expression to gate values, accumulating products in connection order before scaling.
* Softmax rejects invalid mass, treats a negative infinity score as masked and keeps the ascending binary64 sum of binary32 exponentials. It narrows the reciprocal before multiplication. The compiler checks the remaining uses of a lane before overwriting its score with the shared exponential. An expression that still needs the original score cannot use that storage for the weight.

The ABI adapter applies only to the generated build. Existing provider artifacts rebuild unchanged. The comparison issuer admits only projection and activation pairs covered jointly by independent records. The generated guest is 57,797 bytes and the earlier one is 60,882 bytes.

## Numerical evidence

| Check | Result |
| --- | --- |
| [Qwen layer](equations-layers.json) | 4,107,810 recorded words matched |
| [Muse layer](equations-layers.json) | 780,480 recorded words matched |
| [Qwen main graph](equations-trunk.json) | 82,406,400 intermediate words and 1,241,600 logits matched |
| [Row inputs](row-costs.json) | 85,120 output words matched across 45 native observations |
| [Subsequent process upgrade](coverage-restart.json) | All three states resumed under changed projection and activation executables |

Each layer ran five positions against a separate C++ implementation using authenticated checkpoint weights. The Qwen main graph comparison used the saved native trace and checked observed boundaries byte for byte. The tests compare sigmoid on every finite BF16 input widened to binary32 and include masked, tied, subnormal and extreme softmax scores. Ordered row tests executed natively. The same module cross-compiled as an allocation-free library for WebAssembly and bare-metal ARM. The full ARM application and deployed browser have not been exercised here.

## Cost

The four measured passes used the earlier, generated, generated and earlier guests in that order. Each duration sums timed calls including movement across the JS/WASM boundary. The results include runtime warm-up effects. Hashing and file access are outside the timers.

| Operation | Earlier first | Generated first | Generated second | Earlier second |
| --- | ---: | ---: | ---: | ---: |
| RMS | 532 µs | 250 µs | 114 µs | 117 µs |
| Sigmoid | 7,526 µs | 7,008 µs | 6,778 µs | 6,587 µs |
| Softmax | 3,496 µs | 592 µs | 503 µs | 1,387 µs |
| Gated mixing | 13,592 µs | 13,111 µs | 13,248 µs | 12,676 µs |

The [previous shared workload](row-coverage.json) selected the generated guest. Its fresh run took 18.392 s after a 17.540 s calibration. These measurements establish numerical agreement and a local reduction in measured softmax time. They do not establish a general inference speedup. Other nonlinear operations, such as the rotary spectrum, still bind separately implemented functions.

## Reproduction

Use the prepared dependencies described in [the numerical comparison](numerical-continuity.md). Provide the pinned vTensor checkout in `VTENSOR_SRC`. Use a separate empty directory for each build and comparison.

```sh
bash tools/check-row-targets.sh
bash tools/build-nonlinear.sh "$BUILD_DIR" equations
cmp dist/equations.wasm "$BUILD_DIR/equations.wasm"
bash tools/check-packing.sh "$WLLAMA_BUILD" "$LAYER_WEIGHTS" "$NATIVE_REFERENCE" "$TRACE" "$RESULTS" equations
node test/row-functions.test.mjs
node test/coverage.test.mjs
```

The full `tools/check-semantic.sh` script also rebuilds the reference and trace. The process selection and restart commands are in [the shared provider report](coverage.md#reproduction). The existing release gates still require issuer evidence for the changed sources.
