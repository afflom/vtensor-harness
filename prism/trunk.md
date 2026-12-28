# Qwen text inference through Prism

[The GGUF adapter](../tools/import-trunk.mjs) reads dimensions, layer schedules, embedding tables and codec tags from the admitted checkpoint. The [text binding](../src/prism/trunk.mjs) constructs an executable chain from parameterized [definitions](../src/prism/decoders.mjs). Neither execution nor the row engine selects an architecture by name. The [binding report](trunk.json) records every stage, the parameter digest, the ordered roots for logits and greedy selection, and the identities deferred to the separate prediction head.

| Operation | Realization on this checkpoint |
| --- | --- |
| Input | IQ4_NL vocabulary lookup and broadcast to four residual streams |
| Conditioning | Causal n-grams, unsigned 64-bit mixing, Q1_0 lookup, normalization, gating and dilated convolution |
| 30 recurrent layers | Convolution history and gated delta matrix successors |
| 10 indexed attention layers | Grouped KV, partial rotary coordinates, pooled keys and ordered visibility |
| All 40 feed-forward paths | Joint gate and up selection, ordered mixture and shared expert |
| Output | Hyper-connection mixing, vocabulary contraction and explicit greedy selection |

The main path binds 882 tensors. The remaining 30 form the separately identified NextN branch. Ordinary autoregressive evaluation does not invoke NextN. The input is an ordered stream of text token IDs. Tokenization, media processing and speculative generation are outside this comparison.

## What is shared

The same expression language, provider, WASM coefficient kernels, workspace and causal executor serve [Muse](muse/README.md#complete-text-comparison) and Qwen. Operands identify their authenticated source, byte span, shape and codec. A selected expert adds an ordinal. The index path carries normalized complete pools and the raw unfinished aggregate. It includes the unfinished tail and consumes selected positions in causal order. While every key is visible, ranking cannot alter the result. The short checkpoint trajectory crosses a pooling boundary. A reduced [ranking test](../test/trunk.test.mjs) separately crosses the selection budget and branches from an older predecessor.

A positioned file reader can fill a newly admitted matrix directly in the provider's WASM heap. Resident hits reuse the pointer. A borrowed in-memory view has its own installation cost. Vocabulary and conditioning rows are decoded separately. [Physical counters](trunk-residency.json) distinguish encoded demand, direct matrix bytes, staged matrix bytes and reuse. These counters exclude authentication, reference execution, allocator overhead, state and activation traffic. Whole-process peak memory remains unmeasured.

## Reproduction

Use the prerequisites in the [layer comparison](decoder.md), the prepared wllama GGUF reader and the two original Qwen GGUF shards in the local application data directory. The Muse shard is unnecessary for this gate.

```sh
node tools/import-trunk.mjs /path/to/prepared-wllama | cmp - prism/trunk.json
npm run trunk:check -- /path/to/prepared-wllama
node tools/trunk-native.mjs
bash tools/check-dot.sh /path/to/prepared-wllama
npm run encoded:check -- /path/to/prepared-wllama /path/to/node/include/node
```

The [trial](../tools/trunk-trial.mjs) verifies the complete source files before running. The [C++ reference](../tools/trunk-reference.hpp) reads original rows by file offset, uses GGML type traits for coefficient decoding, evaluates the equations separately and chooses its own continuations. The WASM provider runs independently. Its driver compares bytes before publishing the [trajectory](trunk-comparison.json). The reference receives the same GGUF metadata and weights. A shared error interpreting that metadata would require a separate implementation to detect.

The fixture starts with one complete n-gram from the existing coding prompt. It advances beyond the longest initial convolution and pooling widths. For each position it compares the input streams, conditioning indices and residual, every routed selection and layer residual, convolution and delta successors, attention keys, values and visible indices, all vocabulary scores and the selected token. The compressed pool state and the full dilated convolution history are exercised through continuation. They are not separately compared word by word.

The [packaged comparison](trunk-native.json) evaluates the exact same prefixes with the installed-format runtime. The ordered coefficient arithmetic decodes each coefficient before multiplying by a binary32 activation. The packaged implementation also quantizes activations and uses different accumulation kernels. A matching argmax is weaker than equal logits. The coefficients trial confers no serving authority, end-to-end speed claim or equivalence to that profile.

## Encoded activation contract

The [encoded trajectory](encoded-comparison.json) uses the same graph builder, shape bindings, row scheduler, continuation logic and observer as the ordered WASM trajectory. The compiler specializes the numerical declaration of every weight contraction, including rank-one weights. Index relations and unrelated operations retain their meanings. Dependent computation identities change. Ordered execution receipts cannot authorize the encoded graph.

The [Node-API adapter](../tools/encoded-rows.cpp) reads each weight type's activation codec from GGML. It prepares that representation in a provider lease, then reduces the requested rows directly into the output view. The [provider](../tools/encoded-provider.mjs) uses the loaded CPU and base library digests to scope the numerical contract. The check requires Linux, a C++20 compiler, compatible Node headers containing `node_api.h` and the same installed GGML libraries to reproduce the receipt. It does not load the adapter into the chat service.

The [recorded run](encoded-residency.json) used 3,620 encodings for 4,575 requests. Reusing 955 prepared inputs avoided writing 3,482,880 bytes. The provider evaluated 13,052,040 rows. Five positions on the sealed build took 17.20 seconds including observation and comparison, excluding source authentication and the separate reference run. All 875 recorded observations covering 85,344,555 words matched the reference. Each graph produced its own causal states and predictions. Both use the same GGML CPU functions for individual rows, so agreement tests composition and data handling. It cannot independently validate those numerical kernels.

## Isolating the numerical difference

The [controlled comparison](dot-profile.json) uses the same input IDs at every position. The [driver](../tools/dot-profile.mjs) verifies the source shards and the graph identity. It records the library digests, vocabulary score digests and top-token log probabilities. The [arithmetic adapter](../tools/dot-profile.hpp) changes the independent reference in a temporary build only. The earlier adapter left the rank-one shared expert gate in scalar arithmetic. The packaged model uses a matrix product there. The updated trial includes that weight in the same contraction domain as the other projections. The graph, routing equations, state transitions and non-matrix operations stay fixed. Computed selections and states can change as a consequence of numerical differences.

| Matrix arithmetic | Ordered greedy predictions |
| --- | --- |
| Decoded weights and ordered binary32 products in Prism and C++ | 25, 271, 6065, 3296, 198 |
| Encode and decode each activation using the GGML dot input type, then reduce in order | 25, 271, 6065, 3296, 198 |
| Same encoded activation, GGML CPU vector dot on the original weight rows | 25, 271, 6065, 3296, 25 |
| Packaged native inference on the same prefixes | 25, 271, 6065, 3296, 25 |

Activation rounding changed all five score digests and preserved the greedy choices. Switching to encoded dot products reproduced the packaged token change on this trajectory. The largest absolute difference between the encoded trial's computed log probability and the server's reported value was 0.186 at zero-based position four. The previous comparison with a scalar shared expert gate reported 0.485. All five vocabulary score digests agree between the encoded Prism check and the adapted reference. The driver computes log probabilities from the entire vocabulary in binary64. The server exposes only the winning token's log probability in this trial. Full score parity, the first divergent operation inside the packaged runtime and longer trajectories remain unverified. Keep these arithmetic profiles distinct when reusing a computed result.
