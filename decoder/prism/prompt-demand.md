# Resolving prompt demand

The [local Qwen trial](prompt-demand.json) ran the full 40-layer text graph on a fresh five-token completion, `9 + 4 =`. All four runs matched the [independent native reference](../tools/prompt-reference.cpp) bit for bit across 248,320 vocabulary scores at the end of the prompt and another 248,320 scores after one continuation. The two paths produced the same causal addresses. Each executor selected and fed back its own token. The trial checks numerical agreement and does not grade an answer.

## What the graph requires

The [transition compiler](../src/prism/transition.mjs) starts at the successor writers and selections recorded by the causal identity. It follows numerical, selection and physical kernel dependencies in reverse through each stage and through composition. A stage contributes its output if a downstream stage needs the value. An external lookup still validates its input. Stage addresses, input identities, positions, prior addresses and routing decisions remain in the chain even when the corresponding output has no reader.

The resulting schedule determines which immutable operands to disclose, which selected representations to resolve, which activation encodings have another use, and when a temporary can retire. No layer number, architecture name, prompt length or expert count participates in the rule. Intermediate frames never enter the cache as complete results. Earlier public handles remain owned by their callers.

`run.prefill(inputs, previous)` accepts an iterable and uses one input of lookahead to determine the final position. The last position always produces the full requested value. Passing a per-position observer requests the full trajectory. Use `returnedObservations(labels, receive)` for diagnostics on just the returned positions. An ordinary unobserved prefill already uses the causal schedule. Indexed validation, leased authority, cancellation and cleanup apply to both.

## Mapping weight demand

The [projection planner](../src/prism/projection-mapping.mjs) separates mapped address space, transported weight bytes and resident executable views. At graph binding, a matrix with a known selection count contributes the minimum volume required by that many distinct ordinals. If several consumers address the same immutable matrix, the largest of their individual requirements is guaranteed. Adding their counts could double-count shared ordinals. A dynamic selector contributes only after its domain is known.

The provider subtracts resident bytes from the guaranteed volume for each addressed operand. Once the graph discloses actual expert indices, it counts uncovered intervals for each distinct ordinal. It can extend its mapped address space collectively up to the vacant grant and the provider's address limit. Planning never evicts a live operand, authorizes a new weight, or reads an unselected expert. The location of the last live weight accounts for gaps left by temporary workspaces. Retiring that weight invalidates the recorded end address.

A successful read publishes byte coverage. A failed read releases its claim without subtracting a sibling's coverage. Later requests still have to satisfy the exact span and alignment of each admitted operation. The WASM mapping can grow again for an actual placement. Once extended, it cannot shrink in this guest. Its length and the pool's live bytes measure different resources.

## Previous and current executors without observation

The [timing trial](prompt-runtime.json) compared the [previous](projection-control.json) and [current](decoder-runtime.json) graph implementations. The changed modules were the mapping planner and transition executor. Both used the same WASM guests, admitted weights, five input tokens and capacity. Neither requested intermediate activations. Both produced the same token, causal successor and subsequent greedy continuation. Each sample used fresh guests and had zero result cache hits.

| Execution order | Prompt | Continuation | Prompt GC duration | Continuation GC duration |
| --- | ---: | ---: | ---: | ---: |
| Current | 12.77 s | 2.74 s | 1.43 s | 0.60 s |
| Previous | 27.95 s | 7.61 s | 16.08 s | 5.11 s |
| Previous | 30.53 s | 7.98 s | 16.53 s | 5.38 s |
| Current | 14.85 s | 4.74 s | 1.78 s | 0.70 s |

The mean prompt time fell from **29.24 to 13.81 seconds**. Mean continuation time fell from **7.80 to 3.74 seconds**. Each continuation is one token. These two trials per version cannot establish sustained generation speed. Startup, authentication and guest creation are outside the timed intervals. Even this short prompt remains too slow for interactive use.

| Work per phase | Prompt | Continuation |
| --- | ---: | ---: |
| Earlier projection memory extensions | 3,153 | 350 |
| Current projection memory extensions | 121 | 40 |
| Mapping growth in either executor, bytes | 2,969,239,552 | 149,225,472 |
| Peak accounted pool in either executor, bytes | 2,980,630,691 | 3,129,808,039 |
| Bytes read in either executor | 2,974,985,760 | 149,104,032 |
| Matrix products in either executor | 7,251 | 1,475 |

The [driver](../tools/compare-prefill.mjs) counts successful projection memory growth calls and checks the resulting byte lengths. Node's performance observer collects GC events beginning within each timed interval. Their durations are summed independently and may overlap other activity. They are already included in elapsed time. OpenTelemetry records the duration, reads, products, mappings, GC observations and successor for each phase. Results describe Node 22.23.2 on this host. Browser collectors and board memory providers can behave differently.

To reproduce, run `node tools/compare-prefill.mjs /path/to/wllama /path/to/previous` from the current checkout. The previous local candidate is commit `e17827d968b37f76e297ba49724b6b40b40e5785`. Both checkouts must have their pinned dependencies installed. The comparison validates both source manifests and requires equal bindings and WASM artifacts.

## Score comparison with observation

The two arms used fresh guests, identical model bindings and the same capacity grant, in full, causal, causal, full order. There were zero result cache hits. The control requests all predictions, as the earlier executor did. Its observer also incurs the cost of exposing intermediate logits and can prevent fusion. The comparison measures both effects together.

| Prompt measurement | All predictions | Causal prefix |
| --- | ---: | ---: |
| Time, first pair | 15.67 s | 12.17 s |
| Time, reverse pair | 12.44 s | 10.83 s |
| Mean | 14.05 s | 11.50 s |
| Matrix products | 7,375 | 7,251 |
| Activation encodings | 3,620 | 3,568 |
| Projection memory extensions | 165 | 121 |
| Extensions planned collectively | 160 | 119 |
| Encoded operand bytes requested | 11,253,872,160 | 9,788,585,504 |
| Bytes read by the operand provider | 3,001,306,656 | 2,974,985,760 |
| Peak bytes in provider accounting | 3,006,984,355 | 2,980,663,459 |

Four intermediate positions omitted 132 graph operations in total. The reduced demand avoided 1,465,286,656 requested bytes, including resident uses. Reads dropped by 26,320,896 bytes. Reader counters measure the provider boundary and cannot establish physical disk traffic. The pool peak excludes memory outside its accounting.

The mean prompt time improved by 18.1% in this small experiment. Independent input authentication, layout import and graph binding took another 42.66 seconds once before the trials. Continuation still required 1,475 matrix products. Continuation time varied between 2.35 and 2.92 seconds across all runs. This does not establish faster sustained generation.

## Reproduction and scope

From the candidate root with the prepared native build, checkpoint, WASM guests and wllama tree, run `bash tools/check-prompt.sh /path/to/wllama /path/to/empty-results`. The [driver](../tools/prompt-demand.mjs) checks the executable dependency manifest, compares raw reference score bytes, verifies branch identity and release, and emits the prompt and continuation counters through OpenTelemetry. Timing and realized residency can vary with the host.

[Tests of shared dense layers](../test/decoder-admission.test.mjs) cover borrowed handles, interrupted inputs and observation scope. [Recurrent tests](../test/recurrence.test.mjs) check that an intermediate routed position reads selection weights while unrequested experts remain unread. The [sliding attention test](../test/restart.test.mjs) checks the physical lifetime of the retained KV and output payloads.

These measurements cover the graph executor under Node and WASM with a native GGML reference. They exclude the packaged chat server, browser and embedded devices. No model weights or conversation data are included in the public fixture.
