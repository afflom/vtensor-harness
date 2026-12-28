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
| [Previous guest schedule](https://github.com/afflom/vtensor-harness/blob/decoder-v0.7.31/decoder/prism/relations.json) | 0 B | 155,648 B | 65,536 | 8,192 |
| Balanced guest schedule | 0 B | 131,072 B | 65,536 | 8,192 |
| Zero score workspace | 0 B | 0 B | 196,608 | 196,608 |

All output arrays matched bit for bit. The guest retained its existing memory size. The memory figures measure the named intermediates. They exclude the queries, live causal state, output, runtime and other provider allocations. The leaf visits show the cost of smaller working sets. The comparison establishes no latency improvement or universally optimal traversal. The new provider minimizes the simultaneous row count for the same number of traversals. It has no measurements here for trading more traversals against other live work.

## What the released span serves

For demand `n` and a feasible grant of `g` complete independent units, [the common rule](../src/prism/representation.mjs) derives `passes = ceil(n / g)` and `width = ceil(n / passes)`. For 32 heads with room for 19, both schedules perform two traversals of each kind. Two batches of 16 need 24,576 fewer bytes. The output occupies 16,384 bytes of the released space, removing a separate workspace claim. The balance remains available inside the guest. The reserved WebAssembly memory does not shrink.

The compiler follows alias lifetimes through the last consumer and bounds the prefix needed by intervening operations. The guest rejects overlapping scratch requests while the loan is live. The native layer replay reused output space at each of its five steps. The same extent rule balances fresh projection transfers without repartitioning existing immutable rows.

## Immutable representations

The [signed-rank adapter](../src/prism/executable.mjs) derives worker rounds from the same domain rule. The [cost comparison](../src/prism/lifetime.mjs) prices the current evaluation and expected subsequent consumers using measured direct, publication and read durations. A disclosed victim is charged its actual restoration price even when historical demand predicts no use. Unpriced mandatory work prevents optional displacement. Growth beyond displaced bytes uses measured restoration pressure and reuse distance. No reuse threshold is set by format.

This adapter is tested with provider leases and a separate SIMD128 numerical check. The portable text module now uses the [signed projection guest](rank-projection.md) with its own measurements. These measurements do not establish a signed-rank speedup or a joint optimum over every executable and future demand.

The [record](relations.json) includes the result digest, native comparison and OpenTelemetry attributes under `muse.window`. See [reproduction](relations.md#reproduce). Run `node test/normalized-attention.test.mjs` for exhaustive scratch sizes on small fixtures, sparse selection, wraparound and live recurrent-state isolation. The decoder package is independent of the installed Linux service and Pages chat.
