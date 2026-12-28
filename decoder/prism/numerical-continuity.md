# Numerical continuity through a decoder restart

The [comparison executor](../src/prism/transition.mjs) ran the Qwen text graph for five consecutive positions, including two greedy continuations. The [native observer](../tools/trace-trunk.cpp) ran the same tokens through the packaged llama and vTensor libraries with and without observation. The two native runs had identical raw logits. The [Prism observer](../tools/trace-prism.mjs) read the original model operands independently. It received no native activations, routes, logits or state.

## What matched

The [comparison](semantic-trunk.json) covers 40 main decoder layers. At each position the [checker](../tools/compare-semantic.mjs) joins the two traces by position, layer and operation. It requires exact byte equality before recording a digest. A missing, duplicated or differently sized required observation fails the run.

| Observed value | Arrays per position |
| --- | ---: |
| Residual after attention and after the feed-forward block | 80 |
| Recurrent successor matrix | 30 |
| Rotated query, key and index query, value before storage, attention before gating | 50 |
| Full vocabulary scores | 1 |

Across five positions, 82,406,400 intermediate binary32 words and 1,241,600 logits agreed bit for bit. The five highest scoring token IDs were 25, 271, 6065, 3296 and 25. The historical API log probability is rounded separately, so it can differ from a binary64 normalization of identical logits.

Agreement at the readout alone missed a defect. Before using the pinned rotary calculation, all five vocabulary vectors agreed while eight internal attention rows differed. The graph now advances the geometric phase with Verdant's binary32 operation at each frequency. The numerical contract covers the plain NEOX rotation used in this trial.

The [separate layer trial](nonlinear-layers.json) executed one recurrent Qwen decoder and one dense Muse decoder over five positions each. A separately composed C++ reference checked 390 Qwen and 150 Muse arrays. These two trials use ordered coefficient projections. The full Qwen comparison uses encoded projections. All three trajectories share the same projection executable, nonlinear kernels and state machinery. The [combined run](shared-provider.json) uses one live instance of each guest. The implementations share some arithmetic definitions, so this tests their composition and realization.

## Deriving and placing recurrent results

[The compiler](../tools/derive-recurrence.mjs) reads the binary32 recurrence and readout expressions used in [the numerical contract](../src/prism/activation-graph.mjs). It resolves scalar, row and lane dependencies and emits [a Rust kernel](products/recurrence.rs). The same decayed row feeds prediction and correction. The projection consumes the resulting row directly. The shared arithmetic module supplies exponential evaluation, exact dot products and the rounded inverse root. No source dimensions, layer numbers or tensor names are compiled into the kernel.

[The state provider](../src/prism/recurrent-state.mjs) requests the extents disclosed by the actual chain. Each active result keeps a stable word offset. A new successor has disjoint writable storage. A typed view is resolved at the point of consumption, including after WASM memory grows. Each resident frame is charged against the same grant that limits the weight provider. The current linear memory high-water mark still counts after a frame is released. The underlying guest is subject to its WASM address space. It cannot spill live recurrent state to another address space on capacity exhaustion.

During prefill only the last handle escapes. Prompt intermediates are released after their final use. Returning an existing live result preserves its owner's handle. During branching the caller can release any finished handle with `run.release(handle)`. The last owner releases the frame. Restoration verifies the immutable state in the new guest before publishing the root. Corrupt data, denied authority and failed transitions cannot publish a partial successor.

The [earlier measurement](transport-control.json) and the [resident measurement](semantic-trunk.json) have the same graph binding, numerical laws, intermediate digests, logits and causal successors. The executable identities differ.

| Activation guest traffic over five positions | Earlier | Resident |
| --- | ---: | ---: |
| Bytes written | 372,341,360 | 57,768,560 |
| Bytes read | 363,739,760 | 49,166,960 |
| Total bytes | 736,081,120 | 106,935,520 |

The reduction is 629,145,600 bytes, or 85.47%. The 30 recurrent layers use 60 MiB for one full position. The trace kept the source and its new successor live together, peaking at 120 MiB of recurrent payload. That is a consequence of this particular demand. Live branches can increase the peak. Instrumentation snapshots, checkpoint reads, other workspaces, retained files and browser overhead are outside these counters.

