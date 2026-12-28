# Factoring integer contractions

The [contraction compiler](../tools/derive-contractions.mjs) can lower the same typed reduction through different access laws. The checkpoint, numerical domain, activation codec, row order, selected experts and causal dependencies are identical. The generated module has a distinct executable identity. The existing [provider contract](execution-family.md) binds that executable independently of the mathematical graph.

## Two exact transformations

The affine decoder discloses one scale and minimum per group of 32 coefficients. The two consecutive half groups feed the same eight ordered lanes. For each lane the [new access implementation](products/factors.rs) computes `s × (a + b)` in place of `s × a + s × b`. Each of `a` and `b` contains two integer products. In the larger affine alphabet the magnitude of their sum is at most `4 × 31 × 128 = 15,872`, within signed 16-bit range. Both the scaled terms and the minimum correction accumulate in signed 32-bit lanes. The two input sums widen before addition. The signed six-bit codec has distinct half-group scales and keeps its original multiplications.

The SIMD128 plane extraction observes a masked field of each byte. A logical right shift across a pair of adjacent bytes preserves that field whenever its starting bit plus width stays within one byte. Masking discards the neighboring bits. Repositioning the extracted high plane cannot carry across the byte boundary. This applies to four-, five- and six-bit grouped weights. Rust checks the geometry at compile time. The [regression tests](../test/factors.test.mjs) exhaust the 65,536 adjacent byte pairs for every valid field and compare executable outputs at signed extremes.

All binary32 scaling, packet order, lane folding and ordered coefficient reductions still come from the original numerical definitions. Grid access remains unchanged. An exploratory grid combination slowed the explicit grid in a synthetic benchmark. The selected compiler transformation has no grid specialization.

## Numerical checks

The [layer trial](factor-costs.json) checked 296,045 Qwen and 309,760 Muse projected output words on independent layer activations. It compared packed outputs with the original packet program and ordered outputs with the independent native reference. Full-graph [Qwen checks](factor-trunk.json) covered 82,406,400 intermediate values and 1,241,600 logits at five positions. All compared bytes, predictions and successor addresses agreed. The old direct WASM build was reproduced byte for byte. Both arithmetic variants also passed the native Rust tests and compiled for wasm32 SIMD128 and thumbv7em-none-eabihf. No physical board ran the code.

| Layer projection time | Direct | Factored |
| --- | ---: | ---: |
| Affine four | 35.35 ms | 27.26 ms |
| Affine five | 6.27 ms | 4.17 ms |
| Signed six | 27.53 ms | 19.73 ms |
| Combined, from unrounded observations | 69.15 ms | 51.15 ms |

This single projection trial excludes installation and encoding. It covers only the affected kernels. Other kernels varied too, including a slower unchanged symmetric Q8 measurement. Muse BF16 uses the same ordered and packed definitions in both builds.

## Complete prompt

The seven-position Python fixture and the following greedy step used 11,614 projection calls in every sample. Both returned score vectors matched all 248,320 native logits each. The [two-guest observation](factor-prompt.json) retained two copies of the working set. One resident control prefill took 43.02 seconds, compared with 11.52 seconds on its second pass. Both had zero model reads through the file adapter. The observation alone cannot identify the cause of this variation. It is excluded from the separate single-process comparison below.

The [isolated comparison](factor-isolated.json) ran one guest per process. The order was direct, factored, factored, direct. Each process measured two new streams, with 3,341,762,304 model bytes read on the first and zero on the second. The reader counters measure file API volume. They do not include operating system page faults. The times sum prefill and one continuation. They omit checkpoint admission, graph binding, verification of the resulting scores and display.

| Process | Implementation | Installation and execution | Resident execution | Resident CPU | Major page faults during resident request |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | direct | 20.88 s | 13.41 s | 13.95 s | 0 |
| 2 | factored | 19.45 s | 12.68 s | 13.22 s | 0 |
| 3 | factored | 23.11 s | 15.67 s | 13.76 s | 139631 |
| 4 | direct | 20.07 s | 14.16 s | 14.76 s | 0 |

First-stream mean time was 20.47 s for direct and 21.28 s for factored (3.9% higher).
Resident mean time was 13.79 s for direct and 14.18 s for factored (2.8% higher).

The second factored resident execution recorded 139,631 major page faults and a nonzero system file input count, even though no model-reader calls were made. The other three resident executions recorded no major faults. Process user and system CPU time averaged 14.35 seconds for direct and 13.49 seconds for factored on the resident samples. These counters cover the entire process during observation, including checks and sample collection. They cannot identify the backing of a particular fault. Treating a live mapping as proof of physical residency would hide that cost.

The comparison retains every sample. The direct implementation remains the standard prompt driver because these timings do not establish an elapsed-time benefit. Two runs per variant on one host are insufficient to infer a general latency gain. This is a local JavaScript and WASM experiment. It measures neither time to visible chat output nor browser or device performance.

## Reproduction

The [semantic workflow](../tools/check-semantic.sh) rebuilds both guests from the pinned vTensor and Verdant sources and checks the native references. See [numerical continuity](numerical-continuity.md) for the prerequisites. Run the following from the project root. Use private empty directories and the prepared checkpoint.

```sh
bash tools/check-contractions.sh
work=$(mktemp -d)
mkdir "$work/semantic" "$work/prompts"
bash tools/check-semantic.sh "$WLLAMA_BUILD" "$DECODER_OPERANDS" "$work/semantic"
printf 'def square(x):\n    return' > "$work/question"
bash tools/check-inference.sh "$WLLAMA_BUILD" "$work/prompts" "$work/question"
id=$(sha256sum < "$work/question")
dir="$work/prompts/${id%% *}"
node tools/isolated-factors.mjs "$WLLAMA_BUILD" "$dir" > "$work/isolated.json"
node tools/compare-factors.mjs "$WLLAMA_BUILD" "$dir" > "$work/paired.json"
node --test test/contractions.test.mjs test/factors.test.mjs
```

The paired command needs space for both guests simultaneously. The comparison driver binds the factored guest to its own evidence. Historical direct receipts remain controls. No test grants access to a production conversation.
