# Qwen release verification

**The release vector passed.** The [measured comparison](verification.json) records one fixed input, the pinned model, both build identities and both distributions. The input is token ID 0 with greedy selection of one token and five returned log probabilities. These are test parameters. Normal requests supply their own prompt and sampling options.

Both hosts selected token 49276. The five candidate IDs, their order and every returned log probability match exactly. Each host repeats the test with the same sampler, excludes the winner in a fresh sampler, appends the original winner to the prompt and repeats that extension. The comparison covers the selected token and the top five scores at every step. This is one checkpoint comparison, so it cannot establish numerical equivalence on every prompt.

Before v0.7.3, the browser computation used a platform dot product for the recurrent key and query projections. The first differing output after sharing activations was the layer-zero gated delta projection. Its first word was `b74ccc6e` in the browser and `b74ccc6d` on Linux, even though the state update agreed. Routing both projections through Verdant’s exact UOR matrix product brought the largest difference in the five returned log probabilities from 0.18720388412475586 to zero. The current shared program implements this contraction with integer limbs. The [two-token regression test](../native/check-products.cpp) reads the state width from GGUF and compares all 16,640 score and state words. They match bit for bit.

## Live prefix measurements

Both hosts returned identical token IDs and top-five log probabilities in all five cases. The uncached two-token browser generation returned the same distributions as the separate first and extension requests. Excluding the original winner tested whether the provider actually ran the new sampler.

| Request | Cached | Evaluated | Selected ID | Chromium | Linux |
| --- | ---: | ---: | ---: | ---: | ---: |
| First request | 0 | 1 | 49276 | 7.40 s | 4.63 s |
| Same prompt | 1 | 0 | 49276 | 62.09 ms | 47.27 ms |
| Exclude first choice | 1 | 0 | 1249 | 61.67 ms | 47.51 ms |
| Append first choice | 1 | 1 | 320 | 5.98 s | 3.68 s |
| Repeat extended prompt | 2 | 0 | 320 | 62.59 ms | 40.82 ms |

These are single observations on a shared Intel Core i7-9850H after loading local weights. Verification and execution of the two modes overlapped on the same machine. Both providers reported 12 workers. The browser derived eight slots of 4,718,592 bytes each at the bridge heap offset of 1,050,016 bytes. CPU load and page residency varied across trials. Linux measures the private socket request through response consumption. Chromium measures the worker request through completion. Download, model startup and chat templating are outside these intervals. The extension still has to evaluate a full new position. These timings cannot predict sustained generation speed.

