# Deriving expert, token and sparse attention selection

The [rank compiler](../tools/derive-rank.mjs) defines the priority of two distinct source ordinals. A greater finite binary32 score precedes a smaller one. Equal scores, including signed zeros, prefer the lower unsigned ordinal. The priority tuple and numerical domains determine the law address. The number of rows, vocabulary size, storage address, layer and expert names do not enter it. The [JavaScript](../src/prism/rank-kernel.mjs) and [allocation-free Rust](products/rank.rs) sources are generated from the same law. Changing the direction of either comparison changes its address.

The [execution adapter](../src/prism/selection.mjs) derives the required work from how the graph produces and consumes scores.

| Demand | Access | Realization | Extra score storage |
| --- | --- | --- | --- |
| Single winning token | Addressable logits | Scalar reduction retaining score and ordinal | No array |
| Ordered expert selection | Addressable probabilities | Heap of output ordinals referencing existing probabilities | No array |
| Visible attention pools | One-pass traversal of causal history | Retain winning scores and ordinals, then order the ordinals by position | One binary32 score per retained pool |

The graph supplies distinct ordinals. Array indices establish that property for expert and token selection. The pool reader checks each ordinal against the expected reverse traversal of completed pools. The raw stream interface assumes unique ordinals from its producer. It consumes every candidate once and invalidates the producer callback when enumeration ends. A provider scratch claim is returned on success or failure. The score-ranked extraction used for experts would be redundant for causal consumers. Only surviving pools are sorted by ordinal before expansion, and the incomplete tail remains visible. Numerical reductions within the attention operation retain their existing order.

## Independent verification

The [comparison](rank.json) joins the native and Prism decoders by token position, logical layer and value role. The [native observer](../tools/rank-reference.patch) records probabilities and selected indices using the tensor's own strides. Native runs with and without the observer compared every output score bit. The [Prism execution](../tools/rank-trial.mjs) receives only the public input prefix, consumes its own predictions and checks each required observation once. It also checks every score digest and successor against the [full decoder trajectory](planes-trunk.json).

| Evidence | Result |
| --- | --- |
| Native routing at 40 layers and five positions | All 51,200 probabilities and 1,600 ordered expert indices matched |
| Native vocabulary at five positions | All 1,241,600 scores and five greedy predictions matched |
| JavaScript, native Rust and WebAssembly | 215 cases each, including reverse enumeration, ranking and causal presentation |
| Streamed score workspace in this comparison | 2,048 bytes peak, in the 512-winner synthetic pool case |
| ARM bare metal | Rust library compiled for thumbv7em-none-eabihf |

The five positions exercise the router and readout. They do not reach sparse attention pruning. The additional synthetic pool and tie cases exercise the ordering rules. The [attention tests](../test/attention.test.mjs) separately check pooled scoring, causal expansion and every incomplete tail length. The comparison guest is a numerical verifier. The deployed browser and native service have not been switched to it. No board execution, long-context performance or end-to-end speedup is inferred from these tests.

## Reproduction

From a candidate checkout with the prepared build, verified weights, native libraries and Rust targets installed, use the following commands. The complete [numerical suite](../tools/check-semantic.sh) includes this sequence. The reference and comparison directories contain public numerical fixtures and should be private to the invoking user.

```sh
set -eu
work=$(mktemp -d)
mkdir "$work/native"
bash tools/check-rank.sh "$work"
bash tools/trace-rank.sh "$work/native"
node tools/rank-trial.mjs "$WLLAMA_BUILD" "$work/native"
node tools/rank-vectors.mjs "$work" "$work/native" > "$work/rank.json"
cmp prism/rank.json "$work/rank.json"
node test/rank.test.mjs
node test/attention.test.mjs
```

The report includes the WebAssembly binary digest. Reproducing that digest also requires a matching compiler toolchain. This observation used rustc 1.97.1 (8bab26f4f 2026-07-14). The [host verifier](../tools/rank-check.rs) checks the same little-endian input cases on both executable targets. The [vector driver](../tools/rank-vectors.mjs) compares each result against a full independently sorted reference. No vocabulary contents or weight payloads are stored in the report.
