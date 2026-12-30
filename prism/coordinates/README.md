# Checked coordinate operations in the Linux provider

[RC 6](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.6) promotes the pinned vTensor index kernel from test use to the production dependency graph. The [binding contract](../../native/coordinates/bindings.json) declares the operations. The [build](../../native/coordinates/authority.mjs) checks their identities and files against the upstream locks, LexLean production results, compiler inputs, attestations, programs, certificates and Rust targets. The application carries the program and implementation digests in its execution schedule. The build consumes upstream evidence and does not rerun the Lean prover.

| Operation | Physical use |
|---|---|
| TensorIndex.elementOffset | Scalar and strided coordinates for RMS normalization, hyper-connections, attention mask, key and value rows, and index score origins |
| AttentionGraph.evaluate | Query, weight, mask, output and key row origins, including the first key of a split interval |
| AttentionGraph.excluded | Visibility in the attention reduction |
| NativeBackend.planMemory | Division of the admitted score or row domain among available workers |

An index fragment borrows the key span identified by the graph. It no longer slices through a separately reconstructed cache plane. RMS normalization partitions the admitted output directly and avoids a vector of mutable row references. The output stage still separates potentially aliased inputs from publication. The position of the temporary provider source tree is remapped in the Rust build.

## Boundaries

The [native adapters](../../native/coordinates/coordinates.rs) translate GGML coordinates to the imported ABI. The [host](../../native/coordinates/runner.diff) retains ownership of borrowed spans, thread dispatch, range checks, query factor preparation and output publication. The transformation preserves the existing numerical laws. The signed radix reducer, the projection cost selector and the host's causal checkpoint decisions remain separately implemented. This change establishes no new generation or performance claim for browser or bare-metal targets.

## Reproduce

Use a checkout at the release commit, installed dependencies, the native prerequisites, the pinned vTensor checkout in VTENSOR_SRC, the prior provider library and verified local model files. Use new directories.

```sh
bash tools/words/build.sh "$PWD/.local/coordinate-build"
bash tools/coordinates/qualify.sh "$PWD/.local/coordinate-build" .local/coordinate-results "$RC5_LIBRARY" 11880
node tools/coordinates/verify.mjs prism/coordinates
node tools/coordinates/materialize.mjs .local/coordinate-client
```

Run `node tools/coordinates/challenge.mjs "$VTENSOR_SRC"` at the pinned upstream revision to challenge the binding checks in memory. This changes no files in the checkout.

## Measurements

The [activation and attention fixture](views.json) compared 2,361 float outputs per run across a strided input, both hyper-connection variants and masked multi-head attention. All words matched on one and 12 threads in RC 5 and RC 6. The [score comparison](index.json) checked every output of each interleaved run and a separate single-worker run. The times below are means for the 12-thread trials in the same comparison. Workload and system pressure differ from earlier comparisons.

| Synthetic graph | RC 5 | RC 6 |
|---|---:|---:|
| 11,880 keys, one query | 10.89 ms | 10.51 ms |
| 2,049 keys, five queries | 9.46 ms | 7.73 ms |
| 13 keys, three queries, two streams | 0.54 ms | 0.45 ms |
| One excluded key, one query | 0.13 ms | 0.18 ms |

The [packaged request](result.json) returned the correct structured answer after 49 prompt positions and seven generated tokens in 25.15 s from readiness. Exact replay took 236 ms with no new prompt or generation work. The 48-position trial took 35.45 s alone and 31.08 s concurrently. The one-position trial took 3.65 s alone and 6.49 s concurrently. The same trials on RC 5 took 52.11, 37.28, 3.50 and 8.00 s respectively. The scores and content matched under both forms of scheduling. These individual runs cannot establish a general latency improvement. They do not measure a complete OpenCode session.

The [fork test](probe.json) compared a live prefix, a restored prefix and independent evaluation. The restored request reused nine positions and resolved one in 1.28 s. Independent evaluation resolved all ten in 3.61 s. The live branch took 4.65 s. Tokens, content and reported probabilities matched. The [Console receipt](equivalence.json) ties the imported identities, comparisons and delivery evidence to this release.
