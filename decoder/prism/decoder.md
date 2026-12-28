# Decoder transition comparison

The [comparison](decoder-comparison.json) covers layer zero from two real checkpoints. Each input is a deterministic hidden activation with component `f32(sin((position + 1) * (component + 1)))`. Both trials advance through the Qwen convolution width plus one positions. This exercises continuation beyond the initial convolution history. These inputs bypass tokenization, embeddings and earlier layers.

| Transition | Bound tensors | Positions | Observations | 32-bit words | Differences |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen recurrent and routed | 21 | 5 | 425 | 4,197,410 | 0 |
| Muse Glimmer dense attention | 12 | 5 | 160 | 980,160 | 0 |

## What executes

The [definitions](../src/prism/decoders.mjs) specify index relations, ordered operations, parameter ports and state writers. The [compiler](../src/prism/transform.mjs) resolves dependencies once. The [transition executor](../src/prism/transition.mjs) evaluates that plan, including selections produced inside a step. It uses the same [WASM row operator](products/decoder.rs) for dense and indexed contractions. The binding supplies addressed coefficients, sizes, codec and numerical configuration. The operation identity is independent of model and tensor names.

* Qwen evaluates the hyper-connection paths, causal convolution, gated delta recurrence, output projection, routing, selected and shared feed-forward paths and residual updates. Eight ordered ordinals select among 256 experts per position. Binding the family does not imply executing every expert. The successor carries the updated convolution and recurrent states.
* Muse evaluates the [decoder definition imported from the checkpoint](muse/README.md), including normalization, query scaling, rotary positions, grouped causal attention, gating, dense feed-forward operations and residual updates. Its successor appends the current key and value. The layer's configured visibility applies on the next step. A separate [reduced-dimension test](../test/decoder.test.mjs) crosses the configured 2,048-position window with synthetic weights. It recomputes scores and the weighted value sum from retained rows on both sides of the boundary. The full-width checkpoint comparison covers the first five positions only. See the [Muse equations](https://github.com/huggingface/transformers/blob/main/src/transformers/models/muse_glimmer/modeling_muse_glimmer.py).

## Identity and authorization

Each stage derives a receipt from its definition and bindings, incoming activation address, actual selection, predecessor and absolute position. An intermediate is addressed by that invocation and its canonical operation key. The next stage receives the address directly. Only the outside input needs a content digest. The independent comparison still hashes recorded arrays for audit. A receipt describes a derivation. A conformance check supplies separate evidence for its numerical result.

The [prompt schedule](prompt-demand.md) derives which computations must survive across intermediate positions, including the exact selections required for provenance.

The [execution family](execution-family.md) admits multiple graphs on a single provider. A session requires an executable and receipts verified outside the provider for mathematics, indexing, representation and execution. The caller passes a revocation signal. Aborting it closes the session, clears published handles and releases its leased representations. Changing the owner or invalidating a backing requires revoking that lease before admitting the replacement. The loader remains responsible for authenticating storage and keeping each admitted span immutable. The isolated `probe` interface used to collect conformance data grants no authority to serve a model.

A live successor is an opaque capability. Replaying the same input from the same predecessor can reuse an existing live result. The weak index cannot prolong the lifetime of the state. A different predecessor supplies a different set of states. A copy of a handle, or a handle from another session, is rejected. A diagnostic observer can inspect intermediate values on evaluation. A reuse hit skips those evaluations.

## Execution and storage

The provider holds verified encoded rows in WASM by operand address, shape, codec and ordinal. A new activation can borrow an existing row. Selection changes preserve common expert blocks. Scale vectors reside in their decoded numerical format. Ordered projections share broadcast activations across selected ordinals. The provider exposes the forthcoming fixed dependencies when execution begins, then adds selected ordinals when routing resolves. Retirement uses measured restoration cost, observed distance, known dependencies and a shared byte grant.

The row provider maps the available WASM address range above the guest heap boundary. The byte grant accounts separately for borrowed values, active workspace and aligned input and output scratch. Each contraction resolves intervals of complete rows that fit the remaining grant, the backing extent and the kernel's address range. Surviving rows are consumed first, before loading missing rows can displace them. Every result goes to its original output coordinate and every dot product keeps its reduction order. An inadmissible row stops execution.

