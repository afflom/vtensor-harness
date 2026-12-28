# Resuming a decoder after changing its IQ3 representation

The [process comparison](orientation-prompt.json) uses the six tokens of `const isOdd = n =>`. A fresh process measured each Qwen provider with an empty row pool. The selected provider ran again and persisted its successor after prefill. A fourth process used a different WebAssembly projection program and a new weight pool. The parent supplied the authorized root. The new process verified the state and consumed the saved decision as its next input.

The restore took **0.688 s**, read 66,341,945 bytes of state and performed zero projection products and zero checkpoint reads. The continuation then took **4.713 s** and read 2,251,817,472 checkpoint bytes. All 248,320 next scores agreed byte for byte with the independent native executor. The token and causal successor matched uninterrupted execution. The live provider had needed 2.500 s and 130,007,040 additional checkpoint bytes for that same step. Saving the state took 0.853 s.

The state survived the change in executable and process. The warm weight pool did not. These measurements expose the separate costs of restoring causal state and reacquiring immutable operands. They measure source reads regardless of operating system caching.

## Selection

| Cold calibration | Prefill | Next token | Admission through release |
| --- | ---: | ---: | ---: |
| Expanded signs | 15.063 s | 2.501 s | 17.618 s |
| Independent orientations | 15.161 s | 2.484 s | 17.699 s |

The [trial](../tools/orientation-prompt.mjs) supplies measured schedules to the existing Prism coverage and timeline selector. Each schedule covers admission, ordered prefill, the next decision and release on a single resource. It charges the measured row pool peak and the capacity outside the pool. Common source setup is recorded separately. Reference checks and the separate save and restore experiment are excluded from pricing. OpenTelemetry records the provider, successor, elapsed time and work per boundary. Each candidate must satisfy the same binding, numerical requirements and evidence scope. A new grant is issued for each process. The selector checks the schedule against the current capacity.

The expanded program won this comparison by 81 ms. One calibration per provider cannot establish a stable ranking. Both processed 8,695 projection products for prefill and 1,475 for the next step. Both initially read 3,176,982,144 bytes. This was a raw code prompt under Node with a portable WASM provider. It does not measure time to visible chat text, sustained generation, total process memory, deployed browser performance or the native server. The prices are scoped to this comparison. No release or general deployment authority follows from this trial.

## Derivation and checks

The [orientation reader](products/orientation.rs) compiles the IQ3 magnitude alphabet and sign relation separately. The 3,072 magnitude bytes, 1,024 indexed mask bytes and 2,048 explicit mask bytes replace 49,152 bytes of expanded signed vectors. The WASM module shrank from 345,688 to 299,464 bytes. For every lane, a zero mask preserves the admitted magnitude. An all-ones mask complements it and adds one in byte arithmetic. The magnitude bound keeps the signed result exact. The same construction runs on SIMD128 and on hosts with scalar byte operations. Factor, lane order, packet rounding, accumulation and final scaling retain their original definitions.

The [tests](../test/orientation.test.mjs) check all 32,768 indexed and 131,072 explicit magnitude and sign pairs using eight independent impulse positions. They also compare ordered and packed reductions on mixed positions and scales. The [decoder comparisons](orientation-layers.json) cover five positions each for a Qwen recurrent layer and a Muse dense layer. The [Qwen trace](orientation-trunk.json) covers five positions across 40 layers, 800 intermediate tensors and 1,241,600 output scores.

In the [resident row trial](orientation-costs.json), two visits per program in opposite order covered 122,880 routed gate, up and down rows per pass. Mean encoded contraction time fell from 55.89 to 51.08 ms. Ordered contraction rose from 174.88 to 207.57 ms. Neither figure includes loading weights or preparing the activation. A smaller representation alone did not improve complete cold execution here.

## Reproduction

From a checkout with the dependencies, pinned vTensor source, prepared native reference, wllama tree and authenticated weights, run the following. Use separate empty output directories. The full semantic check builds the guests and native reference, compares the layers and trunk, then runs the cold pricing and restart trial.

```sh
node test/orientation.test.mjs
bash tools/check-contractions.sh
VTENSOR_SRC="$VTENSOR" bash tools/check-semantic.sh "$WLLAMA" "$WEIGHTS" "$RESULTS"
```

For a different raw prompt, use the reference directory produced by [check-inference.sh](../tools/check-inference.sh) containing `inputs.txt`, `prompt.logits` and `continuation.logits`.

```sh
node tools/orientation-prompt.mjs "$WLLAMA" "$REFERENCE_DIR" > "$RESULTS/measurement.json"
```

Use public prompts for shareable evidence. The measurement contains token identifiers. The private temporary checkpoint is discarded after the comparison.
