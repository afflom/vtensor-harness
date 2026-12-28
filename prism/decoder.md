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

Each result binds the exact parameterization and operand addresses, input, predecessor, position, new state and output. Only a handle issued in the same session can supply a predecessor. The trial rejects a copied handle and checks that starting cold on the final input changes the result. A candidate for `session` needs independent verification of mathematical, indexing, representation and execution obligations for the binding and executable. The comparison uses the isolated `probe` interface. It grants no permission to serve a model.

## Numerical scope

The WASM implementation decodes GGUF coefficients and BF16 directly. Products and ordered additions round separately to binary32. Transcendental calculations use binary64 intermediates with explicit rounding. The [independent C++ reference](../tools/decoder-reference.cpp) uses GGML type traits to decode GGUF rows, expands BF16 itself and computes the layers with separate loops. Floating-point contraction is disabled. The [driver](../tools/decoder-trial.mjs) compares bytes at every recorded intermediate, including selected ordinals and state, before recording the digests. The comparison exposed a one-word difference when query scaling rounded the constant too late.

This checks the specified arithmetic on the recorded inputs. Production Qwen also quantizes activations. Muse inference can round activations to BF16. Those profiles, other layer kinds, full model outputs and performance require separate comparisons. The shipped chat and API still serve Qwen.

## Reproduce

Use a prepared wllama checkout containing the GGUF reader, the local Qwen checkpoint, the native GGML build under `.local/build/native`, Node dependencies, a C++20 compiler and Rust with the `wasm32-unknown-unknown` target. Put [the second Muse shard](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B/resolve/4bc2b4050e6e7ea0d989131dbe55d7eb5b1a72aa/model-00002-of-00012.safetensors) in the archive directory. Its SHA-256 is `ad167f48c44a5a82a9e4202f9ec31aa5f6f8a98c8a786f660bfc99e717a2b044`.

```sh
npm run decoder:check -- /path/to/prepared-wllama /path/to/shard-directory
```

The check rebuilds and compares the WASM binary, verifies the checkpoint sources and [operand manifest](decoder-operands.json), extracts the layer operands into temporary storage, builds the independent reference and reproduces the entire comparison file. Neither checkpoint is included in the repository.
