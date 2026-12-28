# Executable projections and numerical continuity

A numerical result can outlive the executable that produced it. The [mixed restart trial](mixed-restart.json) used three separate processes and two pairs of WASM guests. The graph binding, arithmetic domains, operand digests, token positions and trust scope remained fixed.

| Process | Activation and projection programs | Prefix products on restore | State bytes read | New projections | Next predicted token |
| --- | --- | ---: | ---: | ---: | ---: |
| Initial | Earlier pair | — | — | 4,425 | 6065 |
| First replacement | Current pair | 0 | 66,260,950 | 1,475 | 3296 |
| Second replacement | Earlier pair | 0 | 66,285,582 | 1,475 | 25 |

A supervisor retained the authenticated checkpoint descriptors. Each replacement received a scoped lease and the preceding trusted root. It verified the state, reproduced its equivalence address and confirmed the same root without rewriting it. Restoration used zero model weight reads and took 770 and 759 ms respectively. Each new position reproduced its uninterrupted score digest and successor address. These observations apply to this five-position Qwen trajectory. The experiment uses the graph executor and a private temporary store. The installed CLI, browser, historical authority and model weights are outside that store.

## What is compiled

The [numerical definitions](../src/prism/contractions.mjs) declare scalar and lane states, type conversions, floating-point order, corrections and final folds. The [compiler](../tools/derive-contractions.mjs) binds the typed observations supplied by each reader. It checks the input domains and required operands, then emits [row programs](products/contractions.rs). An independent build compiles the previous packet interpreter with its original coefficient preparation.

The same guest now exports two arithmetic contracts. The ordered coefficient program consumes the original binary32 activation and adds each binary32 product in order. The packed program uses the bound activation codec and accumulator. For example, the BF16 packet rounds its activation to nearest-even BF16, multiplies in binary32 and sums in binary64. Both programs can consume one immutable BF16 byte view. The binding determines which result is authorized. In the compiled graph the provider's evidence covers all requested numerical domains and the executable digest. Missing domains fail admission.

The [physical readers](products/direct.rs) extract the K bit planes and signed IQ3 grid entries inside the integer reduction. They skip the per-block widened weight array. Pairing occurs only within a shared scale and final lane. Q8 widens full-range signed products before addition. The floating-point reductions retain their declared order. Packing the activation and placing each selected weight view still cost work. Plane access, grid decoding and activation packing are implemented by hand. The compiler currently generates the reductions over those observations.

Three identities have different lifetimes. The numerical domain binds continuation compatibility. The typed equations identify the lowering input. A digest identifies each executable. The trial driver checks the authorized profile and actual binaries before use. The observed equalities are finite differential evidence. A matching domain label alone cannot certify a new executable.

## Three sequences on one provider

The [shared admission path](execution-family.md) derives the joint requirements and separate binding grants. The [live trial](shared-provider.json) interleaved one Qwen recurrent layer, the complete Qwen main text path and one Muse dense layer. The layer comparisons consume their independently specified test activations. The text path consumes prompt IDs followed by its own predictions. Each chain owns its causal state. A single projection guest, activation guest, memory grant and scoped lifetime serve all three. The trial compares all layer observations and text score digests, plus every successor, against their respective independent reference runs.

| Work over five positions | Projection calls | Operand bytes read | Operand bytes reused |
| --- | ---: | ---: | ---: |
| Qwen ordered layer | 180 | 79,565,568 | 142,543,872 |
| Qwen packed text | 7,375 | 2,984,311,584 | 8,269,560,576 |
| Muse ordered layer | 40 | 967,888,896 | 3,871,555,584 |
| Total | 7,595 | 4,031,766,048 | 12,283,660,032 |

The row provider reports logical byte demands including constants. It counted 4,024,901,632 bytes of matrix transport directly into its destination, with zero staged matrix bytes. Physical disk traffic, file authentication, constant decoding, diagnostic output and application memory are separate. The first packed text step already recorded 33,608,448 reused bytes after the ordered Qwen layer. Later totals include ordinary within-graph reuse. This trial did not measure the incremental savings against three isolated caches.

