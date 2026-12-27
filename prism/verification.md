# Qwen release verification

**The release vector passed.** The [measured comparison](verification.json) records one fixed input, the pinned model, both build identities and both distributions. The input is token ID 0 with greedy selection of one token and five returned log probabilities. These are test parameters. Normal requests supply their own prompt and sampling options.

Both hosts selected token 49276. The five candidate IDs, their order and every returned log probability match exactly. Each host repeats the test with the same sampler, excludes the winner in a fresh sampler, appends the original winner to the prompt and repeats that extension. The comparison covers the selected token and the top five scores at every step. This is one checkpoint comparison, so it cannot establish numerical equivalence on every prompt.

Before v0.7.3, the browser computation used a platform dot product for the recurrent key and query projections. The first differing output after sharing activations was the layer-zero gated delta projection. Its first word was `b74ccc6e` in the browser and `b74ccc6d` on Linux, even though the state update agreed. Routing both projections through Verdant’s exact UOR matrix product brought the largest difference in the five returned log probabilities from 0.18720388412475586 to zero. The current shared program implements this contraction with integer limbs. The [two-token regression test](../native/check-products.cpp) reads the state width from GGUF and compares all 16,640 score and state words. They match bit for bit.

## Console tensor component

Prism Console validated all twelve facets of the [numerical model](computation.json). Its 1,420-byte import-free guest has ten permitted and sixty refused state/event combinations. The [tests](../test/computation.test.mjs) replay the ten successful transitions and the refused settlement of a witnessed result from the sandbox, then exhaust the local relation. The signed byte vectors `[-4, 4, -4, 4]` and `[1, -1, -128, 127]` produced **1012** in Console and locally.

The [host adapter](../tools/console-fold.rs) imports that same guest function by value. It decodes both IQ3 grids, restores group multipliers and preserves the binary32 accumulation order. All [8,388,608 four-lane contributions](computation-fold.json) ran locally through the guest. The independent row decoder agreed on 131,072 blocks and every corresponding ordered prefix. These are deterministic numerical fixtures. Console has not loaded a Qwen checkpoint or served a full generation.