The [causal history provider](history.md) retains one payload per new convolution row and shares surviving rows across branches. Explicit diagnostic requests and checkpoint exports still receive the full chronological state.

The [row scheduler](../src/prism/transition.mjs) binds a broadcast activation to compatible consumers using its incoming edge, codec, width, encoded size and alignment. Independent selected inputs retain their own positional correspondence. A shared input remains reclaimable between consumers, with the next use disclosed and the measured encoding cost available for pricing. The final consumer releases its lease. Interrupted evaluations also release outstanding leases. Replay and a new evaluation are accounted for separately.

A finite next-use distance rules out an obligation-free retirement, even when measured restoration takes zero microseconds. The placement tree tracks this fact through disclosure, consumption and expiry. If every interval has a cost, two stacks maintain ordered summaries of overlapping intervals. The [comparison tests](../test/return-index.test.mjs) enumerate every possible starting address for each fixture and check that each priced offer is queried only once in that pass.

The graph compiler calculates last uses through views and prevents reuse while a value can escape to a successor. Compatible intermediates reuse workspace. A sigmoid with a single immediately following product can fuse while retaining the intermediate binary32 rounding. Delta updates write a fresh immutable successor directly from the predecessor. Attention replaces a path in a persistent tree of rows. Older branches retain their original values. The visibility policy determines which slots remain reachable.

The [reader counters](decoder-residency.json) describe a five-position checkpoint run. They count encoded operands requested **after** the private loader has already verified the source material. The grant bounds managed payloads. WASM high-water memory, runtime overhead, retained sequence handles, output buffers and backing copies are distinct. These counters cannot establish total physical memory, disk traffic, or a wall-clock improvement.

## Model composition

The [text adapter](../src/prism/text.mjs) binds the complete Muse text schedule, with one decoder definition reused for all 52 layer bindings. Lookup and embedding normalization feed the ordered layers, then the learned final norm, vocabulary projection, multiplier and tanh softcap. A separate greedy graph includes token selection. Generation takes its stop condition from the caller. The application seal records distinct bindings and obligations for logits and greedy selection.

The [tests](../test/decoder.test.mjs) bind the complete public text metadata without loading weights. A synthetic two-layer BF16 model executes the whole path through continuation, branching and generation. A [separate comparison](muse/README.md#complete-text-comparison) reads the original 52-layer checkpoint through the same executor. The [Qwen text comparison](trunk.md) now runs the entire main path through this executor, including both layer kinds and vocabulary boundaries. The conformance executor is separate from the production service and site.

## Numerical scope

The WASM implementation decodes GGUF coefficients and BF16 directly. Products and ordered additions round separately to binary32. Transcendental calculations use binary64 intermediates with explicit rounding. The [independent C++ reference](../tools/decoder-reference.cpp) uses GGML type traits to decode GGUF rows, expands BF16 itself and computes the layers with separate loops. Floating-point contraction is disabled. The [driver](../tools/decoder-trial.mjs) compares bytes at every recorded intermediate, including selected ordinals and state, before recording the digests. The comparison exposed a one-word difference when query scaling rounded the constant too late.

This checks the specified arithmetic on the recorded inputs. Production Qwen also quantizes activations. Muse inference can round activations to BF16. The text comparisons cover ordered coefficient evaluation. They cannot establish equivalence to other activation formats, vision processing or production performance. The shipped chat and API still serve Qwen.

## Reproduce

Use a prepared wllama checkout containing the GGUF reader, the local Qwen checkpoint, the native GGML build under `.local/build/native`, Node dependencies, a C++20 compiler and Rust with the `wasm32-unknown-unknown` target. Put [the second Muse shard](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B/resolve/4bc2b4050e6e7ea0d989131dbe55d7eb5b1a72aa/model-00002-of-00012.safetensors) in the archive directory. Its SHA-256 is `ad167f48c44a5a82a9e4202f9ec31aa5f6f8a98c8a786f660bfc99e717a2b044`.

```sh
npm run decoder:check -- /path/to/prepared-wllama /path/to/shard-directory
```

The check rebuilds and compares the WASM binary, verifies the checkpoint sources and [operand manifest](decoder-operands.json), extracts the layer operands into temporary storage, builds the independent reference and reproduces the entire comparison file. Neither checkpoint is included in the repository.