Managed row payload peaked at 4,037,983,911 bytes, including the live [convolution histories](history.md). They reached 4,194,304 bytes across all three clients. The provider also charged [causal payloads](state-payloads.md), which peaked at 208,912 bytes. The peaks need not coincide. Resident recurrent state peaked at 127,926,272 bytes in the other guest. The grants, WASM high-water marks and per-step observations are included in the receipt. Both managed live payload counters returned to zero after release. This says nothing about when the OS reclaims linear memory. There is no board or browser execution in this test.

Reproduce with the same sources as the full graph comparison and the authenticated decoder operands.

```sh
node tools/shared-provider.mjs "$WLLAMA_BUILD" "$DECODER_OPERANDS" > shared-run.json
node test/shared-provider.test.mjs
```

The driver verifies the live computation. The test checks the committed report. The combined trial is a diagnostic workload under one authority. It does not grant access across users or imply production routing between models.

## Independent activation and output lifetimes

The [provider](../src/prism/transition.mjs) binds the layout of each immutable matrix once per numerical domain. A plan for a shared input identifies the incoming value edge, width, activation codec, representation size and alignment. Neither the number of rows produced by a consumer nor its expert ordinal changes the activation. A new causal evaluation must establish the input again. A live replay bypasses the entire evaluation.

The [shared guest](products/encoded-graph.rs) accepts separate addresses for the encoded activation, immutable weight span and result. Conversion temporarily borrows a source region. The output can occupy that region after conversion. If the source needs more space, the provider releases the excess before admitting a weight row. A later consumer can resize the output independently. The provider publishes a future use only for the encoded payload, and may retire it under pressure at its measured preparation cost. The older contiguous interface can also reuse a prepared activation. Its output span limits how many rows can be projected per guest call. Larger resident or incoming weight intervals can still supply multiple calls.

The [earlier trial](activation-control.json) and [new trial](shared-provider.json) have identical successor addresses, observed output digests, matrix product counts and logical operand byte demands at every position. Counts below are for the same three interleaved chains. They exclude exact replay.

| Chain | Earlier preparations | Current preparations | Reused across different heights | Current input bytes |
| --- | ---: | ---: | ---: | ---: |
| Qwen recurrent layer | 95 | 80 | 15 | 593,920 |
| Qwen main text graph | 3,925 | 3,620 | 305 | 27,284,480 |
| Muse dense layer | 30 | 20 | 10 | 747,520 |
| Total | 4,050 | 3,720 | 330 | 28,625,920 |

Total prepared input traffic fell from 31,513,600 to 28,625,920 bytes. All 3,722 operand reads and 7,595 products remained. Input bytes count original binary32 activations copied into the projection guest. This is independent of the size of the packet retained after encoding. The host was also compiling and validating other processes. The timings in these reports do not isolate a latency change. This trial covers one dense Muse layer. It does not repeat the earlier complete Muse text experiment.

The [tests](../test/contractions.test.mjs) compare the two interfaces for all eight encodings, reject invalid spans and incomplete guest exports, run under a one-row grant, and check causal continuation when query, key and value projections have different heights. Equal-length BF16 and F32 packets remain distinct when their activation rounding differs. The same fixture checks that a second activation produces no new layout queries for immutable operands. The [shared trial checks](../test/shared-provider.test.mjs) compare the live trial records across the interface change.

## Measured projection costs

The [comparison](contraction-costs.json) replays the native inputs and routes of 15 Qwen and eight Muse projections over five positions each. The controller checks each weight and input digest. On each request it evaluates the earlier packet guest, the earlier ordered guest, and both compiled reductions using the same weight and activation placement. The order of the three guests alternates. Within the shared guest the ordered calculation follows the packet calculation. An observation copy protects the first output during scratch reuse. Only the projection calls are timed below. The ordered guest comparison includes any benefit from warm data.