The [dependency flow](computation-flow.json) binds the guest, grant integration, measurement and numerical probes. Prism verified it with zero contradictions. The [lifetime description](lifetime.md#verified-tensor-settlement) explains which checks the host must perform.

```sh
bash tools/check-computation.sh
node tools/measure-computation.mjs
node --test test/computation.test.mjs test/computation-grant.test.mjs
node tools/computation-contract.mjs
```

The final command emits the input for `prism_flow_run`. Verify its checkpoint through `prism_flow_verify`. The numerical guest uses bit selection and signed place values in the admitted expression language. No MCP round trip occurs in the reduction loop.

## Activation-dependent contributions in the v0.7.22 candidate

[Chapter 18 of UOR Reader](https://afflom.github.io/uor-reader/chapters/18/) describes a change of coordinates that preserves each contribution and its consumer. The [portable route program](products/disclosed.rs) uses that principle to change the loop order. It visits an activation block, the selected experts in order, then both gate and up. Each output retains its own accumulator. No consumer advances to the next activation block early.

The integer view under the admitted grid identifies a signed coefficient vector and the ordered Q8 bytes it acts on. The two halves use ordered symbol pairs and their corresponding Q8 pairs. Scalar products come from the finite signed basis. The route addresses those same terms through an activation column and a signed code. A column covers the first through last block that can request its coordinate. Disjoint intervals share storage. Different entries cannot replace each other during a live interval. The consumer applies its own odd multiplier, block scale, activation scale and final normalization. Down depends on the transformed intermediate and shares only the route.

The [Prism checkpoint](contribution-flow.json) binds the selection, program, basis and measurement. Both folds precede retirement. Prism verified the declared dependencies. Numerical equivalence was checked separately.

### Orientation and the cost of resolving equivalent terms

For an exact integer dot product the all-lane sign complement negates the answer. The [scheduler](products/disclosed.rs) chooses the sign mask whose final bit is clear. Its other three bits index eight canonical contributions. This preserves lane correspondence even when an input byte equals −128. The sign is restored on the integer result before multiplying by the consumer's odd factor. The original float scale operations and per-row accumulation order are unchanged.

Run `node tools/measure-consequences.mjs BUILD` with the built browser workspace and the local checkpoint. The [measured route](consequences.json) uses sixteen verified GGUF leaves for the first layer of the last complete recorded decode selection. The test uses two deterministic synthetic Q8 activations. Each traversal was timed in each position in both directions, giving twelve samples per host. The route is already resident when the test begins. The input transport to the test worker, model acquisition, independent oracle and application orchestration are excluded.

Of 4,194,304 vector requests, 2,275,832 signed coordinates reduced to **1,556,758 canonical coordinates**. On-demand substitution evaluated exactly this set and required no pair table. Parallel sign construction generated all 2,097,152 canonical table values, including 540,394 unused entries. The additional work removed per-request tests and enabled direct indexing. Mirrored lookup publishes both signs together. This trades storage for fewer instructions in the inner loop.

| Strategy | Native mean | Chromium SIMD128 mean | Native workspace |
| --- | ---: | ---: | ---: |
| Direct rows | 11.61 ms | 12.70 ms | 106,496 B |
| Signed vectors and pairs | 54.64 ms | 67.55 ms | 1,417,216 B |
| Canonical on demand | 40.37 ms | 53.83 ms | 630,784 B |
| Parallel canonical table | 16.25 ms | 18.42 ms | 630,784 B |
| Mirrored signs | 10.95 ms | 16.00 ms | 1,155,072 B |
| Mirrored signs with resident indices | 6.39 ms | 8.33 ms | 10,330,112 B |

The means include table construction, workspace acquisition, contraction and scratch release. Each first-use quote adds shared route planning and any required index preparation. Native preparation took 5.50 ms and Chromium preparation took 15.40 ms. The index consumes 9,175,040 bytes for this selection. [Provider lifetime accounting](lifetime.md) charges those bytes while retained. Capacity in the test accommodates all six alternatives. The selector rejects any quote whose full footprint and competing reservations exceed its grant.

On first use native chose mirrored lookup at 11.14 ms and Chromium chose direct rows at 13.49 ms including planning. The [other balanced trial](contribution-repeat.json) made the same first-use choices. Both trials chose prepared indices on both hosts when already resident. The changed activation ran against that view without rebuilding weight coordinates.

A separate pilot on the same leaves prepared [signed ranks](products/symbols.rs) in 7.54 ms on native and 10.14 ms on Chromium. Resident contraction including the 2,080-byte activation transformation averaged 1.05 ms on AVX2 and 3.06 ms on SIMD128. The repeat measured 1.05 ms and 3.22 ms respectively. Each host checked 131,072 integer blocks across the two activations before scaling and compared the ordered outputs with the reference. The pilot ran after the six-way comparison and was excluded from its selector. These are isolated kernel timings.

The [ordered fold](products/ordered.rs) also consumed the sixteen independent digests obtained from the authenticated gate and up catalog. Each host bound two deterministic Q8 positions as one prompt group and published ranks while contracting. A second plan reversed the inputs and consumed the published, separately sealed and original encoded views. All 65,536 output words per host matched direct arithmetic. This untimed test uses real weights and synthetic activations. It excludes chat, checkpoint discovery and provider orchestration.

Each oriented method agreed with direct arithmetic on 65,536 integer blocks before scaling and on all 8,192 final rows. Native and Chromium matched on 16,384 binary32 output words across both activations. The [Prism flow](contribution-flow.json) binds activation provenance, canonical coordinates, orientation and ordered consumers. Its verification covers declared dependencies. The numerical checks run separately.

Run `node tools/check-portable.mjs` to exercise mixed IQ3 grids, reordered legs, signed scales, nonadjacent activation reuse and capacity decisions. Native and SIMD128 WebAssembly matched on 13,056 output words, including a changed route with a new encoded projection, borrowed leaves, reordered consumers and independent row partitions. The separate Cortex-M4 emulation below exercises selected operations on synthetic operands.

### Browser signed words and recurrent factors

The [browser comparison](browser-fold.json) holds the JavaScript entry points, weights, request and worker count fixed. It supplies local checkpoint files to fresh Chromium processes. Only the compiled CPU worker changes. The public cache discovery and download path is outside this measurement.

The [compact kernel](../tools/packed-simd.rs) uses the same [signed IQ3 basis](products/packed.rs) as the native gather. A word represents four signed coefficients independently of expert or projection. An encoded expert already in the provider heap is a directly executable input. No expanded copy is retained. Each Q8 input is consumed in its original order, with no even/odd staging pass. Four products fit one signed 16-bit lane by the checked bounds of both grids. A signed dot applies the group factor in 32-bit lanes. Only the complete integer block receives its floating scales, followed by the original row order and normalization.

For a newly encountered tile shape the [worker](../tools/browser-fold.patch) times the existing row, activation dictionary and compact fold in forward and reverse order. It compares each answer against direct arithmetic before caching the worker-local choice. This includes the extra cost of the first comparison. A cached choice holds no activation pointer. Gate and up share the graph's encoded activation and selection. Down retains its own intermediate input. The resolved SiLU and SwiGLU instructions use the same [vTensor lowering](../native/resolve-vector.mjs) as Linux, with the original scalar tail.

The [recurrent build](../tools/browser-factors.patch) adds the [signed exact reduction](products/radix.rs). A head resolves its key and query once per transition. Replay resolves the key alone. The graph planner and the executing thread call the same sizing function, which charges decay scratch and both factor arrays before any optional snapshot workspace. Factors expire at the transition. State decay, correction, update, and score remain in causal order.

The [SIMD128 check](../tools/check-browser-fold.sh) compared 131,072 blocks and their ordered accumulation prefixes with the original expansion. The [browser score check](browser-scores.json) matched all 17 tested positions against the native reference, including cached and uncached evaluations, resampling and a 48-position coding prompt. The independent product fixtures agreed on 3,059 products, 16,640 recurrent words and 70 RMS and hyper-connection words. The [Prism flow](browser-fold-flow.json) binds the source and measurement dependencies. It cannot certify performance.

| Worker in trial order | First text (s) | Complete (s) | Tokens/s | CPU to first text (s) | CPU per decode step (s) | Process reads (GB) | Materialization (s) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| baseline | 58.30 | 102.92 | 0.422 | 321.60 | 8.04 | 11.13 | 25.99 |
| compact | 66.62 | 108.04 | 0.406 | 318.47 | 7.34 | 13.26 | 28.19 |
| recurrent | 48.57 | 78.13 | 0.639 | 292.42 | 7.24 | 8.74 | 22.30 |
| recurrent | 59.05 | 102.24 | 0.403 | 301.75 | 7.49 | 12.97 | 26.13 |
| baseline | 54.83 | 85.84 | 0.607 | 318.14 | 7.66 | 10.20 | 23.74 |

Every run returned `[x**3 for x in range(17) if x % 2 != 0]` with 87 input and 21 generated positions. The recurrent worker averaged 53.81 seconds through first text and 90.18 seconds to completion. The baseline averaged 56.57 seconds and 94.38 seconds. CPU cost decreased in both pairs, averaging 7.1% less through first text and 6.1% less per decode step. The reverse pair took longer on the recurrent worker. The measurements provide no reliable latency win. The compact-only row is one exploratory trial. It cannot isolate the contribution of each change.

All five processes requested exactly 6,790,053,888 first-encounter expert bytes and 2,288,066,560 repeated bytes. They borrowed 5,123,612,672 bytes directly. No repeated leaf required verification. Linux process reads varied between 8.74 and 13.26 GB. This includes read-ahead and excludes filesystem cache hits. The browser measured 19 complete positions of expert traffic after visible text, with a mean 141.76 MB read per position. Receipt counters measure API traffic. Elapsed time, CPU time and materialization intervals overlap.

**Release decision.** Keep these as measured workers until the change consistently improves real prompts. Neither kernel reduces the cost of a missing executable view. An additional expanded copy would compete with verified resident leaves. These measurements do not justify retaining one. The comparison covers the worker executing browser inference through the local checkpoint fixture. It establishes neither full-context memory safety nor a public Pages session.

To reproduce from this revision, preserve a complete baseline Pages build tree before applying the first patch to a disposable copy. Use the pinned Rust and Emscripten toolchains and the local checkpoint. Each worker build below updates the disposable tree. Save the intermediate WASM before the next build. The [comparison driver](../tools/compare-browser-fold.sh) uses the baseline's JavaScript for all workers.

```sh
bash tools/check-browser-fold.sh
bash tools/build-browser-fold.sh "$scratch"
cp "$scratch/esm/wasm/wllama.wasm" "$compact"
bash tools/build-browser-factors.sh "$scratch"
node tools/check-activations.mjs "$scratch"
node tools/check-products.mjs "$scratch" "$weights"
bash tools/compare-browser-fold.sh "$baseline" "$compact" "$scratch/esm/wasm/wllama.wasm" "$out"
```

### Where the browser actually restores an expert

The recurrent worker reproduced every entry of the [route trace](route-sample.json) in a separate instrumented run. The [phase analysis](../tools/route-phases.mjs) counts complete expert projections from the end using the checkpoint geometry and the actual number of predicted positions. It checks the logical and physical totals against the two fresh [browser observations](browser-transit.json). This attribution assumes the same deterministic route in the timed runs. The runs contain the same answer, position counts and byte totals. They do not themselves store every route.

| Phase | Positions | First reads (bytes) | Restored (bytes) | Borrowed (bytes) |
| --- | ---: | ---: | ---: | ---: |
| Initial prompt graph | 87 | 6,054,297,600 | 0 | 0 |
| Decode through visible text | 1 | 89,776,128 | 240,590,848 | 77,004,800 |
| After visible text | 19 | 645,980,160 | 2,047,475,712 | 5,046,607,872 |

The prompt graph uses each distinct leaf once for all positions routed to that expert. A new retention policy alone cannot remove these first reads. Every restored byte in this trace belongs to decode. The first UI observation already included one complete decode position, which explains the difference between the initial graph and the 6,384,664,576 bytes reported at first text.

The [transport experiment](../tools/browser-transit.patch) transfers the next disclosed group of missing leaves during the current computation. It borrows the released transport grant and keeps the current executable views pinned. The next barrier requires the same tensor, ordinals, missing set and authenticated payloads. No future route is predicted. The [tests](../test/browser-transit.test.mjs) exercise missing ordinals, repeated identities, changed routes and corrupt pending payloads. [Prism verified the dependency flow](browser-transit-flow.json).

One fresh early-read run took 65.31 seconds to first text and 104.38 seconds to finish. The matching serial worker took 57.67 and 92.74 seconds. Both used the same compiled WASM, requested the same expert bytes, had no second verification and peaked at 3,604,480 reported transport bytes. Linux attributed 8.83 GB and 7.20 GB of reads respectively through first text. Early acquisition elapsed intervals overlap CPU work and cannot be treated as stalls. This pair provides no evidence for enabling early acquisition in the app.

To reproduce with the overlay and workers above, use the same input as [the arithmetic comparison](browser-fold.json). Keep the identity capture separate from the timed trials.

```sh
node tools/transport-bound.mjs "$out/recurrent" > "$out/routes.json"
bash tools/build-browser-transit.sh "$baseline" "$out/recurrent/esm/wasm/wllama.wasm" "$out/early"
node tools/measure-fresh.mjs browser "$out/early" "$out/request.json" > "$out/early.json"
node tools/measure-fresh.mjs browser "$out/recurrent" "$out/request.json" > "$out/serial.json"
node tools/route-phases.mjs "$out" "$out/early" "$out/early.json" "$out/serial.json"
```

### Browser placement after a verified return

The [indexed worker](../tools/browser-resident.patch) uses an existing immutable proof to recognize a returning operand after its physical interval has been recycled. For equal release costs it prefers to release a view with no observed return. The preference expires after new installations consume the currently reserved byte volume. It reserves no expert slots. Current dependencies remain protected. This is a local tie-break under uncertainty, with no prediction of future routes.

The worker indexes holes by their current sizes. For each placement it merges the consumer orders of regions large enough for the request. If a whole consecutive run is insufficient, every suffix of that run is insufficient for the same pass. A different eligibility set starts a new search. Small embedding allocations share the provider without forcing each expert request to scan every smaller region.

The [cold comparison](browser-resident.json) changes worker JavaScript while keeping the recurrent WASM and model fixed. Both fresh Chromium processes returned the same Python expression using 87 prompt and 21 output positions. The [flow](browser-resident-flow.json) binds both applications, the numerical check and the measurement.

| Measure | Control | Indexed |
| --- | ---: | ---: |
| First text | 54.92 s | 48.60 s |
| Completion | 85.69 s | 75.97 s |
| Generation | 0.612 t/s | 0.690 t/s |
| Placement planning | 3.58 s | 0.38 s |
| First expert reads | 6,790,053,888 B | 6,790,053,888 B |
| Repeated expert reads | 2,288,066,560 B | 2,097,635,328 B |
| Restored expert views | 5,459 | 4,959 |
| Repeated verification | 0 B | 0 B |

These are logical bytes fetched by the worker. Filesystem read-ahead and page-cache hits are separate. Both workers read exactly the same volume through the first visible text. Faster first text cannot be attributed to fewer initial reads. A single pair does not establish repeatable latency or cover normal Pages discovery. The benchmark supplies local checkpoint files. An additional open-ended JavaScript trial was interrupted before the driver returned a terminal receipt and is excluded from the timing pair.

```sh
bash tools/build-browser-resident.sh "$baseline" "$out/recurrent/esm/wasm/wllama.wasm" "$out/indexed"
node tools/compare-browser-resident.mjs "$out/recurrent" "$out/indexed" "$out/paired"
```

#### Longer delivery trace

The [separate diagnostic](browser-frames.json) asked for a JavaScript arrow function. It recorded 95 frame observations, including the initial role, with 332 UTF-16 code units of delivered content. I stopped the diagnostic after observing sustained degradation. There was no terminal frame or settled answer. A smaller stalled-looking request can still have active workers and a growing stream. This trace does not identify the generated content or establish why the model kept generating.

| Intervals from first frame | Wall time | Placement time | Expert bytes read |
| --- | ---: | ---: | ---: |
| First 47 | 77.70 s | 13.62 s | 6,877,069,312 |
| Next 47 | 126.70 s | 45.70 s | 7,383,556,096 |

The increase in planning time was 32.08 seconds over equal numbers of frame intervals. The last sample recorded 20,668,579,840 cumulative expert bytes including prefill. These counters cannot establish peak physical memory. Samples refer to the receipt counters visible at frame delivery and may span multiple graph operations. This diagnostic included concurrent test activity during startup and is excluded from the paired comparison.

Run `node tools/trace-placement.mjs BUILD INPUT > result.json 2> frames.log` with the request from the diagnostic. Run the same command with `frames.log result.json` as additional arguments to summarize the trace. An empty result produces observations with no settlement. The driver never changes the model's output budget.

#### Indexed placement over the same request

The [indexed worker](extent-frames.json) finished the JavaScript request. The control ended early, so only the common prefix is comparable. All 95 observations had identical cumulative content lengths and logical read totals. The control retained no text, so these counters alone cannot prove its text was identical.

| Cumulative measure through observation 95 | Earlier scan | Indexed placement |
| --- | ---: | ---: |
| Time from first frame | 204.403 s | 141.806 s |
| Placement planning | 59.430 s | 1.004 s |
| Expert bytes read | 20,668,579,840 | 20,668,579,840 |

The first line of the final text is the requested function. Its 57 code units had arrived by the sample at 25,028 ms after the first frame, approximately 74.98 s from submission. At that point the reader had served 8,628,772,864 bytes. A further 13,698,695,168 bytes and 129.84 seconds elapsed before settlement. This retrospective boundary uses the final text. The live provider had no evidence that the first syntactically valid prefix would fulfill the request.

The indexed diagnostic took 49.95 seconds to first text and 204.83 seconds to settlement. It generated 103 tokens from 91 uncached positions. It produced the correct function but violated the instruction to return only the function. This run used a supplied local checkpoint and predates the separate answer-verification guest. The [flow](extent-flow.json) distinguishes the earlier workers from the application built with the index. [Route replay](../test/extent-index.test.mjs) compares placements and retirements, including pressure from other tensors.

### Full routed package

The [standard Linux build](../native/build.sh) now stages gate, up and down together. The [provider](lifetime.md#full-routed-operation-in-the-linux-package) shares ordered gate and up plans, admits prepared expert coordinates independently and binds down to its actual intermediate activation. The [Prism workflow](production-flow.json) connects the sealed application, host adaptations, arithmetic checks and public API observations. Workflow verification checks dependencies. Numerical agreement comes from executing the packages.

The [earlier cross-host comparison](routed-verification.json) includes the complete coding distribution requested by the test and the eight-token control. All returned top-five scores agreed. The 48-position prompt took 23.48 seconds through the first prediction on Linux and 44.78 seconds in local Chromium. This worker had already seen other requests. The browser used a supplied checkpoint and unchanged numerical WASM. The new Linux scheduling results apply to the Linux package alone.

The [fresh API comparison](production-comparison.json) starts a new process for every row and times from the ready state. The earlier package is the gate and up worker from `d7ffc88`. Both packages verify the same weights. Each pair runs a different Python task with no prompt cache, no reasoning and greedy sampling. Each prompt appeared once per package, in opposite orders. The machine and its filesystem cache were shared.

| Prompt and package in run order | First text (s) | Complete (s) | Decode (tokens/s) | CPU to text (s) | Reads to text (GB) | CPU per decode (s) | Reads per decode (MB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Squares, control | 33.01 | 53.78 | 0.963 | 175.51 | 5.24 | 4.17 | 60.10 |
| Squares, candidate | 26.55 | 47.85 | 0.939 | 137.94 | 5.22 | 3.57 | 84.84 |
| Sort, candidate | 28.11 | 42.69 | 1.098 | 143.01 | 5.43 | 3.38 | 56.06 |
| Sort, control | 31.15 | 50.20 | 0.840 | 173.11 | 5.21 | 4.42 | 148.65 |

All 20 visible scores on the squares task and all 16 on the sorting task matched their paired results, including the five returned alternatives and their log probabilities. Both answers were correct. First text arrived 19.6% and 9.8% sooner respectively. Completion was 11.0% and 15.0% faster by elapsed time. The first task used less CPU during generation but read 41% more per decode step and generated 2.5% fewer tokens per second. The second task improved on all three measures. Two pairs cannot establish a typical speedup or a general reduction in traffic.

Linux read counters include read-ahead and omit page-cache hits. CPU time includes all threads in the sampled process tree. Neither figure measures elapsed time spent in one kernel. The [OpenCode conversations](acceptance.md) include client and extra request overhead separately.

To reproduce, build the earlier executable at `d7ffc88` and keep a copy outside the build tree. Build the candidate with `VTENSOR_SRC=/path/to/vTensor bash native/build.sh`, then run `node tools/compare-routed.mjs CONTROL .local/prism-qwen-coder OUTPUT` with the earlier executable and an output path.

### Earlier gate and up package

The [provider build](../native/provider.sh) stages the measured projection code and applies the [Linux lifetime binding](../native/leaves.patch). The [application graph](harness-model.json) binds the patches, compiled provider and control evidence. Prism Console checked structural completeness, semantic validity and the [execution flow](flow.json). The [native and Chromium comparison](paired-verification.json) separately checks numerical results.

On the 48-position coding input, 40 ordered plans served 80 projections. The provider built 1,873 activation operands and reused all 1,873 in the paired projections. Of 7,378 expert references, 1,126 borrowed prepared views, 6,080 used indexed execution and 172 published ranks. Borrowed views covered 462,651,392 source bytes. Those logical bytes cannot establish physical disk savings. Calibration of 61 new geometries consumed 0.90 seconds within 5.23 seconds of projection time. Total native time to the first prediction was 20.83 seconds. Chromium took 26.73 seconds. The test exercised the local checkpoint after earlier requests, with prompt caching disabled for this input. It did not exercise Pages download or OpenCode.

The package and [control](leaf-browser-control.json) produced identical selected tokens and top-five scores for the coding input and eight-token generation. The numerical browser module is unchanged. The new native rank policy is specific to Linux x86-64. The browser and emulated board checks cover portable arithmetic separately.

### Recurrent factors and measured source service

Each [comparison](radix-comparison.json) runs four private native workers in reference, candidate, candidate, reference order. The reference is the preceding packed worker with residency pricing. The arithmetic candidate [shares key and query factors](lifetime.md#transition-local-factors), uses exact signed bins and resolves a broadcast routing coefficient once per row segment. The service candidate also [updates source prices](lifetime.md#source-service-at-a-graph-boundary) at graph joins. The running service, release bundle and Pages application are separate from these experiments.

The driver verifies the package before every trial, sends the same coding request with prompt caching disabled, checks all 88 input positions, waits for a complete stream and compares the text and digest of the returned top-five scores. The first graph includes 117 multi-position projections and the final three single-position projections. It resolves 80 plans, shares 40 across gate and up, and reuses 3,433 activation operands. All 14,373 source references in this graph use encoded execution and none publishes a prepared rank. The remaining 20 graphs account for 19,200 expert references. They produce the remaining tokens after the first visible response.

| Series and worker | First text (s) | Complete (s) | Decode steps/s | Prompt recurrence (s) | Decode recurrence (s) | Read MB/step | Decode hits |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Arithmetic reference | 28.47 | 45.42 | 1.181 | 4.96 | 1.63 | 61.31 | 6960.5 |
| Shared factors and scalar views | 26.49 | 44.59 | 1.124 | 3.66 | 1.25 | 98.93 | 6047.5 |
| Source service reference | 28.43 | 47.18 | 1.107 | 4.93 | 1.57 | 112.02 | 5136.0 |
| Shared factors, scalar views and priced reads | 26.77 | 42.25 | 1.292 | 3.71 | 1.13 | 61.93 | 9169.5 |

The entries are means of two runs per worker in each series. Generation rate is the mean of the per-run decode rates after first text. Physical reads are Linux process `read_bytes` deltas after the first graph, in decimal MB per decode step. They cover the entire worker. They exclude verification before the request and can reflect read-ahead, shared file cache and other workloads. The evidence preserves each step's reads, routed time, fault-associated waits, hits, publications, retirements, live bytes and grant. Worker wait intervals can overlap. The code never adds them to wall time.

The arithmetic series cut prompt recurrence by 26.2% but decode reads increased by 61.4%. One run fell from 498 resident hits at decode step 10 to 3 at step 20. In the second series both candidates improved first text and completion against their adjacent reference. The final pair finished in 40.63 and 42.01 seconds, much closer than the first pair at 43.87 and 52.35 seconds. The change is promising for this request. Two observations per worker with variable storage traffic cannot establish a durable speedup. The source service series also recorded higher prompt reads (5.30 versus 5.08 GB) and more routed prompt time (10.74 versus 10.07 seconds). The experiment has yet to make first encounters inexpensive.

The [numerical test](../tools/check-radix.rs) checks signed zero, underflow, cancellation across carry spans, halfway values, invalid inputs, 16,384 random contractions and 1,589,924 state and score words. The carry interval is derived from the maximum shifted product and the signed accumulator width. The caller still rounds once using the original guard, sticky and tie rules. The portable fixture compares 96 reference words with native, Wasm SIMD128 in Node and emulated Cortex-M4. It includes two recurrent transitions, RMS, hyper-connection mixing and reordered IQ3 projections. The [Prism receipt](radix-flow.json) verifies the declared dependencies. The Linux storage observations and native row broadcast change have no browser or board performance measurement.

To reproduce, first run the portable and Cortex-M4 checks in the reproduction section below. Use the same pinned vTensor checkout, package and local model as the packed comparison.

```sh
d=.local/radix
bash tools/build-radix.sh
bash tools/check-radix-hosts.sh
bash tools/measure-radix.sh "$d/reference.so" "$d/revised.so" "$d/arithmetic.json"
bash tools/measure-radix.sh "$d/reference.so" "$d/service.so" "$d/service.json"
node tools/summarize-radix.mjs "$d/arithmetic.json" "$d/service.json" "$d/check.json" "$d/portable/words.bin"
```

### Signed lookup and physical retention

The [packed comparison](packed-comparison.json) uses the corrected all-projection backend from the preceding [resolved operation](resolved-comparison.json) as the reference. The first series changes only the encoded fold. The second also prices [competing residency](lifetime.md#signed-weights-and-the-cost-of-residency). These are independent native worker experiments. They leave the packaged runtime and the deployed browser unchanged.

The [coefficient check](../tools/check-packed.rs) exercised 1,048,576 indexed and 2,097,152 explicit outputs. Each trial isolated one position at the signed Q8 lower endpoint. All 3,145,728 words matched the earlier expansion. Additional synthetic cases compare the decoded, packed and prepared views over two row geometries and four input counts in both directions. Each timing is the sum of two passes. Those measurements include contraction only. The prepared passes use a grant constructed before timing, so they cannot establish a benefit from preparing a cold representation.

The [Prism flow](packed-flow.json) binds the signed basis, exposure price, numerical checks, driver and evidence. Each worker uses the same unmodified checkpoint and independently verifies the package. Timing begins before sending the templated user request, after package verification and worker startup. The [driver](../tools/measure-packed.mjs) rejects a different answer, prompt length, score digest or graph count. The Linux page cache remains shared across workers. The prompt and decode read counters cover separate graph intervals. Worker CPU durations cover only the projection jobs and can run concurrently.

All eight fresh runs emitted the same visible answer and top-five scores. Each began with zero cached prompt positions. Two runs per row used the same 88-position request. Read and payload figures are decimal GB. Rates count the 20 remaining prediction steps after first text, including completion.

| Series and backend | First text (s) | Complete (s) | Steps/s | Prompt job CPU (s) | Decode job CPU (s) | Decode reads (GB) | Final ranks (GB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Arithmetic, reference | 28.90 | 48.15 | 1.045 | 23.85 | 11.73 | 1.22 | 1.74 |
| Arithmetic, packed | 28.61 | 50.85 | 0.914 | 19.97 | 11.73 | 1.84 | 1.70 |
| Residency, reference | 32.45 | 52.46 | 1.043 | 26.56 | 12.83 | 1.56 | 1.85 |
| Residency, packed and priced | 31.72 | 51.02 | 1.037 | 22.51 | 9.80 | 1.23 | 1.36 |

In the residency series the new backend served 8,655 and 7,566 of 19,200 generation references from retained views. It retired 875 and 676 grants. Average retained storage fell 26.2% and measured generation reads fell 21.1%. The backend reported a mean 13.06 worker seconds off CPU during repeat jobs with major faults. This time overlaps other workers. The comparison includes all pricing overhead. Its mean completion improved by 1.44 seconds, smaller than the 7.84-second spread of the two reference runs. The second reference finished faster than either priced run. These trials establish correct inference and lower measured resident payload on this request. They cannot establish a consistent speed gain or isolate the marginal benefit of the price from the effect of changing the fold.

The [portable check](../tools/check-portable.mjs) executed the same signed lookup during the 13,056-word native and SIMD128 route comparison. It also checks nonzero row offsets, malformed views, reordered slots and repeated activations. The [Cortex-M4 emulator](../tools/check-arm.py) matched all 96 native fixture words, with both packed folds checked against the ordered prepared views. These checks cover selected operations and the portable exposure calculation. They do not execute a full chat in the browser or on a physical board.

To reproduce from the same native package and vTensor checkout, build the corrected reference as described below. Each series runs its reference first and last, with the new backend in between.

```sh
d=.local/packed
ref=.local/resolved/provider/release/libvtensor_backend.so
backend="$d/provider/release/libvtensor_backend.so"
bash tools/build-packed.sh arithmetic
node tools/measure-packed.mjs "$ref" "$backend" "$d/gate.json"
bash tools/build-packed.sh residency
node tools/measure-packed.mjs "$ref" "$backend" "$d/exposure.json"
node tools/summarize-packed.mjs "$d/kernels.log" "$d/gate.json" "$d/exposure.json"
```

### Full routed operation in private native workers

The [comparison](resolved-comparison.json) uses the same checkpoint, templated coding prompt, prediction settings, score digest and verified runtime as the packaged measurement. Only the backend library varies. The [Prism flow](resolved-flow.json) records the ordered dependencies. The [driver](../tools/measure-resolved.mjs) checks a complete streamed answer, zero cached positions, and the digest of the visible top-five token scores before retaining each trial. This is a worker-level test on Linux. It excludes launch and package verification, the public HTTP proxy, OpenCode and the browser UI.

The old control is the pre-integration provider from `b2dbcb5`. The packaged candidate is `d7ffc88`. The serial comparison adds [resolved activation instructions](../native/resolve-vector.mjs) and the independently addressed down projection. The demand comparison also [prices disjoint row intervals](../tools/priced-probes.patch) and defers rank measurements until the coordinate returns within the grant. The final run corrects the position counter. Earlier runs are grouped by graph boundary and omit the erroneous slot-based prompt counters.

In a fresh process, the 88 positions led to 14,373 projected expert references across 120 projections. Gate and up shared 40 plans covering 3,433 activation operands. The down projections required 27,464 transformed operands. No representation was published in this first graph. During generation a single position issued 960 references. Each plan served the original ordered reductions. Only the immutable weights were eligible for retention beyond the graph. One retained rank does not imply that its input-dependent result can be reused.

The activation comparison checked 522,240 finite-input lane results over both profiles. For 32,514 vectors in the timing subset, resolving the instruction wires at build time reduced the mean from 7.73 ms to 1.11 ms. End-to-end impact must be measured separately. Normalization, movement, synchronization and other map operations remain in the activation interval.

Each row below averages two trials of the same worker in one series. GB are decimal. Read counters cover the private process through the first graph join and the remaining joins separately. The OS page cache was shared. The measured output rate counts prediction steps after first visible text through completion, including the final stop.

| Series and worker | First text (s) | Complete (s) | Steps/s | Prompt calibration (s) | Prompt reads (GB) | Decode reads (GB) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Serial, pre-integration | 26.79 | 44.32 | 1.145 | — | 3.56 | 0.73 |
| Serial, packaged | 30.22 | 49.92 | 1.024 | 1.70 | 4.18 | 2.45 |
| Serial, all projections | 28.75 | 47.87 | 1.047 | 2.80 | 4.48 | 2.39 |
| Demand, pre-integration | 27.16 | 45.85 | 1.097 | — | 4.29 | 1.67 |
| Demand, packaged | 33.00 | 52.68 | 1.034 | 2.06 | 5.77 | 2.02 |
| Demand, all projections | 24.43 | 43.87 | 1.030 | 0.70 | 2.66 | 1.78 |
| Corrected, packaged | 24.26 | 38.87 | 1.369 | 1.44 | 1.29 | 0.19 |
| Corrected, all projections | 25.82 | 41.78 | 1.255 | 0.79 | 3.55 | 1.35 |

All 16 responses matched the reference. The corrected worker borrowed 9,282 and 9,254 of 19,200 decode references. Borrowing avoided a mean 3.93 GB of logical source accesses. Linux still charged 1.35 GB to the worker during decode. The additional down views raised mean retained payload from 1.16 to 1.81 GB. The worker's source price measures CPU time issuing advice. It does not measure the later wait for file pages or the value of file pages displaced by a retained rank. A grant can fit and still slow inference. The timings do not isolate that effect from unrelated host pressure or prove a repeatable end-to-end improvement. The packaged provider stays unchanged.

To reproduce, use a built `d7ffc88` package in `.local`, the control backend from `b2dbcb5` in `$control`, and set `VTENSOR_SRC` to the pinned vTensor checkout. The current recipe applies the corrected counter in both builds. Earlier backend digests identify the original runs. Host prices and disk residency will vary.

```sh
d=.local/resolved
backend="$d/provider/release/libvtensor_backend.so"
bash tools/build-resolved.sh serial
node tools/measure-resolved.mjs "$control" "$backend" resolved candidate control control candidate resolved > "$d/first.json"
bash tools/build-resolved.sh demand
node tools/measure-resolved.mjs "$control" "$backend" control resolved candidate candidate resolved control > "$d/demand.json"
node tools/measure-resolved.mjs "$control" "$backend" resolved candidate candidate resolved > "$d/corrected.json"
node tools/summarize-resolved.mjs "$d/first.json" "$d/demand.json" "$d/corrected.json" "$d/activation.log"
```

### Fresh package comparison

At commit `d7ffc88`, run `node tools/compare-packages.mjs CONTROL CANDIDATE REQUEST` with both locally built packages and the request object from the [four recorded trials](package-comparison.json). The diagnostic launches separate loopback APIs in control, candidate, candidate, control order. It times each request from the ready state. Each request supplied 88 prompt positions, disabled prompt caching and produced the same Python comprehension. All four score digests matched across 20 visible tokens and five alternatives per position.

| Mean of two trials | Control | Candidate |
| --- | ---: | ---: |
| First visible text | 27.81 s | 30.73 s |
| Complete answer | 44.31 s | 50.04 s |
| Generation | 1.216 tokens/s | 1.053 tokens/s |
| CPU time per decode step | 4.417 s | 4.131 s |
| Physical reads per decode step | 56.08 MB | 121.27 MB |

The candidate regressed on first text and total latency in both orders. CPU time per decode fell 6.5% but physical reads more than doubled on average. Reads include kernel read-ahead and omit page-cache hits. These runs share the host's file cache. The differences do not establish a causal relationship between prepared storage and checkpoint eviction. Keep these results separate from the historical fixed-grant trial.

### Memory at native graph boundaries

The [join diagnostic](../tools/observe-projections.mjs) runs each private backend with the same public coding instructions and generation settings. Run `node tools/observe-projections.mjs CONTROL_LIBRARY TRIAL_LIBRARY` with the control and laboratory libraries from `b2dbcb5` after building the current package. It checks 88 uncached prompt positions, the answer and the complete score digest against the sealed API. The [Prism package workflow](package-flow.json) binds the declared dependencies and evidence. It does not certify a performance improvement.

The [Linux samples](projection-io.json) cover one run per backend in the order shown. Each process reports anonymous and file-backed RSS, major faults and attributed storage reads at graph joins. The last two columns sum elapsed routed operator intervals for prefill and for all 20 subsequent decode steps. Worker waits overlap those intervals.

| Provider | Final anonymous RSS | Final file RSS | Decode reads | Prepared hits | Routed prefill | Routed decode |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Control | 0.37 GB | 7.44 GB | 1.104 GB | 0 | 11.43 s | 4.93 s |
| Candidate | 1.67 GB | 6.53 GB | 1.121 GB | 6,579 | 11.31 s | 4.48 s |
| Pressure fixture | 0.78 GB | 7.99 GB | 1.113 GB | 4,556 | 11.36 s | 4.27 s |

The candidate published no retained ranks on the fresh prompt. It ended generation with 1.31 GB of prepared payload. File-backed RSS decreased relative to the control, yet attributed generation reads differed by only 1.5%. This check did not reproduce the larger read gap in the package comparison. Prefill reached visible text after 29.85 seconds versus 27.22 seconds on the control, despite slightly less routed time. The difference lies outside the measured routed operator intervals in this run. These samples cannot identify which specific pages were evicted. The pressure fixture's one-decode grant remains an experimental condition.

### Original isolated comparison

The [projection provider](../tools/leaf-provider.rs) receives the actual grouped Q8 inputs, ordered expert slots and interleaved destinations of the vTensor graph. The [lifetime contract](lifetime.md) describes the retained dependency plan, the cost of publishing signed ranks and admission of individual projections. The [Prism workflow](leaf-flow.json) separates immutable coordinates, activation planning, cost observation, admission and both consumers. The workflow checks the declared graph. Separate arithmetic tests check equality. After recording both comparisons, run `node tools/leaf-contract.mjs` to derive the workflow requests. Submit each request to `prism_flow_run` at [Prism Console](https://prism.uor.foundation/mcp), then pass its returned checkpoint as `flowRun` to `prism_flow_verify`. The regression test checks every recorded dependency and payload against the corresponding request.

To reproduce the historical comparison, use commit `b2dbcb5` for the control package and the trial tools. With that native package built and `VTENSOR_SRC` pointing to the pinned checkout, run `bash tools/build-leaves.sh` and then `node tools/measure-leaves.mjs`. The separate build under `.local/leaves` leaves the packaged backend and service unchanged. Each trial starts a fresh server on its own Unix socket. The [recorded comparison](leaf-inference.json) includes the exact request, backend digests, first nonempty content delta, streamed completion time and a digest of all visible tokens with their returned top five alternatives. A stop event without a content delta has no visible token score. Measurements exclude model verification and server startup.

The earlier selection comparison at local commit `c4e78f3` isolated address granularity on single-input projections. Using the same executable and a 2,991,861,760-byte grant, complete selection keys produced 136 and 137 hits. Individual keys produced 9,016 hits on each run. That experiment prepared every selected leaf and did not cover batched prompt evaluation.

For the revised comparison, both arms processed all 45 prompt positions with zero cache hits and generated the same Python expression. All 20 visible tokens and their reported alternatives matched. The server counted the stop event as the 21st prediction. The prompt includes 39 multi-input layers and a final layer that projects only the last input. Twenty subsequent positions each visit all 40 layers. This gives 840 gate/up pairs. Each candidate resolved 840 plans and borrowed those plans 840 times. The 78 multi-input projections are included in the times below.

| Mean across two fresh processes per arm | Packaged control | Resolved provider |
| --- | ---: | ---: |
| First visible delta | 12.40 s | 12.58 s |
| Complete response | 27.08 s | 25.24 s |
| Decode throughput | 1.393 tokens/s | 1.592 tokens/s |
| Routed prompt work | 5.07 s | 5.15 s |
| Routed decode work | 4.07 s | 2.77 s |

In execution order the four responses took 32.74 s (control), 29.00 s (leaves), 21.48 s (leaves), 21.43 s (control). The first candidate completed sooner than the first control. The second pair was close. This sample does not establish an improvement in time to first text. Routed work includes down projections and overlaps the request clock. The last prompt layer belongs to the prompt clock even though it has one output.

Each candidate reused all 2,556 transformed operands and made 1,680 worker passes. Across 20,038 leaf references each run prepared 2,079 leaves during generation and retired none. The runs borrowed 6,871 and 6,869 prepared views respectively. The scheduler requested 13,167 and 13,169 source extents including calibration. Borrowing avoided source hints for 2,817,056,768 and 2,816,253,952 bytes of logical views. These counts do not measure disk traffic. Both runs peaked at 1,192,190,456 bytes within a common 2,166,411,264-byte grant. Across disjoint worker tasks the candidates recorded 15.03 and 10.89 seconds of thread CPU time and 65.18 and 18.12 seconds of summed wall intervals. These overlapping intervals are separate from request latency. The Linux comparison does not measure browser inference or physical board execution.

### Multi-turn pressure check

At that same commit, run `node tools/check-leaf-pressure.mjs` after the isolated build. The [two-turn SQL conversation](leaf-pressure.json) uses the same verified binaries as the streaming comparison. Each process receives a new prompt and a dependent follow-up with prompt caching enabled. These are nonstreaming request durations. The experimental grant equals the measured encoded expert bytes in one browser decode, 407,371,776 bytes. This is a pressure fixture. It imposes no allocation policy on the application.

| Process in execution order | First turn | Follow-up | Prepared | Retired | Hits |
| --- | ---: | ---: | ---: | ---: | ---: |
| Control | 53.91 s | 57.73 s | — | — | — |
| Resolved | 55.71 s | 41.64 s | 4,759 | 4,049 | 18,125 |
| Resolved | 49.67 s | 41.16 s | 4,750 | 4,040 | 18,151 |
| Control | 50.87 s | 48.38 s | — | — | — |

Each process evaluated all 81 initial positions, reused 113 positions on the follow-up and evaluated 36 new positions. The answers and token score records matched the control at both turns. Each candidate resolved 2,920 gate/up plans and 7,405 activation operands once and reused them for the second projection. Counts are cumulative across both turns. Both candidates reused the storage of every displaced leaf, with 4,049 and 4,040 replacements respectively. Each peaked at 407,234,976 bytes of accounted payload. The [Prism flow](pressure-flow.json) binds the grant source, backend comparison and dependency between the turns.

Mean time across both turns was 105.44 s for control and 94.09 s for the candidate. The provider priced all 99 first-turn shapes and retained no first-turn multi-input prompt projections. Both follow-ups retained three multi-input projections. At commit `1ee4118` the elapsed-time selector chose direct execution 29,705 and 8,378 times. With CPU pricing the corresponding counts were 8 and 114. These comparisons use separate processes under variable host pressure.

Almost all of the time saved came on the follow-up. The first turn averaged 52.39 s on control and 52.69 s on the candidate. The second averaged 53.05 s and 41.40 s respectively. Both arms reused the same context prefix.

#### Linux storage and physical memory

The [process samples](leaf-io.json) cover the four pressure runs in execution order. The observer read Linux `/proc` counters from the private child server about once per second. For reads and major faults, the table reports the mean of the last observed cumulative value in each process. For resident memory it reports the mean of the largest sample in each process. GB uses decimal units.

| Two processes per arm | Control | Resolved | Change |
| --- | ---: | ---: | ---: |
| Storage reads charged by Linux | 14.22 GB | 9.85 GB | −30.7% |
| Major faults | 2.43 million | 1.68 million | −30.9% |
| Peak sampled resident memory | 8.01 GB | 9.41 GB | +17.4% |

These quantities cover the entire process including initialization, mappings and both requests. Sampling can miss the last reads and transient memory peaks. The first observer sample arrived after the first control had started. The earlier cumulative reads are included in its counter. A shared page cache, memory pressure and run order affect the results. A reduced read counter alone cannot establish which tensor avoided a read. The provider grant constrains the measured projection payload only.

To reproduce, start `node tools/check-leaf-pressure.mjs` in the background and run `python3 tools/observe-leaf-pressure.py "$!" > .local/leaves/linux.jsonl` in the same shell. After confirming the run succeeded, save the comparison output as `prism/leaf-pressure.json`. Run `node tools/leaf-io.mjs < .local/leaves/linux.jsonl` to generate the summary. The summarizer rejects overlapping processes, decreasing counters and missing arms.

### Application measurements

The previous Linux and browser candidates used the shared selection and encoded gate/up activation. They quote direct and dictionary row arithmetic. The [previous native coding graph](leaf-browser-control.json) computed 40 selections and borrowed them 80 times. It chose zero dictionary rows. The packaged serving adapters still receive two separate matrix nodes. The application measurements below exclude the isolated leaf provider.

The [context check](context-comparison.json) matched the reference top five after 257 positions across a microbatch boundary. The smaller browser fixture exercised repeated context growth. Neither run covers the full model context or physical embedded execution.

The [fresh browser comparison](representation-comparison.json) used local checkpoint discovery and a fresh worker each time. Every run processed 87 input positions and returned the same 21 output tokens. Results follow execution order.

| Build | First visible text | Completion | Decode tokens/s | Repeat bytes | Placement |
| --- | ---: | ---: | ---: | ---: | ---: |
| 0.7.21 | 52.50 s | 82.70 s | 0.619 | 2,370,338,816 | 0.55 s |
| 0.7.22 | 70.79 s | 120.65 s | 0.347 | 2,288,066,560 | 3.99 s |
| 0.7.22 | 52.95 s | 88.25 s | 0.537 | 2,288,066,560 | 4.09 s |
| 0.7.21 | 61.55 s | 94.90 s | 0.526 | 2,370,338,816 | 0.61 s |

Each worker read 6,790,053,888 expert bytes on first encounter. The candidate verified no repeated leaves. Placement time increased despite fewer repeat reads. Host load and file cache state varied. The timing evidence does not support replacing the deployed build.

## First encounters and repeated reads in v0.7.21

The [fresh coding comparison](https://github.com/afflom/vtensor-harness/blob/a561647/prism/representation-comparison.json) ran the same deterministic request in two new Chromium workers with prompt caching and thinking disabled. Both processed 87 input positions and returned the same 21 tokens through the natural stop. The test used local GGUF files and excluded model discovery and startup. Each column is one run. System load and file cache state can affect the timings.

| Browser measurement | v0.7.20 | v0.7.21 |
| --- | ---: | ---: |
| First visible text | 61.04 s | 52.50 s |
| Full answer | 101.49 s | 82.70 s |
| Decoder rate | 0.465 tokens/s | 0.619 tokens/s |
| First expert reads | 6,790,053,888 B | 6,790,053,888 B |
| Repeat expert reads | 2,365,652,992 B | 2,370,338,816 B |
| Expert reads per complete position after visible text | 145.71 MB | 146.11 MB |
| Hash time within acquisition | 15.22 s | 7.24 s |
| Placement time | 5.58 s | 0.55 s |
| CPU time through first visible text | 302.65 s | 295.08 s |
| CPU seconds per decoder step after visible text, amortized over all 20 steps | 7.72 | 7.73 |

The [SIMD128 verifier](../pages/verifier/payload.c) checked all 15,984 first encounters. Verification is included in local acquisition time. Of 17,466 later visits, 11,798 used executable weight addresses directly, saving 5,041,340,416 bytes of reads. The remaining 5,668 required installation from verified backing. No repeat visit incurred another hash or allocator refusal. The [replacement test](https://github.com/afflom/vtensor-harness/blob/a561647/prism/replacement.json) isolates direct use and retirement. Both runs had 19 complete positions left at the first visible event. The byte counts describe worker reads, which can hit operating system caches.

The [separate 48-position check](https://github.com/afflom/vtensor-harness/blob/a561647/prism/verification.json) ran after earlier requests. Restorations across requests fell from 656 to 538, or 275,120,128 to 227,262,464 bytes, with no repeat verification. Another 1,796 earlier payloads were still executable. First reads totaled 3,712,573,440 bytes. Linux took 16.89 seconds and Chromium 30.42 seconds. Both selected token 71093 with identical top-five log probabilities. They also agreed at all positions of the eight-token control. The [allocation audit](https://github.com/afflom/vtensor-harness/blob/a561647/prism/lifetime.json) distinguishes measured memory from unobserved physical lifetimes.

The [257-position check](https://github.com/afflom/vtensor-harness/blob/a561647/prism/context-comparison.json) returned token 729 with the same ordered top-five probabilities as the [resident reference](context-reference.json). Both physical batch sizes processed all positions with no prompt-cache hit, KV spill or allocator refusal. The smaller batch crossed the first extent boundary. This test does not exercise the full logical context. Portable kernel checks include an ARM build and simulated host execution on Linux. Physical embedded inference is unverified.

### How much traffic can placement change?

The [route sample](route-sample.json) captures 4,239 ordered expert selections from a separate instrumented v0.7.20 run of the same coding request. Each operand is its index in the first-occurrence order of unique [catalog](experts.json) leaf identities. A fresh instrumented v0.7.21 run reproduced every ordered operand. First and repeated bytes agree with the timed candidate. The [offline analysis](../tools/transport-bound.mjs) assumes this exact route, foreknowledge of every later use, arbitrarily divisible payloads and simultaneous availability of the active selection. It gives the entire recorded final pool allowance of 1,377,096,064 bytes to experts for the whole trace. Evicting individual bytes with the latest next use still requires **493,031,040 bytes** of restoration. Even granting the entire 1,556,322,656-byte graph allowance requires 313,804,448 bytes.

These are conditional lower bounds. The actual provider shares capacity with other tenants, cannot split an executable weight arbitrarily and learns routes causally. The gap between 493 MB and 2.37 GB measures the opportunity under those idealizations. The 6.79 GB of first encounters cannot be removed by a replacement policy alone. The [tests](../test/transport-bound.test.mjs) check simultaneous demand, partial eviction and accounting. No future trace enters the deployed worker.

Run `node tools/transport-bound.mjs` to recompute both bounds from the recorded sample. To capture another route for this request, run `node tools/transport-bound.mjs BUILD > routes.json` with the built browser tree and local checkpoint. Recording retains the identities of all operands until settlement. Keep that run separate from timing measurements.

## Executable representations in v0.7.20

The [fresh coding comparison](https://github.com/afflom/vtensor-harness/blob/08559ab/prism/representation-comparison.json) used separate Chromium workers, the same local checkpoint and one deterministic request with prompt caching disabled. Both processed all 87 input positions and produced the same 21-token answer, `[x**3 for x in range(17) if x % 2 != 0]`. The test let the model end the answer. It excluded startup, download and deployed chat discovery.

| Browser measurement | v0.7.19 | v0.7.20 |
| --- | ---: | ---: |
| First visible text | 107.08 s | 61.04 s |
| Full answer | 170.30 s | 101.49 s |
| Decoder rate | 0.316 tokens/s | 0.465 tokens/s |
| Expert bytes read | 11,480,424,448 | 9,155,706,880 |
| Expert reads per completed position after first visible text | 171.59 MB | 145.71 MB |
| CPU seconds before first visible text | 339.52 | 302.65 |
| CPU seconds per decoder step after first visible text, amortized over all 20 steps | 8.77 | 7.72 |
| Hash time within worker acquisition | 32.50 s | 15.22 s |
| Allocator refusals | 20,560 | 0 |

Each row compares one observation per build. Host load and file cache state varied. The transport counts are API bytes. The benchmark separately records OS-attributed reads, including read-ahead. Each position logically uses 1,006,632,960 routed multiply-accumulate terms, excluding dense and other work. This change preserves the arithmetic. The first visible event reached the observer with 20 whole positions left in the baseline and 19 in the candidate. The `postVisible` records divide by those actual counts, using the independently measured single-position volume. The original raw timing metrics amortize over all decoder steps.

The candidate encountered 15,984 expert payloads for the first time, verifying all 6,790,053,888 bytes. Later in that request 11,884 resident visits consumed 5,046,026,240 bytes directly. Another 5,582 visits reloaded 2,365,652,992 bytes from verified backing. None of those repeat visits rehashed the source. Placement took 5.58 seconds. The [replacement test](https://github.com/afflom/vtensor-harness/blob/08559ab/prism/replacement.json) separately forces eviction and checks all returned pointers against the local checkpoint.

A preliminary version failed during a 66,159,348-byte recurrent snapshot with 4,034,560 bytes of contiguous headroom. The provider already retained the causal head. Both launches now avoid duplicating it in rollback checkpoints. A second problem was partitioning retirements by matching byte size. Early quantization formats could keep most of the available heap. The provider now resolves adjacent intervals across sizes, protects known consumers and releases completed chunks of the current contraction before breaking ties in consumer order. [Lifetime accounting](lifetime.md) covers the remaining costs and unobservable quantities.

The [separate 48-position check](https://github.com/afflom/vtensor-harness/blob/08559ab/prism/verification.json) began without a prompt-cache hit after other requests had already run. First encounters read 3,712,573,440 bytes. Of the 2,334 earlier-request payloads, 1,678 remained executable and 656 required 275,120,128 bytes of restoration. There were no second visits within this particular prompt and no repeat hashes. Total expert reads were 3,987,693,568 bytes, down from 4,591,099,904 in v0.7.19. Pool reservations ended at 1,369,950,464 bytes against a 1,377,118,288-byte allowance. The [audit](https://github.com/afflom/vtensor-harness/blob/08559ab/prism/lifetime.json) records an extra 49,127,952 bytes of runtime demand beyond the initial graph quote.

Linux and Chromium agreed on token 71093 and all five returned probabilities. Linux took 19.27 seconds and Chromium took 36.56 seconds. The separate eight-token control agreed at every position and measured 1.012 and 0.497 tokens/s respectively. The [portable checks](../tools/check-portable.mjs) compile the shared kernels for Linux, Wasm and ARM and run a simulated host on Linux. They cannot establish full-model equivalence or capacity on physical embedded hardware.

The [257-position boundary check](https://github.com/afflom/vtensor-harness/blob/08559ab/prism/context-comparison.json) returned token 729 and identical top-five probabilities for both physical batch sizes and the [resident reference](context-reference.json). The smaller batch extended the address domain without moving the previous KV extents. Neither run required a KV spill or reported an allocation refusal. The two runs took 130.66 and 105.40 seconds respectively, with different simultaneous host workloads.

## Demand and placement in v0.7.19

The [numerical check](https://github.com/afflom/vtensor-harness/blob/398a6d2/prism/verification.json) ran the same tokenized coding request on Linux and in Chromium with local checkpoint files. The request evaluated all 48 positions without a prefix hit. The selected token and all five reported log probabilities matched on both hosts and agreed with [v0.7.18](release-0.7.18.json). The separate eight-token generation check also matched. These runs measure the numerical path, excluding deployed cache discovery, chat rendering and startup.

| Measurement | Linux | Chromium |
| --- | ---: | ---: |
| Coding request through first prediction | 30.02 s | 43.27 s |
| Decode rate on the eight-token control | 0.520 tokens/s | 0.373 tokens/s |

The Chromium coding request made 11,835 operand visits comprising 4,702,656,000 logical bytes. The worker installed 4,591,111,856 bytes in the executable heap and published 47,340 bytes of addresses. The [isolated hit probe](replacement.json) verifies reuse of the same physical addresses with no additional payload writes. The [pool](lifetime.md) ended with 1,365,344,256 weight bytes and 6,553,600 KV bytes. Its observed peak was 1,378,891,408 bytes. KV required no backing reads or writes.

The earlier coding run read 4,411,502,256 bytes from the snapshot. This run read 179,609,600 more bytes, an increase of 4.1%. The source counters measure browser API traffic. They cannot establish physical disk reads. The runs used different residency rules and host conditions, so their elapsed times do not isolate the effect of any single change. The active route and attention selection disclose upcoming uses within those operations. Later routes that depend on new activations are unknown. The provider recorded 9,345 placement pressure events. Free byte estimates alone cannot predict the next contiguous allocation.

A preliminary build exhausted Wasm allocation during the transition from the eight-token control to the coding task. The release removes the extra server RAM snapshot, retains the live prefix and allows the owner to retire eligible representations under allocator pressure. The browser probe fails if any allocation error is reported. Neither this result nor the simulated board check establishes a whole-process limit or long-session stability.

The [context comparison](https://github.com/afflom/vtensor-harness/blob/398a6d2/prism/context-comparison.json) evaluates token IDs 0 through 256 in order. The 256-position physical batch grew its logical allocation at the boundary and took 122.82 s. The 512-position batch took 107.82 s. Neither spilled KV data. Both agreed exactly with the [earlier resident reference](context-reference.json) for the selected token and all five returned probabilities. The reference was built locally during development. Its graph and Wasm identities are recorded separately. The two timings are single observations under different host load.

## Chat and memory accounting in v0.7.18

The [staged chat](chat-execution.json) exercised rendering with supplied weight files. It bypassed discovery. The [lifetime audit](lifetime.md) separates the release vector from a deployed cache check and documents the limits of the resident-byte counters.

## Dense execution in v0.7.17

The Linux provider prepares the Q8 inputs for Q4_K, Q5_K and Q6_K once per distinct live activation. SSE2 reads the paired words directly and projects the packed weight planes in registers. The provider keeps the original eight integer sums, affine correction and final binary32 fold order. The larger input takes an extra byte per code. The workspace can retain that capacity between graphs. Address reuse still ends on invalidation or graph release. There is no new persistent weight copy.

The [independent build check](../native/check-dense.rs) tested 256 successive updates per encoding against the portable program. The [checkpoint comparison](dense-comparison.json) covers both execution orders. Summing CPU times for the nine K-format shapes gave 4.315 ms on v0.7.16 and 2.935 ms on v0.7.17. This microbenchmark includes only the sampled rows.

The [48-position diagnostic](dense-execution.json) used the same checkpoint, host binary and uncached input in four separate processes. Each trial checked the loaded provider file against its SHA-256 before launch. All five selected tokens and their top-five distributions matched at every position. The first prediction comes from prefill. Times in seconds exclude startup.

| Trial | Version | Prefill | Dense within prefill | Four decode steps | Dense within decode |
|---|---|---:|---:|---:|---:|
| 1 | v0.7.16 | 21.837 | 4.719 | 5.566 | 1.960 |
| 2 | v0.7.17 | 19.877 | 2.855 | 3.785 | 1.021 |
| 3 | v0.7.17 | 13.432 | 2.535 | 2.961 | 0.765 |
| 4 | v0.7.16 | 13.934 | 4.508 | 3.617 | 1.429 |

Across the two runs per version, mean dense time fell 41.6% in prefill and 47.3% in decode. Total prefill fell 6.9% and total decode time fell 26.5%. The later pair ran faster on both versions. Routed prefill on v0.7.17 took 8.624 s and 3.502 s, the largest single category in both runs. Recurrence averaged 2.894 s and synchronization averaged 2.235 s during prefill. Synchronization overlaps node time.

The profiler now classifies mapped operations, RMS normalization and hyper-connection preprocessing in execution order. Earlier releases counted some of this work as transfers. Compare the sum of activation and transfer times across this boundary. A lower transfer counter alone cannot establish that fewer bytes moved.

### Fresh Python request

The [streamed trials](fresh-dense.json) ran the [same question](fresh-double.json) against both Linux packages in both orders. Each process verified the checkpoint before timing began. No prompt positions were cached. Each request evaluated 75 prompt positions and generated 13 tokens. The text and all 12 streamed top-five score sets matched exactly. The table reports arithmetic means of two trials per version.

| Trial | Version | First text (s) | Total (s) | Decode (tokens/s) | CPU to first text (s) | CPU per decode (s) | Reads to first text (GB) | Reads per decode (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | v0.7.17 | 24.50 | 36.94 | 0.965 | 150.14 | 4.88 | 4.86 | 121.07 |
| 2 | v0.7.16 | 26.79 | 38.77 | 1.002 | 173.23 | 6.22 | 4.47 | 54.88 |
| 3 | v0.7.16 | 27.45 | 39.87 | 0.967 | 173.60 | 6.07 | 4.45 | 59.42 |
| 4 | v0.7.17 | 26.29 | 38.38 | 0.993 | 149.03 | 4.74 | 4.45 | 106.04 |
| Mean | v0.7.16 | 27.12 | 39.32 | 0.985 | 173.42 | 6.15 | 4.46 | 57.15 |
| Mean | v0.7.17 | 25.40 | 37.66 | 0.979 | 149.58 | 4.81 | 4.65 | 113.56 |

The new package reached first text sooner in both pairs. CPU time per decode step fell 21.7%. Generation speed was effectively flat. Physical reads per decode step nearly doubled on this host. The process counters include read-ahead and exclude page cache hits. These trials do not control kernel page residency or establish the cause of the increase. The larger measured I/O warrants investigation before claiming an improvement in sustained throughput.

In the [release comparison](verification.json), the 48-position prompt reached the first prediction after 15.94 s on Linux and 31.29 s in Chromium. Both hosts agreed on the coding and eight-token score tests. The browser numerical WASM is unchanged. The Linux provider released two cancelled 2,048-position batches in 1.14 s and 1.02 s and reproduced the cold scores after cancellation. Neither a full-window run nor a long-duration stability trial was performed.

## Matrix execution in v0.7.16

The [scored fresh chat](fresh-contraction.json) asked for a Python lambda that halves its argument. Each package started in a new process with prompt caching disabled. The timer began after full checkpoint verification. The candidate ran first. Both returned `lambda x: x / 2` in a Python code block. The complete streamed score objects agreed on all 12 returned positions, including the five highest-ranked candidates at each position. Both packages counted 13 output tokens including termination.

| Metric | v0.7.15 | v0.7.16 |
|---|---:|---:|
| First visible text | 49.59 s | 34.53 s |
| Full response | 75.05 s | 49.18 s |
| Decode tokens per second | 0.471 | 0.819 |
| Process CPU to first text | 229.44 s | 192.82 s |
| Process CPU per decode step | 6.50 s | 6.65 s |
| Physical reads to first text | 4.96 GB | 4.56 GB |
| Physical reads per decode step | 137.67 MB | 51.65 MB |

This pair measures a complete response on one host. Disk traffic depends on page residency and unrelated activity. Lower elapsed time came with a small increase in CPU per decode step. An earlier run on a different question overlapped a client retry and a browser build. It was stopped and excluded from this comparison.

The [release check](verification.json) measured 19.56 seconds through the first prediction on Linux and 43.61 seconds in Chromium for the 48-position coding prompt. The browser numerical WASM stayed unchanged. Its elapsed time varied across builds. The native and browser top-five scores agreed on the coding and eight-token tests. The packaged native provider released two cancelled batches in 1.35 and 1.03 seconds.

### Paired matrix diagnostic

The [48-position comparison](row-execution.json) loaded the two provider libraries in both orders against the same host and checkpoint. The harness checked each file at the loader path before starting the process. Each run used an empty prompt cache, one prefill and four subsequent decode steps. All selected tokens and all five scores at each of the five positions matched the original diagnostic. Trial times exclude process startup.

| Trial | Provider | Prefill (s) | Four decode steps (s) |
|---|---|---:|---:|
| 1 | v0.7.15 | 21.594 | 4.395 |
| 2 | v0.7.16 | 13.599 | 4.098 |
| 3 | v0.7.16 | 15.516 | 4.345 |
| 4 | v0.7.15 | 20.973 | 4.658 |

Mean prefill fell 31.6% and mean decode time fell 6.7%. Both v0.7.16 trials selected shared execution for all admitted IQ3 rows on this host. The older provider selected fused execution for more than 97% of the rows. The measured differences include the new scheduling and transfer paths. This experiment cannot attribute the change to a single kernel. It also does not establish performance at full context or under concurrent workloads.

### What a worker wait measures

In the release check, the Linux operator partition for the coding prompt recorded 7.66 seconds of routed products, 4.66 seconds of dense row products, 0.49 seconds of general matrix operations, 2.59 seconds of recurrence, 2.39 seconds of transfer nodes, 0.76 seconds of attention, 0.64 seconds of activation operations and 0.28 seconds of other nodes. Transfer nodes include copies and gathers. Their times cannot isolate storage stalls inside other operations.

Of 2.05 seconds recorded as synchronization **inside those operations**, dispatch took 303 ms and the time from the caller finishing its share until the last worker finished took 1.70 seconds. The remaining 47 ms elapsed after both the caller and workers finished. The 1.70 seconds can include computation, scheduling delays and page faults. Counting the whole interval as synchronization overhead would overstate the savings available from removing barriers.

The [selector](../native/expert.rs) evaluated 114 geometries using 5.42 ms of thread CPU time during this prefill. It selected shared execution for 11,332,608 rows serving 46,030,848 activation lanes. The table of signed grid coefficients and scales stays immutable for the provider lifetime. A ticket owns every activation lane of its weight row. No expanded copy of the entire checkpoint is required. The [fixture results](contraction-comparison.json) include full calibration cost. In v0.7.16 the projection phase measures activation encoding and materialization measures output scatter. Earlier phase totals used different boundaries.

## Native locality and projection in v0.7.15

The [uncached 48-position coding test](verification.json) took 25.81 seconds on Linux and 33.65 seconds in Chromium through the first prediction. Both hosts agreed on all top-five scores for that prediction and each position of a separate eight-token test. The eight-token runs took 12.77 and 14.83 seconds respectively. Chromium still read 4.41 GB locally for the coding request. Its timing is sensitive to system load and page residency.

The [streamed Python trial](fresh-projection.json) uses the same 75 input positions and 13 output tokens with prompt caching disabled. Each run starts a new process. The timer starts after startup verification. Disk reads come from Linux process I/O counters, so page residency and readahead affect the results. The OS cache was left intact. Every run returned the same Python code.

| Package in trial order | First text (s) | Total (s) | Decode tokens/s | CPU to first text (s) | GB read to first text | MB read per decode step |
|---|---:|---:|---:|---:|---:|---:|
| Per-worker wakeup prototype | 42.32 | 64.05 | 0.552 | 211.04 | 4.50 | 122.91 |
| v0.7.14 | 37.61 | 53.55 | 0.753 | 236.19 | 7.61 | 71.45 |
| Per-worker wakeup prototype | 45.21 | 68.11 | 0.524 | 219.24 | 5.39 | 69.85 |
| v0.7.15 | 45.44 | 65.97 | 0.585 | 225.55 | 4.71 | 66.89 |
| v0.7.14 | 45.94 | 65.22 | 0.623 | 248.95 | 7.06 | 124.89 |

In the last pair v0.7.15 used 9% less CPU time to first text and 33% fewer physical bytes during prefill. It took 0.75 seconds longer to finish. The older package also produced the fastest run. These trials do not demonstrate a consistent end-to-end speedup. The prototype is recorded as `unicast` and was never released.

The [paired fixture](projection-comparison.json) ran two passes for each of 19 type and width combinations on the same host. The v0.7.14 provider used 69.929 ms of CPU time in total and the new provider used 15.008 ms. For IQ4_NL at width 2,048 the totals were 7.903 ms and 0.505 ms. These are small samples that include activation preparation. They cannot establish a throughput ratio for a conversation.

The recovery workload retained 200 encoded activation rows and encoded 9,618. It reused 1,038 compatible schedules and compiled 192. The provider released two cancelled batches in 1.27 and 1.48 seconds. After release the original cold scores matched. The native build compares the optimized Q8 encoders to the unmodified Verdant functions and the native exact contraction to the shared program. Its [test inputs](../native/check-projection.rs) cover both sides of rounding ties, nonfinite inputs, subnormals, extreme magnitudes, odd lengths and cancellation.

The [worker test](../native/check-slots.rs) ran 4,096 batches across 65 worker threads. This covers requests smaller than one futex word, full words, a partial third word, and scope exit before the explicit join. The Linux provider groups wakeups by the kernel bitset width and publishes only assigned work. A completed worker wakes the caller only if it has registered a wait. Single-row pointwise maps execute on the caller.

For the [prefix trial](projection-comparison.json), two chats shared the system message “Answer briefly.” The user messages were “Hi.” and “Bye.” With prompt caching enabled, the second prompt reused 21 positions and processed 13. A fresh evaluation of “Bye.” with caching disabled processed all 34. Both evaluations matched on all returned scores at two output positions. This confirms that the existing recurrent checkpoint path can restore a shared message boundary after generation.

The Linux host now uses the logical batch size for its physical batch. On this machine the reserved compute buffer grew from 2,018 MiB to 7,566 MiB. Virtual reservations are demand-paged, but long batches can increase peak physical memory use. Full-window evaluation remains unverified. The operating system controls page residency and may read beyond the selected GGUF intervals. The local advice and scheduling changes do not change the browser numerical WASM.

## Provider lifetime and cancellation

In v0.7.14 the [provider guest](provider.json) controls execution separately from request accounting. Prism validated twelve facets and exercised all eleven transitions. The release test also checks every rejected state and event pair against the emitted guest. The browser uses the same lifecycle as the native API. The [Rust table](products/lifecycle.rs) is generated from the guest for the vTensor and firmware providers.

The [schedule comparison](schedule-comparison.json) recorded 194 builds and 1,040 reuses while running one cold position, cancelling two long batches and repeating the cold position. Reuse requires the same plan, matching route indices and a valid current weight extent. Activation buffers retain capacity only. The two cancellations took 1.67 and 1.86 seconds to release a batch of 2,048 positions. The next evaluation matched the original top five scores exactly. The packaged host repeated this check in 0.94 and 0.94 seconds. These are observations under varying load.

Two passes over 19 sampled matrix formats and widths used 60.972 ms of CPU time on the previous provider and 50.488 ms on the new one. This small kernel test does not predict chat latency. The native IQ3 plan measures projection, prepared contraction and direct contraction during calibration against checkpoint data. It checks equality and prices the two implementations at the current number of distinct input lanes. The recovery workload selected direct contraction for every measured IQ3 row.

OpenTelemetry reports seconds by phase in `vtensor.provider.duration` and counts by plan in `vtensor.provider.decisions`. Address resolution includes route validation and scratch reservation. Materialization includes encoding and scattering outputs. Projection measures calibration. Contraction includes in-loop projection and waits. Synchronization measures dispatch and waiting across the worker pool. Restoration and reclamation include private prompt restoration, clearing and graph release where exercised. Intervals overlap, so adding them overstates elapsed time.

The portable host test issues an immutable projection once, uses it twice and rejects it after changing checkpoint identity. Cortex-M4 emulation agreed with 96 native output words. These checks cover the provider interface and selected numerical kernels. Full model inference on physical firmware remains untested.

## Fresh chat

The releases received the [same streamed Python request](fresh-request.json) in fresh processes. All processed the same 75 prompt positions, including the template and coding instructions. Each reported 13 output tokens and returned the same visible text. The response contained `lambda x: x * 3`. The [comparison](basis-comparison.json) identifies both native providers and both production WebAssembly files.

| Host | Release | First visible text | Complete | Decode tokens/s | CPU s/step | Storage MB/step |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Linux | v0.7.11 | 72.44 s | 112.88 s | 0.297 | 8.14 | 83.0 |
| Linux | v0.7.12 | 52.50 s | 80.63 s | 0.426 | 6.47 | 75.2 |
| Linux | v0.7.14 | 42.53 s | 59.27 s | 0.717 | 5.90 | 75.4 |
| Chromium | v0.7.11 | 168.42 s | 220.48 s | 0.231 | 17.26 | 139.7 |
| Chromium | v0.7.12 | 70.64 s | 115.03 s | 0.270 | 10.11 | 243.5 |

The [v0.7.14 Linux sample](fresh-native.json) incurred 4.49 GB of physical reads to first visible text. CPU time to first text was 239.45 seconds across all threads. The browser has not been remeasured on this streamed workload for v0.7.14.

These are single runs on a shared Linux machine. The two Chromium tests ran separately. The final Linux service check overlapped a Chromium release test. In a separate sequential comparison before the service changes, the same native compute provider took 63.90 s to show text and generated 0.366 tokens/s. These wall times are sensitive to competing workloads. The [measurement tool](../tools/measure-fresh.mjs) reports CPU work and storage reads independently. Startup, checkpoint verification at load and downloads are separate. The first visible content arrived with the first prediction. The rate uses the remaining 12 decode steps and the provider’s decode interval. The CPU column sums user and kernel seconds across the process tree. Storage is Linux `read_bytes`, which includes read-ahead and varies with filesystem cache residency. A short answer cannot predict long generation throughput.

The active GGUF expert shapes imply **1,006,632,960 multiply-accumulates** per fresh position in routed projections alone. The execution still visits the same mathematical terms. Precomputed scales and signed, scaled grid vectors replace repeated expansion. SIMD128 pairs coefficients contributing to the same Verdant sum, preserving the floating-point fold.

Each subsequent position delivered 407,372,064 bytes into browser compute memory, including embedding rows. Freshly materialized expert bytes per step went from 254,066,688 to 243,625,984. Retaining weights by the actual route costs the same resident payload budget. Distinct missing leaves are read into separate owned buffers, avoiding a full extra copy out of a combined Blob. Every newly read leaf is verified. The browser spent 55.40 s on expert reads and verification across the request, including 26.33 s checking payload identities. The local run counter counts routing batches. The leaf read counter counts individual buffers.

The comparison covers ordinary inference with the full coding prompt. The following warm-prefix results describe different workloads.

## Service checks

On Linux the installed user service reported matching runtime and training contexts of 1,048,576. The private host rejected a 1,048,641-position request with HTTP 400 and reported the complete input length. The first progress event for an admitted 1,048,575-position request reported that exact total, leaving one position for generation. The test cancelled it after the first event. This establishes the admission boundary only. Full-window evaluation, long-duration reliability and a full-context browser run remain unverified.

Cancelling the active and queued requests left the public queue empty and 100 subsequent health checks succeeded. On v0.7.12 a large cancelled batch could still occupy the private provider while the public API was idle. A graceful service reload cleared the backend. The new process completed the uncached coding request above. A scheduled check compares public and private activity and requests a drain when the backend still holds work after the API returns idle. The updater test covers rejected checksums, version selection, failed runtime verification and the queue checks. Run it with `python3 -B test/service.py`.

## Live prefix measurements

Both hosts returned identical token IDs and top-five log probabilities in all six cases. The uncached two-token browser generation returned the same distributions as the separate first and extension requests. Excluding the original winner tested whether the provider actually ran the new sampler.

| Request | Cached | Evaluated | Selected ID | Chromium | Linux |
| --- | ---: | ---: | ---: | ---: | ---: |
| First request | 0 | 1 | 49276 | 4.74 s | 6.63 s |
| Same prompt | 1 | 0 | 49276 | 7.32 ms | 6.29 ms |
| Exclude first choice | 1 | 0 | 1249 | 4.53 ms | 10.35 ms |
| Exclude first choice, show one rank | 1 | 0 | 1249 | 5.26 ms | 8.43 ms |
| Append first choice | 1 | 1 | 320 | 3.70 s | 3.47 s |
| Repeat extended prompt | 2 | 0 | 320 | 3.60 ms | 4.40 ms |

These are single observations on a shared Intel Core i7-9850H after loading local weights. Service and build work overlapped with the release check. Both providers reported 12 workers. The browser derived eight slots of 3,604,480 bytes each at the bridge heap offset of 1,050,016 bytes. CPU load and page residency varied across trials. Linux measures the private socket request through response consumption. Chromium measures the worker request through completion. Download, model startup and chat templating are outside these intervals. The extension still has to evaluate a full new position. These timings cannot predict sustained generation speed.

The [v0.7.0 release](https://github.com/afflom/vtensor-harness/blob/v0.7.0/prism/verification.json) reused every requested view on the repeat. The current release avoids all 976 view requests, so it needs zero worker hits. Its resident weight payload stays available for the next new position.

## Direct execution and score reporting

The [v0.7.5 comparison](https://github.com/afflom/vtensor-harness/blob/v0.7.5/prism/verification.md#nextn-prediction) found no consistent advantage to drafting. It also prevented reuse of the live target row. Both applications now use the target network alone. The GGUF headers identify 40 target blocks and one prediction block. The [inventory](../src/prism/nextn.mjs) verifies all 30 prediction tensors spanning 486,792,192 bytes during the page planning pass. Their indexed experts remain covered by the catalog and cannot consume worker views. With these experts excluded, planned worker payload fell from 421,527,840 bytes to 407,372,064 bytes. The largest requested workspace fell from 4,718,592 to 3,604,480 bytes. The eight-slot ring follows this smaller workspace. Total process memory also includes runtime and operating system allocations.

With probability reporting enabled, both applications retain the requested alternatives and the sampled score. A heap ranks candidates by logit and breaks ties by token ID. The vocabulary sum still includes every candidate in its original order. An exact repeat reuses one binary64 sum alongside the live row. The request uses its own sampler. A cache miss requires a new sum. Post-sampling probabilities still come from the sampler.

The [release vector](verification.json) includes a separate uncached eight-token run with five alternatives per position. All 40 scores and all eight chosen IDs matched across both hosts and v0.7.11. In v0.7.14 the run took 13.79 s on Linux and 17.18 s in Chromium, including prefill. The narrow resampling test excludes the winner and requests only one alternative. It checks the selected token’s probability against the wider ranking even though that token falls outside the displayed list.

## What the 48 input positions reused

The coding request used the checkpoint chat template and tokenizer. Its 48 positions referenced 34 distinct rows in the 248,320-entry token embedding table. The [embedding check](../tools/check-embeddings.mjs) reads the PLE metadata from GGUF and reconstructs every bigram and trigram lookup, including the EOS boundary rule. The 768 selections resolved to 664 distinct row addresses. That gives 104 repeats. The v0.7.14 worker reported 791 hits across all requested views, including experts. It still read 4.41 GB of local expert data and recorded 24.06 seconds in local reads and verification.

A token row is reusable wherever its ID appears. A PLE row depends on its window. The state passed to the next position also depends on the entire preceding sequence. The trial had no live prefix. Both hosts evaluated all 48 positions and agreed on token 71093 and all five reported scores. Through the first prediction v0.7.14 took 30.60 s on Linux and 59.61 s in Chromium. The v0.7.12 measurements were 27.32 s and 88.28 s respectively. Linux was slower in this run despite shorter sampled row timings. Host contention varies and the Chromium run overlapped native startup verification. The browser numerical WASM is unchanged. This test checks numerical agreement on the first prediction. It does not assess a complete answer.

The sequence planner no longer splits a fixed suffix off every prompt. Native vTensor shares the post gate across a stream and reads residuals in model order. Chromium uses the same rotary spectrum and indexer products. Sparse attention resolves live cells from the selected pools and incomplete tail once per query, in ascending storage order. The earlier browser path visited the tail backwards, which changed rounding in the online attention sum.

The [interleaved Linux comparison](prefill-comparison.json) used the same rebuilt host, token IDs, weights and workers for both providers. Server prompt time averaged **41.25 s with v0.7.7 and 29.84 s with v0.7.8**. Each provider ran twice. The scores matched in all four runs. The comparison isolates the provider change under variable machine load. All four runs use the revised scheduler.

## Browser weight reuse in v0.7.11

The [two profiles](visit-comparison.json) used the same 48 positions and 12 workers. Each browser started with a new model instance and an empty worker cache. Both evaluated 3,056 graph operations and returned the same five scores as Linux. In the earlier implementation the browser unpacked a weight block for each input. The [dispatcher](../pages/products.patch) now collects the input addresses for a single weight base or routed expert. The [row kernel](../pages/activations/src/lib.rs) prepares the coefficients once per strip, updates separate accumulators in the original order and scatters the results back to their graph positions.

| Diagnostic interval | Earlier program | Shared preparation |
| --- | ---: | ---: |
| Dense matrix products (515 calls) | 38.32 s | 34.18 s |
| Routed products including expert reads (120 calls) | 39.83 s | 38.73 s |
| Of which, local expert reads and verification | 24.33 s | 30.02 s |
| Routed time outside that worker step | 15.50 s | 8.71 s |
| Recurrent gated delta | 2.53 s | 2.85 s |
| Total through first prediction | 84.59 s | 79.97 s |

The probe times the main compute thread from dispatch through the node barrier, including waits. Fused work belongs to the first operation. Local expert time is part of routed time. Subtracting it still leaves coordination, copying and scheduling alongside arithmetic. Each cold run read 4,702,654,128 bytes. The page transferred 11,952 bytes of embedding payload. These counts differ from a coding request issued after earlier generations because the worker starts empty.

In the separate, uninstrumented [v0.7.11 release check](https://github.com/afflom/vtensor-harness/blob/v0.7.11/prism/verification.json), the coding prompt followed the shorter tests. Chromium took **73.39 s**, compared with [93.52 s in v0.7.10](https://github.com/afflom/vtensor-harness/blob/v0.7.10/prism/verification.json). It read 4,677,291,696 bytes and transferred 11,952 payload bytes. This measures one prediction on a shared machine. It does not establish sustained generation speed.

The [product fixture](../native/check-products.cpp) now checks both dense and routed graphs against independent single-row results. Alternating between two experts with reversed weight rows detects incorrect routing and scatter. Each sampled result must agree bit for bit. The graph probes only run in the diagnostic builds.

To repeat the profile, prepare disposable wllama trees for v0.7.10 and v0.7.11. After their regular patches, apply [the timing diff](../tools/profile-ggml.diff) with `patch -p1 --fuzz=0` in each tree. Rebuild and pack the two diagnostic WebAssembly files separately using the same Emscripten flags as [the browser build](../pages/build.sh). Keep them outside the Pages assets. From this checkout run `node tools/profile-browser.mjs PREPARED_TREE BEFORE.wasm AFTER.wasm` with the current browser overlay. The tool opens a fresh Chromium process per measurement and checks the input, scores, operation counts and payload volumes before emitting JSON.

## Browser expert reads in v0.7.10

The [previous release](https://github.com/afflom/vtensor-harness/blob/v0.7.9/prism/verification.json) passed each missing expert from the page to the worker as a buffer. The page had already authenticated the catalog and its coordinates. The worker now receives one immutable handle for each active tensor, then resolves the selected κ addresses directly. It checks the coordinate and hashes the bytes before writing them to GGML.

| Same 48-position coding prompt | v0.7.9 | v0.7.10 |
| --- | ---: | ---: |
| Logical bytes requested | 4,702,656,000 | 4,702,656,000 |
| Snapshot bytes read | 4,677,291,696 | 4,677,291,696 |
| Snapshot read calls | 8,146 | 2,107 |
| Expert bytes read inside the worker | 0 | 4,677,279,744 |
| Weight bytes transferred from page to worker | 4,677,291,696 | 11,952 |
| Chromium time to first prediction | 88.93 s | 93.52 s |

The remaining cross-thread payload was 664 distinct embedding rows of 18 bytes. Coordinates, handle grants and confirmations still cross the boundary. The [release check](../tools/check-locality.mjs) derives the cold expert volume from the target blocks and published strides. It checks the remaining payload against the embedding replay and requires zero new handle grants on the coding request.

Run `node tools/check-locality.mjs` against the published report to reproduce the counts. The catalog contains 30,720 distinct payload addresses for the 30,720 coordinates across 120 active tensors. A different coordinate cannot supply an identical expert in this checkpoint. The worker can reuse an earlier selection of the same expert while it is resident.

The worker spent 27.09 s assembling, reading, verifying and retaining the expert selections. That interval excludes the final GGML write and graph execution. Of the bytes read locally for experts, 964,706,304 came from addresses seen earlier in the session. A known address can still need a read after eviction. Read calls count Blob materializations, including those that combine several ranges. They cannot establish physical device reads. These are single runs on a shared host.

The [pilot and release traces](locality-comparison.json) used the same worker path, checkpoint, token IDs and WebAssembly. The release separates ring runs from total runs in telemetry. The pilot took 86.39 s through the first prediction, including 20.39 s inside the worker’s expert read and verification step. Subtracting that step leaves 66.00 s in the pilot and 66.43 s in the release. These intervals also include embedding reads, worker coordination, heap writes and sampling. They do not isolate arithmetic. The reduction in transferred bytes did **not** establish an end-to-end speedup. The v0.7.11 profile above measures the matrix operations that accounted for most of the remaining interval.

## Computation and replay in v0.7.9

A diagnostic build of v0.7.8 timed 3,096 operations on the coding prompt. Of 29.96 seconds inside the graph, dense products took 12.69 seconds, routed products 5.83 seconds, attention 3.69 seconds and the indexer 1.87 seconds. These totals include scheduling. The shipped build contains no per-operation probes.

The program now derives signed IQ3 vectors at build time from the verified grid. Q8 and IQ3 share an integer contraction, including the SIMD128 path in WebAssembly. The complete integer block is scaled once. Each new activation still supplies its own operands. Native vTensor prepares distinct activation addresses across the worker team and expands each symmetric activation scale once. The indexer skips excluded keys before contracting and each attention query has one ordered reduction. Workers stage output rows until all have succeeded. The browser keeps verified views in vacant slots across partial gathers within the same GGUF allocation.

In the [four-run comparison](query-comparison.json) on the same Linux host, v0.7.9 ran first and last (20.006 s and 19.345 s). v0.7.8 ran in between (26.948 s and 28.430 s). Mean server prompt time fell from **27.69 s to 19.68 s** (28.9%). All five reported scores matched in every run. This measures one prompt after model loading. It does not establish sustained generation throughput.

The [previous browser measurement](https://github.com/afflom/vtensor-harness/blob/v0.7.8/prism/verification.json) took 87.19 s for the same coding prompt and 24.72 s for the eight-token continuation. The corresponding times in v0.7.9 were 88.93 s and 31.61 s. The new worker retained 407,372,064 bytes after the coding prompt, up from 204,448,032. The read count and worker hits were unchanged on this prompt. These measurements show no end-to-end browser speedup. The [partial-gather test](../test/paging.test.mjs) verifies reuse on a subsequent visit to a retained address.

The API now owns agent results for the lifetime of the provider. Before replay, Prism checks the verified input, provider and successful stop receipt. A second process verifies the stream against that receipt before releasing text. An exact replay receives no new compute grant on the server. OpenTelemetry records reused work separately. The [agent checks](../test/agent.test.mjs) cover simultaneous requests, receipt mismatch, changed inputs and incomplete generations.

## Activation and weight transfer measurements

The [four Linux runs](map-comparison.json) used the same checkpoint, server, 12 workers and single uncached input position. The v0.7.7 provider ran first and last (1.668 s and 1.597 s). The v0.7.6 provider ran in between (2.708 s and 2.582 s). The top five scores were identical. Mean server prompt time fell from **2.645 s to 1.632 s** (38.3%). This isolates the provider change from prompt formatting, model loading and shard verification. Two samples per build cannot establish sustained performance.

The [activation comparison](activations.json) now covers broadcast addition, repeat, concatenation, scaling, post-gate residuals with and without mixing, and causal attention alongside the existing gates, nonlinearities and convolution. All 422,094 words agreed across the previous Linux provider, the current Linux provider and WebAssembly. To include the previous provider in the comparison, run `node tools/check-activations.mjs PATH_TO_TREE PREVIOUS_PROVIDER_SO` with the same prepared build tree.

On the first v0.7.9 browser request, 382,107,936 of 407,372,064 bytes (93.8%) reached the worker in the original source buffers. This avoids a copy after the verified ring placement. Coalesced or split payloads still require independent output buffers. The transfer count measures bytes, not elapsed time.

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

The [portable library](products/lib.rs) compiled for Linux x86-64, WebAssembly and bare-metal Thumb. The [driver](../tools/check-host.rs) checked activation identity, successful operations and refused inputs. The [ARM fixture](../tools/check-arm.py) ran the linked Thumb program under Unicorn 2.1.4 with Cortex-M4 floating-point support. It compared 96 output words with native execution, including both IQ3 encodings, Q8 and a nonzero state after two steps. Sixteen words cover two rows of two activations in both IQ3 grids before and after reversing consumer order. The same firmware exercised the portable cost and displacement rules. Every word matched. No physical board was measured. The [Atlas record](atlas.json) binds the formal source separately from the arithmetic evidence.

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
| Expert bytes read locally by the worker | 407,371,776 | 0 |
| Weight bytes transferred from page to worker | 288 | 0 |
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

Run `npm run prism:check` to verify both Prism guests and compare the Rust table with the guest. Run `node tools/check-portable.mjs` with all listed Rust targets installed, then `python3 tools/check-arm.py` with Unicorn 2 and pyelftools. For a streaming measurement, use `node tools/measure-fresh.mjs native .local/prism-qwen-coder prism/fresh-request.json` on an otherwise idle machine.

Build the native executable as described in the [build instructions](../README.md#build-and-verification). Activate the pinned Emscripten environment and install the Playwright Chromium binary for the upstream chat build. Run `npm run pages:build -- --verify`. To include the synthetic browser check, set `PAGING_FIXTURE` to the pinned stories260K GGUF fixture. The optional fixture runs headless and closes its local server on completion.

With a retained, fully prepared wllama tree, run `node tools/check-qwen.mjs PATH_TO_TREE` from the repository root. The command checks the native package, runs the [activation comparison](../tools/check-activations.mjs) and [product comparison](../tools/check-products.mjs), and records the results in `.local/qwen-comparison.json`. The [header check](../tools/check-nextn.mjs) takes the same build path. For the interleaved comparison, run `node tools/check-products.mjs PATH_TO_TREE WEIGHTS_DIRECTORY REFERENCE_PROVIDER_SO` and inspect `.local/qwen-row-cpu.json`. The verified build only copies the reports into this directory after all comparisons pass. The repository tests check the graph, model root, deployed WebAssembly digest, distributions and traffic counters.
