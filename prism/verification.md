# Qwen release verification

**The release vector passed.** The [measured comparison](verification.json) records one fixed input, the pinned model, both build identities and both distributions. The input is token ID 0 with greedy selection of one token and five returned log probabilities. These are test parameters. Normal requests supply their own prompt and sampling options.

Both hosts selected token 49276. The five candidate IDs, their order and every returned log probability match exactly. Each host repeats the test with the same sampler, excludes the winner in a fresh sampler, appends the original winner to the prompt and repeats that extension. The comparison covers the selected token and the top five scores at every step. This is one checkpoint comparison, so it cannot establish numerical equivalence on every prompt.

Before v0.7.3, the browser computation used a platform dot product for the recurrent key and query projections. The first differing output after sharing activations was the layer-zero gated delta projection. Its first word was `b74ccc6e` in the browser and `b74ccc6d` on Linux, even though the state update agreed. Routing both projections through Verdant’s exact UOR matrix product brought the largest difference in the five returned log probabilities from 0.18720388412475586 to zero. The current shared program implements this contraction with integer limbs. The [two-token regression test](../native/check-products.cpp) reads the state width from GGUF and compares all 16,640 score and state words. They match bit for bit.

## Live prefix measurements

Both hosts returned identical token IDs and top-five log probabilities in all six cases. The uncached two-token browser generation returned the same distributions as the separate first and extension requests. Excluding the original winner tested whether the provider actually ran the new sampler.

| Request | Cached | Evaluated | Selected ID | Chromium | Linux |
| --- | ---: | ---: | ---: | ---: | ---: |
| First request | 0 | 1 | 49276 | 4.23 s | 2.71 s |
| Same prompt | 1 | 0 | 49276 | 2.69 ms | 2.82 ms |
| Exclude first choice | 1 | 0 | 1249 | 2.57 ms | 2.87 ms |
| Exclude first choice, show one rank | 1 | 0 | 1249 | 2.45 ms | 2.95 ms |
| Append first choice | 1 | 1 | 320 | 3.09 s | 1.42 s |
| Repeat extended prompt | 2 | 0 | 320 | 2.40 ms | 2.47 ms |

These are single observations on a shared Intel Core i7-9850H after loading local weights. Build and fixture work overlapped with part of the Linux run. Both providers reported 12 workers. The browser derived eight slots of 3,604,480 bytes each at the bridge heap offset of 1,050,016 bytes. CPU load and page residency varied across trials. Linux measures the private socket request through response consumption. Chromium measures the worker request through completion. Download, model startup and chat templating are outside these intervals. The extension still has to evaluate a full new position. These timings cannot predict sustained generation speed.

