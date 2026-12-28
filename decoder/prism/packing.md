# Deriving activation representations from numerical laws

The [activation definitions](../src/prism/activation-packets.mjs) describe the operand consumed by an encoded contraction. The [lowering](../tools/derive-packing.mjs) resolves the order of dependent quantities, emits Rust and derives the guest's codec aliases from the same definitions. The mathematical key excludes weight names, wire tags and addresses. The runtime still requires compatible input identity, dimensions, numerical domain, authorization and physical lifetime before reusing a prepared activation.

## What is shared

| Activation | Numerical construction |
| --- | --- |
| Binary32 | Preserve the finite input bits |
| BF16 | Round the binary32 significand to nearest even, then consume as binary32 |
| Symmetric Q8 | Fold the largest magnitude, derive a binary32 step and reciprocal, store the step in binary16 and round signed codes with ties away |
| Grouped Q8 | Keep the first signed absolute maximum, derive the inverse and binary32 scale, round codes to nearest even and accumulate consecutive signed group sums |

Five different K and IQ3 consumers resolve to the same grouped preparation. The four packet definitions serve eight physical weight encodings. Distinct typed reductions retain their own ordered floating-point behavior. The signed byte domain determines the scale limit. The physical ABI supplies block dimensions, serialization and the binary16 storage operation. The generated guest uses the pinned Verdant conversion for that operation. The scalar code paths, ordered reductions, encoded weight readers and vTensor nonlinear guest still have separate implementation obligations.

The compiler generates the packer and codec dispatch inside the existing projection ABI. The unmodified direct guest remains an independent reference. An ordered coefficient consumer borrows its binary32 input directly. A successful ordered Muse layer run alone cannot verify a packed BF16 path. The separate packet trial explicitly compares those bytes.

## Verification

The [packet trial](packing-costs.json) used 150 native layer projection inputs containing 529,920 binary32 values. All 1,570,800 output bytes agreed with the earlier guest. The [Rust tests](../tools/packing-check.rs) exercise the signed-byte midpoints with both maximum orientations, BF16 midpoint rounding, invalid inputs, zero packets, scale storage and ordered sums. The [guest tests](../test/packing.test.mjs) compare bytes on the two sides of half steps, range endpoints, exponent transitions, shape checks and aliases. The generated kernels compiled for bare-metal ARM and WASM SIMD128. Only the native and WASM tests executed.

The [two layer comparisons](packing-layers.json) bind the five-position Qwen recurrent layer and Muse dense layer to their native reference observations. They checked 4,107,810 and 780,480 intermediate values respectively, as well as successor keys and the unobserved continuation. The [complete Qwen main decoder trajectory](packing-trunk.json) compared 82,406,400 intermediate values and 1,241,600 logits against the independently collected native trace. Only the executable digest changed from the earlier numerical records. These finite tests do not prove equivalence for arbitrary activations or the complete Muse model.

## Cost

Qwen packet construction in the isolated sample took 16.86 ms for the direct guest and 2.21 ms for the generated guest. BF16 packet construction on Muse inputs took 0.34 ms and 0.57 ms respectively. These measurements exclude the contraction itself. They include the boundary call and timer overhead and are sensitive to host and JIT behavior.

Four [isolated processes](packing-prompt.json) evaluated the raw six-token input `const isOdd = n =>` and continued with their own first prediction. Each process created two more streams on its live provider. Every stream compared two complete vocabulary arrays against the native reference. The first request in each process installed the operands. Resident requests performed zero additional model reads and zero result replays. Every request still performed 8,695 prompt products and 1,475 continuation products.

| Measured mean | Direct | Generated |
| --- | ---: | ---: |
| First stream, prefill plus one continuation | 19.585 s | 18.884 s |
| Resident stream, prefill plus one continuation | 12.149 s | 11.255 s |
| Entire process, all three streams | 45.032 s | 42.549 s |

Order was direct, generated, generated, direct. The first two rows exclude opening, admission and score comparison. The last includes them. The sample is small, the OS cache is shared and some host compilation overlapped the measurement interval. The observed differences do not establish a general speed ranking. The driver uses comparison authority and emits OpenTelemetry observations. It grants no production permission and measures neither visible chat latency nor sustained generation.

## Reproduction

Use the pinned vTensor checkout and verified operands from [numerical continuity](numerical-continuity.md). Run the following from a candidate checkout with the same toolchain. The semantic workflow builds the guests, checks the wasm bytes and repeats the native and portable comparisons.

```sh
work=$(mktemp -d)
mkdir "$work/semantic" "$work/prompts"
bash tools/check-semantic.sh "$WLLAMA_BUILD" "$DECODER_OPERANDS" "$work/semantic"
printf 'const isOdd = n =>' > "$work/question"
bash tools/check-inference.sh "$WLLAMA_BUILD" "$work/prompts" "$work/question"
id=$(sha256sum < "$work/question")
node tools/compare-packing.mjs "$WLLAMA_BUILD" "$work/prompts/${id%% *}" > "$work/runs.json"
node --test test/packing.test.mjs
```

The [target check](../tools/check-packet-targets.sh) runs independently without model files. The [packet driver](../tools/packet-trial.mjs) and [layer and trajectory check](../tools/check-packing.sh) accept the independent observation directories produced by the native reference workflow.