The [v0.7.0 release](https://github.com/afflom/vtensor-harness/blob/v0.7.0/prism/verification.json) reused every requested view on the repeat. The current release avoids all 976 view requests, so it needs zero worker hits. Its resident weight payload stays available for the next new position.

## NextN prediction

The [direct control](verification.json) and [NextN trial](nextn.json) used the same executable, WebAssembly and weights. The two GGUF headers declare 41 blocks, including one prediction block. The [role inventory](../src/prism/nextn.mjs) binds all 30 prediction tensors across 486,792,192 bytes. Chromium reported the expected role in each run with zero unused-tensor warnings. With drafting active, the target and predictor each started at 512 cells with a logical context of 1,048,576. The predictor's attention and index buffers initially used 1 MiB and 0.25 MiB.

The test used a one-token prompt, greedy generation, eight output tokens and five alternatives per position. With prefix caching disabled, all four runs returned identical selected IDs, ranked candidate IDs and 40 log probabilities. Both hosts reported four proposals, three accepted and one rejected. The eight delivered tokens exhausted the eight-token test reservation. The proposal counters are separate.

| Execution | Linux elapsed | Chromium elapsed |
| --- | ---: | ---: |
| Direct | 25.88 s | 51.57 s |
| NextN | 45.01 s | 51.19 s |

These are single observations including prefill and probability reporting. Some runs overlapped on the same CPU and OS file cache. The direct requests followed the prefix tests while the drafting requests ran after model load. This test establishes agreement for the vector. It cannot isolate the cost of drafting or establish a sustained speedup. Direct execution stays the default.

## Score reporting

A one-step difference in one of the returned binary32 log probabilities occurred even with drafting disabled. Both runtimes now normalize in vocabulary order, accumulate a binary64 sum, break logit ties by token ID and use the same exponential and logarithm for reporting. Requesting a different number of alternatives leaves the reduction order unchanged. This work runs on requests for probability data. It adds cost to the repeated prompts in the table. Historical scores remain attached to the build that measured them.

## Host profiles

The [v0.7.4 measurements](row-comparison.json) cover three experiments on the same machine. Independent diagnostic builds timed 3,096 graph operations per prompt with 12 workers. These measurements include scheduling and memory stalls and exclude graph planning. The shipped provider has no per-operation timing probes.

| Operation | Calls | v0.7.3 | v0.7.4 |
| --- | ---: | ---: | ---: |
| Recurrent gated delta | 30 | 1,721.48 ms | 85.99 ms |
| RMS normalization | 214 | 932.65 ms | 10.07 ms |
| Hyper-connection preprocessing | 80 | 735.96 ms | 45.20 ms |
| Combined | 324 | 3,390.10 ms | 141.25 ms |

The three operations took 95.8% less elapsed time in these traces. Other operations now dominate. Dense matrix products took 1.057 s, unary operations 0.552 s, elementwise multiplication 0.511 s, routed expert products 0.499 s and state-space convolution 0.498 s. Timings of unrelated operations varied across runs.

The four uninstrumented Linux processes used the same local checkpoint, private host libraries, worker grant and one uncached position. The two v0.7.3 runs took 7.300 s and 6.850 s. The two v0.7.4 runs between them took 3.789 s and 3.638 s. Mean prompt time fell from **7.075 s to 3.714 s** (47.5%). Each run returned the same top five scores. Server prompt time excludes launch, weight verification and chat formatting. The OS file cache was shared. These measurements do not predict sustained decoding rates.

The separate matrix fixture supplies 23 sampled rows and seven inputs across 19 type and width combinations. Across two passes per native provider, graph compute and output retrieval took 0.090156 CPU seconds on v0.7.3 and 0.079817 on v0.7.4. The old and new native providers and WebAssembly matched on all 3,059 product words, 16,640 state and score words, and 70 RMS and gated or shared hyper-connection words. The [Verdant checks](products/reference.rs) cover scalar and coordinate decay, replay, cancellation, ties, underflow, gate arithmetic and the existing weight profiles.

The [portable library](products/lib.rs) compiled for Linux x86-64, WebAssembly and bare-metal Thumb. The [driver](../tools/check-host.rs) checked activation identity, successful operations and refused inputs. The [ARM fixture](../tools/check-arm.py) ran the linked Thumb program under Unicorn 2.1.4 with Cortex-M4 floating-point support. It compared 77 output words, including a nonzero state after two steps, with native execution. Every word matched. No physical board was measured. The [Atlas record](atlas.json) binds the formal source separately from the arithmetic evidence.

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

With a retained, fully prepared wllama tree, run `node tools/check-qwen.mjs PATH_TO_TREE` from the repository root. The command checks the native package, runs the [activation comparison](../tools/check-activations.mjs) and [product comparison](../tools/check-products.mjs), and records the results in `.local/qwen-comparison.json`. Then run `node tools/check-qwen.mjs PATH_TO_TREE --nextn` with the same builds and weights. This checks all positions against the direct run and writes `.local/qwen-nextn.json`. The [header check](../tools/check-nextn.mjs) takes the same build path. For the interleaved comparison, run `node tools/check-products.mjs PATH_TO_TREE WEIGHTS_DIRECTORY REFERENCE_PROVIDER_SO` and inspect `.local/qwen-row-cpu.json`. The verified build only copies the reports into this directory after all comparisons pass. The repository tests check the graph, model root, deployed WebAssembly digest, distributions and traffic counters.