Both runs matched all 296,045 Qwen and 309,760 Muse row outputs under each contract. Ordered outputs agreed with the native reference bytes as well as the earlier ordered guest. Each packed result was compared with the earlier packet program. Numerical equality across different arithmetic domains is never assumed.

| Packed projection time in ms | Earlier | Shared | Earlier, repeat | Shared, repeat |
| --- | ---: | ---: | ---: | ---: |
| Qwen F32 | 2.82 | 2.84 | 3.01 | 2.95 |
| Qwen Q8_0 | 7.66 | 6.49 | 6.88 | 6.36 |
| Qwen Q4_K | 163.95 | 38.70 | 146.41 | 42.27 |
| Qwen Q5_K | 33.00 | 8.27 | 38.78 | 10.07 |
| Qwen Q6_K | 85.68 | 35.83 | 66.37 | 29.19 |
| Qwen IQ3_S | 130.37 | 66.78 | 128.77 | 60.39 |
| **Qwen total** | **423.46** | **158.90** | **390.21** | **151.23** |
| Muse BF16 | 2,989.24 | 2,908.98 | 3,006.74 | 2,908.76 |

| Ordered projection time in ms | Earlier | Shared | Earlier, repeat | Shared, repeat |
| --- | ---: | ---: | ---: | ---: |
| Qwen F32 | 2.80 | 2.82 | 2.90 | 2.87 |
| Qwen Q8_0 | 27.82 | 33.79 | 28.98 | 33.94 |
| Qwen Q4_K | 481.01 | 190.68 | 446.34 | 185.78 |
| Qwen Q5_K | 74.33 | 26.71 | 86.30 | 33.89 |
| Qwen Q6_K | 214.46 | 110.48 | 178.30 | 90.18 |
| Qwen IQ3_S | 265.53 | 204.18 | 250.98 | 192.22 |
| **Qwen total** | **1,065.94** | **568.67** | **993.79** | **538.88** |
| Muse BF16 | 2,939.85 | 2,749.26 | 2,913.54 | 2,713.07 |

These timings include shared-host contention. The paired layer workload does not contain IQ3_XXS. Synthetic and portable checks cover that format.

The first Qwen comparison spent 26.07 and 25.60 ms on placement and 37.91 and 38.32 ms on encoding. Each separate guest required placement of 221,122,560 Qwen weight bytes and 4,839,178,240 Muse weight bytes. The new guest placed these bytes once for the pair. This measures the special case where both numerical results are demanded. Ordinary inference requests only one result per projection. The experiment excludes file authentication, surrounding operations, synchronization, tokenization, sampling and user-visible latency.

## Reproduction

Run the following from the candidate checkout with the project dependencies and Rust targets installed.

```sh
bash tools/check-contractions.sh
node test/contractions.test.mjs
node test/mixed-restart.test.mjs
node test/flow-integrity.test.mjs
```

The portable test executes the Rust reductions on the native host and cross-compiles for Thumb and WASM SIMD128. The JS tests execute the WASM in Node and check the receipts. These checks do not exercise a physical board or browser UI.

For the fresh inputs, use the [clean build procedure](numerical-continuity.md#reproduction-and-limits). Compare the ordered result digests in the new contraction-costs.json with the committed measurement. The benchmark times vary. For the mixed run, use two trusted trees matching [the previous](transport-control.json) and [current](semantic-trunk.json) profiles, each with dependencies installed. The evaluation bundle includes a reverse patch for constructing the earlier tree from a disposable copy of the candidate.

```sh
node tools/mixed-restart.mjs "$WLLAMA_BUILD" "$SCRATCH" \
  '["/path/to/previous","/path/to/current","/path/to/previous"]'
```

The previous tree and the candidate agree on the admitted computational binding. A different layout, authority or numerical domain must be independently admitted. See [checkpoint evidence](restart.md#prism-evidence) for the distinction between local integrity and a Console-verified flow.
