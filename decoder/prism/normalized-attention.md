# Ordered attention under a physical workspace grant

The [schedule](../src/prism/realizations.mjs) follows a weighted sum to its probability row, scaled query-key contraction and two visible state views. The [join](../src/prism/ordered-attention.mjs) checks the reduction axes, producer occurrences, key and value roots, selection and exclusive use. An observed or shared score or probability still has its own lifetime. No model name, tensor label or fixed number of heads controls the join.

The activation guest lends the span it already reserved for the bound graph. The coefficient implementation can reuse an idle provider workspace. Complete rows are normalized in place. Each group of heads visits the authorized keys, normalizes its rows and consumes the corresponding values in causal order. The original output and stored KV rows remain live. The borrowed span never extends into recurrent state.

When a complete row exceeds the available span, the [compiler](../tools/derive-normalization.mjs) partitions the same expression at the maximum and mass reductions. The retained prefix holds scores and then weights. Remaining scores are evaluated on demand during three ascending passes. The two numerical definitions differ.

* The coefficient law accumulates rounded exponentials in binary32 and divides each weight by the sum.
* The Verdant law accumulates in binary64, rounds the reciprocal to binary32 and multiplies each weight by that reciprocal.

No approximation, context clipping or change to the online binary16 Qwen attention law is involved.

## Measurements

The [native comparison](relations.md) covers five actual positions of the imported Muse attention layer. The joined calculation used 480 score products, with a peak of 640 borrowed bytes. The independently expanded calculation verified the intermediate arrays against C++. Successor state was persisted, restored and used at the next position.

For the [window experiment](../tools/measure-normalized.mjs), the five independently checked key and value rows were repeated across the imported sliding window, with a wrap in the physical tree. The query came from the last native position. This tests the complete attention geometry on synthetic history. It does not represent 2,048 fresh prompt positions.

| Schedule | Separate score and probability arrays | Peak borrowed scratch | Score products | KV leaf visits |
| --- | ---: | ---: | ---: | ---: |
| Expanded reference | 524,288 B | Separate normalization workspace | 65,536 | 4,096 |
| Existing guest scratch | 0 B | 155,648 B | 65,536 | 8,192 |
| Zero score workspace | 0 B | 0 B | 196,608 | 196,608 |

All three output arrays matched bit for bit. Neither joined schedule grew guest memory. The memory figures measure the named intermediates. They exclude the queries, live causal state, output, runtime and other provider allocations. The leaf visits show the cost of smaller working sets. The comparison establishes no latency improvement or universally optimal traversal. The provider currently maximizes reuse of an available span. Predictive pricing of alternate spans and additional traversal work remains open.

The [record](relations.json) includes the result digest, native comparison and OpenTelemetry attributes under `muse.window`. See [reproduction](relations.md#reproduce). Run `node test/normalized-attention.test.mjs` for exhaustive scratch sizes on small fixtures, sparse selection, wraparound and live recurrent-state isolation. The decoder package is independent of the installed Linux service and Pages chat.