The [v0.7.0 release](https://github.com/afflom/vtensor-harness/blob/v0.7.0/prism/verification.json) reused every requested view on the repeat. The current release avoids all 976 view requests, so it needs zero worker hits. Its resident weight payload stays available for the next new position.

## Direct execution and score reporting

The [v0.7.5 comparison](https://github.com/afflom/vtensor-harness/blob/v0.7.5/prism/verification.md#nextn-prediction) found no consistent advantage to drafting. It also prevented reuse of the live target row. Both applications now use the target network alone. The GGUF headers identify 40 target blocks and one prediction block. The [inventory](../src/prism/nextn.mjs) verifies all 30 prediction tensors spanning 486,792,192 bytes during the page planning pass. Their indexed experts remain covered by the catalog and cannot consume worker views. With these experts excluded, planned worker payload fell from 421,527,840 bytes to 407,372,064 bytes. The largest requested workspace fell from 4,718,592 to 3,604,480 bytes. The eight-slot ring follows this smaller workspace. Total process memory also includes runtime and operating system allocations.

With probability reporting enabled, both applications retain the requested alternatives and the sampled score. A heap ranks candidates by logit and breaks ties by token ID. The vocabulary sum still includes every candidate in its original order. An exact repeat reuses one binary64 sum alongside the live row. The request uses its own sampler. A cache miss requires a new sum. Post-sampling probabilities still come from the sampler.

The [release vector](verification.json) includes a separate uncached eight-token run with five alternatives per position. All 40 scores and all eight chosen IDs matched across both hosts and v0.7.7. The run took 13.43 s on Linux and 24.72 s in Chromium, including prefill. The narrow resampling test excludes the winner and requests only one alternative. It checks the selected token’s probability against the wider ranking even though that token falls outside the displayed list.

## What the 48 input positions reused

The coding request used the checkpoint chat template and tokenizer. Its 48 positions referenced 34 distinct rows in the 248,320-entry token embedding table. The [embedding check](../tools/check-embeddings.mjs) reads the PLE metadata from GGUF and reconstructs every bigram and trigram lookup, including the EOS boundary rule. The 768 selections resolved to 664 distinct row addresses. That gives 104 repeats. The worker reported 164 hits across all requested views, including experts. The browser read 4,677,291,696 bytes from the local snapshot. Of the 11,671 reads into the ring, 2,274 used addresses already known to the store. Knowing an address can save a lookup while the payload itself still needs to move.

A token row is reusable wherever its ID appears. A PLE row depends on its window. The state passed to the next position also depends on the entire preceding sequence. The trial had no live prefix. Both hosts evaluated all 48 positions and agreed on token 71093 and all five reported scores. The request through the first prediction took 44.78 s on Linux and 87.19 s in Chromium. This test checks numerical agreement on the first prediction. It does not assess a complete answer.

The sequence planner no longer splits a fixed suffix off every prompt. Native vTensor shares the post gate across a stream and reads residuals in model order. Chromium uses the same rotary spectrum and indexer products. Sparse attention resolves live cells from the selected pools and incomplete tail once per query, in ascending storage order. The earlier browser path visited the tail backwards, which changed rounding in the online attention sum.

The [interleaved Linux comparison](prefill-comparison.json) used the same rebuilt host, token IDs, weights and workers for both providers. Server prompt time averaged **41.25 s with v0.7.7 and 29.84 s with v0.7.8**. Each provider ran twice. The scores matched in all four runs. The comparison isolates the provider change under variable machine load. All four runs use the revised scheduler.

In an agent pipeline, an exact repeat of a completed greedy job reuses the answer and receipt by full input address. A changed file, role or task requires its own result. This avoids running the entire generation again while retaining the original usage for audit.

## Activation and weight transfer measurements

The [four Linux runs](map-comparison.json) used the same checkpoint, server, 12 workers and single uncached input position. The v0.7.7 provider ran first and last (1.668 s and 1.597 s). The v0.7.6 provider ran in between (2.708 s and 2.582 s). The top five scores were identical. Mean server prompt time fell from **2.645 s to 1.632 s** (38.3%). This isolates the provider change from prompt formatting, model loading and shard verification. Two samples per build cannot establish sustained performance.

The [activation comparison](activations.json) now covers broadcast addition, repeat, concatenation, scaling, post-gate residuals with and without mixing, and causal attention alongside the existing gates, nonlinearities and convolution. All 422,094 words agreed across the previous Linux provider, the current Linux provider and WebAssembly. To include the previous provider in the comparison, run `node tools/check-activations.mjs PATH_TO_TREE PREVIOUS_PROVIDER_SO` with the same prepared build tree.

On the first browser request, 382,107,936 of 407,372,064 bytes (93.8%) reached the worker in the original source buffers. This avoids a copy after the verified ring placement. Coalesced or split payloads still require independent output buffers. The transfer count measures bytes, not elapsed time.

## Host profiles

The [v0.7.4 measurements](row-comparison.json) cover three experiments on the same machine. Independent diagnostic builds timed 3,096 graph operations per prompt with 12 workers. These measurements include scheduling and memory stalls and exclude graph planning. The shipped provider has no per-operation timing probes.

| Operation | Calls | v0.7.3 | v0.7.4 |
| --- | ---: | ---: | ---: |
| Recurrent gated delta | 30 | 1,721.48 ms | 85.99 ms |
| RMS normalization | 214 | 932.65 ms | 10.07 ms |
| Hyper-connection preprocessing | 80 | 735.96 ms | 45.20 ms |
| Combined | 324 | 3,390.10 ms | 141.25 ms |

The three operations took 95.8% less elapsed time in these traces. In that profile, other operations dominated. Dense matrix products took 1.057 s, unary operations 0.552 s, elementwise multiplication 0.511 s, routed expert products 0.499 s and state-space convolution 0.498 s. Timings of unrelated operations varied across runs.

The four uninstrumented Linux processes used the same local checkpoint, private host libraries, worker grant and one uncached position. The two v0.7.3 runs took 7.300 s and 6.850 s. The two v0.7.4 runs between them took 3.789 s and 3.638 s. Mean prompt time fell from **7.075 s to 3.714 s** (47.5%). Each run returned the same top five scores. Server prompt time excludes launch, weight verification and chat formatting. The OS file cache was shared. These measurements do not predict sustained decoding rates.

The separate matrix fixture supplies 23 sampled rows and seven inputs across 19 type and width combinations. Across two passes per native provider, graph compute and output retrieval took 0.090156 CPU seconds on v0.7.3 and 0.079817 on v0.7.4. The old and new native providers and WebAssembly matched on all 3,059 product words, 16,640 state and score words, and 70 RMS and gated or shared hyper-connection words. The [Verdant checks](products/reference.rs) cover scalar and coordinate decay, replay, cancellation, ties, underflow, gate arithmetic and the existing weight profiles.

The [portable library](products/lib.rs) compiled for Linux x86-64, WebAssembly and bare-metal Thumb. The [driver](../tools/check-host.rs) checked activation identity, successful operations and refused inputs. The [ARM fixture](../tools/check-arm.py) ran the linked Thumb program under Unicorn 2.1.4 with Cortex-M4 floating-point support. It compared 77 output words, including a nonzero state after two steps, with native execution. Every word matched. No physical board was measured. The [Atlas record](atlas.json) binds the formal source separately from the arithmetic evidence.

## Token rows and prefix reuse

The packaged agent evaluated the task `JS: [2,3].map(x=>x*x)? Array only.` with the system message `Answer with JSON.` and reasoning disabled. Its usage showed 48 prompt positions and zero cached prefix positions. Replaying the same request through the private host’s chat template and tokenizer produced **34 distinct IDs across those 48 positions**. The newline alone occurred seven times. Every ID indexes an existing 2,048-component row of the checkpoint’s 248,320-row input table.

The [additional embedding table](../src/prism/context.mjs) depends on neighboring IDs. This GGUF declares eight heads each for bigrams and trigrams. Applying its multipliers, EOS rule, offsets and vocabulary sizes to the same prompt yields 768 row selections and 664 distinct rows. These are calculated indices. They do not measure physical reads. A [browser gather](../src/prism/gather.mjs) requests each missing row once in a batch and places it wherever needed. A repeated row does not establish equality of the preceding attention or recurrent state. Only valid sequence reuse counts toward cached prompt positions.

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

With a retained, fully prepared wllama tree, run `node tools/check-qwen.mjs PATH_TO_TREE` from the repository root. The command checks the native package, runs the [activation comparison](../tools/check-activations.mjs) and [product comparison](../tools/check-products.mjs), and records the results in `.local/qwen-comparison.json`. The [header check](../tools/check-nextn.mjs) takes the same build path. For the interleaved comparison, run `node tools/check-products.mjs PATH_TO_TREE WEIGHTS_DIRECTORY REFERENCE_PROVIDER_SO` and inspect `.local/qwen-row-cpu.json`. The verified build only copies the reports into this directory after all comparisons pass. The repository tests check the graph, model root, deployed WebAssembly digest, distributions and traffic counters.
