# Qwen release verification

**The release vector passed.** The [measured comparison](verification.json) records one fixed input, the pinned model, both build identities and both distributions. The input is token ID 0 with greedy selection of one token and five returned log probabilities. These are test parameters. Normal requests supply their own prompt and sampling options.

Both hosts selected token 49276. The five candidate IDs, their order and every returned log probability match exactly. Each host repeats the test with the same sampler, excludes the winner in a fresh sampler, appends the original winner to the prompt and repeats that extension. The comparison covers the selected token and the top five scores at every step. This is one checkpoint comparison, so it cannot establish numerical equivalence on every prompt.

The previous browser computation used a platform dot product for the recurrent key and query projections. The first differing output after sharing activations was the layer-zero gated delta projection. Its first word was `b74ccc6e` in the browser and `b74ccc6d` on Linux, even though the state update agreed. Routing both projections through Verdant’s exact UOR matrix product brought the largest difference in the five returned log probabilities from 0.18720388412475586 to zero. The [two-token regression test](../native/check-products.cpp) reads the state width from GGUF and compares all 16,640 score and state words. They match bit for bit.

## Live prefix measurements

Both hosts returned identical token IDs and top-five log probabilities in all five cases. The uncached two-token browser generation returned the same distributions as the separate first and extension requests. Excluding the original winner tested whether the provider actually ran the new sampler.

| Request | Cached | Evaluated | Selected ID | Chromium | Linux |
| --- | ---: | ---: | ---: | ---: | ---: |
| First request | 0 | 1 | 49276 | 11.69 s | 36.48 s |
| Same prompt | 1 | 0 | 49276 | 16.68 ms | 7.43 ms |
| Exclude first choice | 1 | 0 | 1249 | 14.77 ms | 7.87 ms |
| Append first choice | 1 | 1 | 320 | 11.57 s | 28.84 s |
| Repeat extended prompt | 2 | 0 | 320 | 13.97 ms | 7.81 ms |

These are single observations on a shared Intel Core i7-9850H after loading local weights. A separate local Qwen reviewer ran concurrently. Each host ran in its own interval, with different CPU and page residency conditions. Linux measures the private socket request through response consumption. Chromium measures the worker request through completion. Download, model startup and chat templating are outside these intervals. The extension still has to evaluate a full new position. These timings cannot predict sustained generation speed.

The [v0.7.0 release](https://github.com/afflom/vtensor-harness/blob/v0.7.0/prism/verification.json) reused every requested view on the repeat. The current release avoids all 976 view requests, so it needs zero worker hits. Its resident weight payload stays available for the next new position.

## Where weight reuse saved CPU time

The [row comparison](row-comparison.json) checks the v0.7.1 and v0.7.2 native providers against WebAssembly. Each pass used 23 rows and seven inputs for each of 19 type and width combinations from the checkpoint. All 3,059 products and 16,640 recurrent words were identical. In separate processes, the order was current, previous, previous, current. The two passes per library totaled **0.905006 CPU seconds on v0.7.1 and 0.171663 on v0.7.2**, an 81% reduction for this sample. The interval covers the matrix graph and output retrieval. The sample weights each shape equally and does not represent an entire forward pass.

A separate full-checkpoint check changed only the native provider library in fresh processes. It used the same local model, host libraries and uncached test vector. Server-reported prompt times in order were **54.26 s (previous), 26.61 s (current), 38.53 s (current), 58.42 s (previous)**. The mean fell from 56.34 s to 32.57 s. The winning ID and top-five log probabilities matched the release vector each time. These four samples shared the OS file cache and ran alongside another local inference job. They measure one new input position, with no evidence for long-prompt throughput or sustained decoding.

For Q4_K, Q5_K and Q6_K, the native provider prepares each packed block once for the compatible inputs in a worker segment. A single new position offers less sharing than a batch. Contiguous F32 rows use the typed row planner. BF16 and strided inputs preserve the prescribed conversions and gather each activation column once for all rows. Routing BF16 through the contiguous F32 path changed all 161 sampled BF16 results, so that path was rejected.

The [portable library](products/lib.rs) cross-compiled for Linux x86-64, WebAssembly and bare-metal Thumb. The [reference checks](products/reference.rs) exercise half-precision scales, grouped blocks and dense widths. The [LexLean Atlas record](atlas.json) identifies the formal source. The cross-build does not measure a board or establish an inference theorem.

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
