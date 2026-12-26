# Qwen release verification

**The release vector passed.** The [measured comparison](verification.json) records one fixed input, the pinned model, both build identities and both distributions. The input is token ID 0 with greedy selection of one token and five returned log probabilities. These are test parameters. Normal requests supply their own prompt and sampling options.

Both hosts selected token 49276. The five candidate IDs, their order and every returned log probability match exactly. Each host repeats the test with the same sampler, excludes the winner in a fresh sampler, appends the original winner to the prompt and repeats that extension. The comparison covers the selected token and the top five scores at every step. This is one checkpoint comparison, so it cannot establish numerical equivalence on every prompt.

The previous browser computation used a platform dot product for the recurrent key and query projections. The first differing output after sharing activations was the layer-zero gated delta projection. Its first word was `b74ccc6e` in the browser and `b74ccc6d` on Linux, even though the state update agreed. Routing both projections through Verdant’s exact UOR matrix product brought the largest difference in the five returned log probabilities from 0.18720388412475586 to zero. The [two-token regression test](../native/check-products.cpp) reads the state width from GGUF and compares all 16,640 score and state words. They match bit for bit.

## Live prefix measurements

Both hosts returned identical token IDs and top-five log probabilities in all five cases. The uncached two-token browser generation returned the same distributions as the separate first and extension requests. Excluding the original winner tested whether the provider actually ran the new sampler.

| Request | Cached | Evaluated | Selected ID | Chromium | Linux |
| --- | ---: | ---: | ---: | ---: | ---: |
| First request | 0 | 1 | 49276 | 9.16 s | 7.88 s |
| Same prompt | 1 | 0 | 49276 | 12.90 ms | 7.50 ms |
| Exclude first choice | 1 | 0 | 1249 | 11.74 ms | 7.18 ms |
| Append first choice | 1 | 1 | 320 | 8.78 s | 9.08 s |
| Repeat extended prompt | 2 | 0 | 320 | 23.80 ms | 7.42 ms |

These are single observations on a shared Intel Core i7-9850H after loading local weights. The UI build and independent fixture ran during parts of the comparison. Both providers reported 12 workers. The browser derived eight slots of 4,718,592 bytes each at the bridge heap offset of 1,050,016 bytes. Each host ran in its own interval, with different CPU and page residency conditions. Linux measures the private socket request through response consumption. Chromium measures the worker request through completion. Download, model startup and chat templating are outside these intervals. The extension still has to evaluate a full new position. These timings cannot predict sustained generation speed.