[Two paired comparisons](recurrence-costs.json) used actual layer inputs and reversed the execution order. Five updates moved 21,299,200 bytes with copies and 327,680 bytes with resident state. The copied runs took 49.04 and 44.34 ms. The resident runs took 45.25 and 42.11 ms. Both paths checked every successor and readout against the native layer reference. These short measurements include placement, execution, activation transfers and frame release. They omit model loading and checking the answers. They cannot establish a whole-model latency improvement.

## Which work survives

The [mixed restart](mixed-restart.json) crosses the earlier and current activation and projection programs in both directions. Both runs commit to the same admitted numerical domain. [Encoded projections](encoded-contractions.md) describes the packed operand access, performance samples and reproduction.

[Graph specialization](../src/prism/decoders.mjs) attaches a numerical law to each replacement and retains the original dependencies that still have consumers. A shared gate and up computation can use the vTensor SwiGLU row program. Its scalar suffix remains local to each row. Routed probabilities keep their own normalization. The [indexed attention reduction](attention.md) reads grouped binary16 KV views in causal order and maintains a running pivot, mass and weighted row. It requires no separate score and probability arrays for that attention head. Selection and visible indices still consume memory.

[Convolution history](history.md) now shares unchanged rows across successive evaluations, with a canonical snapshot taken only when an observer or checkpoint requires it. The [continuation store](../src/prism/continuation.mjs) preserves little-endian binary16 payloads and their type in the causal state. The binding commits to arithmetic and operands. The [authority checks](restart.md) apply again on restoration. A replacement process receives an independently trusted root and a scoped grant. Reopening a root verifies the retained data before it can be consumed.

The [restart trial](semantic-restart.json) terminated the evaluator after the three-token prefix and again after the next position. The supervisor retained the authenticated source descriptors. Checkpoint authentication and layout admission took 45.00 seconds once. The prefix required 4,425 projection products in 22.59 seconds.

| Replacement process | Setup | Restore | Extent bytes read | Prefix weight reads | Prefix products | New products | New position |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| First | 269 ms | 749 ms | 66,260,950 | 0 | 0 | 1,475 | 5.44 s |
| Second | 331 ms | 875 ms | 66,285,582 | 0 | 0 | 1,475 | 5.80 s |

The repeat admitted the source in 44.29 seconds and evaluated the prefix in 21.61 seconds. The replacements restored in 815 and 929 ms. Evaluating the new positions took 5.48 and 5.39 seconds.

An independent [overlapping restore](state-payloads.md) ran with both roots authorized. The storage reader skipped 60 previously verified KV extents when their live predecessor was present.

Both resumed steps matched the uninterrupted successor addresses and full score digests. Setup excludes process launch. Restoration includes verification of state extents. The supervisor retained source authority throughout. A cold supervisor must authenticate its model again. These observations under shared host load do not establish a production speedup.

## Reproduction and limits

Use the pinned vTensor checkout, built native libraries, prepared wllama tree, authenticated decoder operands and local checkpoint described in [the graph comparison](activation-graph.md). Use an empty result directory. The script rebuilds the activation guest and both projection guests and checks the deterministic receipts. The restart report contains new timings. Its assertions check the required continuation values and work counts during execution.

```sh
VTENSOR_SRC=/path/to/vTensor bash tools/check-semantic.sh \
  "$WLLAMA_BUILD" "$DECODER_OPERANDS" "$RESULTS"
node --test test/recurrence.test.mjs test/nonlinear.test.mjs test/restart-evidence.test.mjs
```

Run `bash tools/check-recurrence.sh` for the standalone native numerical check and the no-std WASM and Thumb builds. The standalone checks require no checkpoint. Regenerate the Rust equations with `node tools/derive-recurrence.mjs`. The build rejects stale generated code.

This experiment covers a fixed text trajectory. It does not cover attention pruning beyond the model's selection domain, long-running capacity, every intermediate, auxiliary prediction layers, full Muse parity, board execution or recovery after a browser refresh. The [native conversation handoff](handoff.json) is a separate API trial using native slot files. The graph probe cannot issue a production authorization, import those slots or change the installed service.