The [v0.7.0 release](https://github.com/afflom/vtensor-harness/blob/v0.7.0/prism/verification.json) reused every requested view on the repeat. The current release avoids all 976 view requests, so it needs zero worker hits. Its resident weight payload stays available for the next new position.

## Host profiles

The [measurement file](row-comparison.json) records three different experiments. The diagnostic builds timed each native graph operation separately, with 3,096 invocations in each run. The launcher selected six workers in v0.7.2 and the available twelve in v0.7.3. These elapsed times include scheduling and memory stalls. Changes in host load and file residency affect them. The released provider contains no per-node timing probes.

| Operation on the same single-position input | v0.7.2 | v0.7.3 |
| --- | ---: | ---: |
| F32 row selection and copy | 4.357 s | 0.131 s |
| Routed IQ3_S and IQ3_XXS expert products | 4.001 s | 0.404 s |
| BF16 matrix products | 2.133 s | 0.174 s |
| Q8_0 matrix products | 0.749 s | 0.247 s |
| Gated delta network | 2.000 s | 1.721 s |
| RMS normalization | 0.794 s | 0.933 s |
| DSV4 hyper-connection preprocessing | 0.624 s | 0.736 s |

Dense disjoint transfers use validated spans. BF16 identity conversions use the certified row boundaries. The host prepares signed expert coefficients and Q8 scales once per compatible worker segment. Gated delta state projections still require exact UOR products. Normalization and hyper-connection preprocessing took longer in this diagnostic run. The observations give no basis for claiming zero latency or a sustained generation rate.

The separate matrix fixture sends 23 sampled rows and seven inputs across 19 type and width combinations. Two passes per native library took **0.094003 CPU seconds on v0.7.2 and 0.063888 on v0.7.3**. All 3,059 products and 16,640 recurrent words matched across the two providers and WebAssembly. This fixture gives every shape equal weight. Its CPU time covers graph computation and output retrieval only.

The full-checkpoint experiment compared the same private host libraries with the old and new provider and worker plans. The four prompt times with concurrent build work were 29.68 s (previous), 9.18 s (current), 6.42 s (current) and 21.77 s (previous). Each process used the same local checkpoint, one uncached position and the same top-five result. The OS file cache was shared. Each timing starts after model loading.

With no other harness builds or local reviewers active, the second series in the same order took **16.59 s, 5.63 s, 6.11 s and 17.50 s**. The mean for v0.7.2 was 17.05 s. The mean for v0.7.3 was 5.87 s, a 65.6% reduction. These independent single-position measurements exclude launch, checksum verification and chat formatting. They are separate from the browser comparison. The test harness also exercised nonzero indices, padding, signed zero and reshaped copies against both native providers.

The [portable library](products/lib.rs) cross-compiled for Linux x86-64, WebAssembly and bare-metal Thumb. A local driver checked the JS and Rust provider encoding, five signed input vectors and two refusal paths. The [reference checks](products/reference.rs) exercise all binary16 scale patterns, grouped blocks, expert grids, Q8_0 and dense widths against Verdant. The [Atlas record](atlas.json) identifies the formal source. Cross-compilation does not establish physical board performance.

## Work measured

| Observation | First pass | Identical repeat |
| --- | ---: | ---: |
| Prompt positions evaluated per host | 1 | 0 |
| Requested expert and embedding views | 976 | 0 |
| Bytes requested by browser GGML | 407,372,064 | 0 |
| Bytes read from the backing snapshot | 407,372,064 | 0 |
| Bytes delivered to the worker for those views | 407,372,064 | 0 |
| Worker hits | 0 | 0 |
| Worker payload bytes held after completion | 407,372,064 | 407,372,064 |

* One immutable snapshot covers 18,543,226,176 bytes. Initial browser verification reads 5,054,344,512 bytes. This defers 72.74% of verification to addressed reads. The download size is unchanged. The complete catalog binds 31,488 expert leaves. The native executable still verifies both complete shards.
* The comparison uses the real checkpoint in Chromium from local files and the native package's verified host through a private Unix socket. Counts measure snapshot reads and worker transfers. Operating system disk traffic, network traffic, GGML scratch writes, and total process memory are separate measurements. New routing selections can miss the retained set.
* In a controlled replay of 960 expert selections, changing one of eight selections per active tensor gave 840 worker hits and 50,921,472 bytes of fresh data. This replay isolates transport. It makes no prediction about routing in a conversation.
* The CPU product check reads the GGUF tensor widths, obtains row sizes from GGML and sends identical binary32 activations to both targets. All 3,059 sampled outputs matched bit for bit across 19 type and width combinations. The nonzero counts before the symmetric quantization fix were 644 Q8_0 and 161 IQ4_NL differences. This check does not cover every graph operation or every input.
* The [activation comparison](activations.json) samples SiLU, sigmoid, softplus and SwiGLU on both providers. Widths start at the model's embedding width and cover every binary32 SIMD128 tail length. Across 32,744 results there were zero differing words. On the full-width vector before sharing the evaluators, SiLU, sigmoid and softplus differed at 517, 1 and 360 positions respectively. Importing Verdant's scalar SiLU alone also failed. vTensor uses its typed vector program for complete groups and the scalar evaluation for each remaining position.
* A separate test of dense and routed native products compared 48 cases with the v0.7.0 provider. Broadcast, distinct, repeated and masked selections gave byte-identical output. Shared-machine timings varied. No throughput improvement is inferred.
* [Native page residency](../native/check-pages.cpp) used the platform page size and mincore. Zero pages were resident at allocation, two after writes, and zero after clear. The address remained stable. In the [browser fixture](../pages/check-inference.html), paged and resident inference returned identical text for a 2,102-token prompt. A second fixture check repeated a five-token prompt with zero prefill. Changing the last word reused three tokens and evaluated two. The scores matched an independent pass that evaluated all five. Both Qwen runtimes reported the model’s 1,048,576-token context. Neither test establishes physical capacity for a full window.
* Prism verified the graph and flow. The portable guest replays 15 admission cases. Its compute unit is an output token. Confirmed usage and transfer counters are separate from a reservation. This is not a count of CPU instructions, native page faults or recurrent state mutations.

## Reproduce

Build the native executable as described in the [build instructions](../README.md#build-and-verification). Activate the pinned Emscripten environment and install the Playwright Chromium binary for the upstream chat build. Run `npm run pages:build -- --verify`. To include the synthetic browser check, set `PAGING_FIXTURE` to the pinned stories260K GGUF fixture. The optional fixture runs headless and closes its local server on completion.

With a retained, fully prepared wllama tree, run `node tools/check-qwen.mjs PATH_TO_TREE` from the repository root. The command checks the native package, runs the [activation comparison](../tools/check-activations.mjs) and [product comparison](../tools/check-products.mjs), and records the results in `.local/qwen-comparison.json`. For the interleaved comparison, run `node tools/check-products.mjs PATH_TO_TREE WEIGHTS_DIRECTORY REFERENCE_PROVIDER_SO` and inspect `.local/qwen-row-cpu.json`. The verified build only copies the reports into this directory after all comparisons pass. The repository tests check the graph, model root, deployed WebAssembly digest, distributions and traffic counters.
