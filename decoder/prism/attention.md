# Indexed attention across causal successors

The experimental decoder now holds one view of the selected positions and their authorized causal root. The result depends on the logical sequence of KV rows. Changing a row program or process preserves that dependence. The [mixed restart](mixed-restart.json) changes the row program in both directions and checks the score digest and causal successor at each restored position.

## What runs

[Row definitions](../tools/derive-rows.mjs) generate typed operations for the two arithmetic contracts. The [index compiler](../src/prism/incidence.mjs) resolves the declared operand relationships. The [traversal](../src/prism/attention.mjs) follows the union of selected paths in increasing absolute position, including the cycle boundary of a wrapped window. The caller supplies visibility. Out-of-order or missing entries fail validation.

* The Qwen binary16 path decodes a key and value group once per visible position. All query heads using that group consume it immediately. Each head preserves its own pivot, normalization mass and accumulated output in causal order. The generated score and weighted updates retain the declared rounding and the finite binary16 exponential lookup.
* The Muse binary32 path retains separate score, normalization and weighted-value steps. Each view is traversed once per consumer. Fusing this path into the online reduction would require separate numerical evidence.
* The [selector](../src/prism/selection.mjs) keeps the requested winners in a heap, using output ordinals as index storage and borrowing one binary32 score per winner. Equal scores favor the lower ordinal. Routing returns rank order. Pooled attention restores chronological order, expands the winning groups in place and appends the unfinished group. Before pruning becomes possible every position participates. The model determines the winner count and group width.

The pooled score workspace scales with selected groups. Scoring still visits every complete group when pruning is required. The online attention trial used 2,176 bytes of managed scratch for two widened rows and two head vectors. This excludes the output, stored state, selection IDs, lookup table, tree, other live allocations and runtime overhead. The trial released its entire scratch lease.

## Measurements

The [first run](attention-costs.json) and an independent native trace from a clean rebuild produced the same output digests, counts, scratch peak and program identities. Timings are in milliseconds for each whole set of calls. Each row used the previous implementation, the shared traversal twice and then the previous implementation again.

| Input | Previous | Shared | Shared | Previous |
| --- | ---: | ---: | ---: | ---: |
| Native, first run | 119.12 | 12.79 | 8.32 | 102.10 |
| Native, repeat | 110.96 | 12.20 | 8.72 | 95.79 |
| Sparse, first run | 1,485.35 | 95.57 | 93.42 | 1,405.24 |
| Sparse, repeat | 1,306.85 | 90.03 | 87.97 | 1,290.15 |

All 50 Qwen attention outputs spanning 150 visible row visits matched native binary32 values exactly on each pass. These five positions never require pooled pruning. The sparse fixture repeats observed KV rows, skips alternate completed pools and keeps the unfinished tail. It selects 2,051 of 4,099 positions. Its reference is the earlier head-major arithmetic. This is a synthetic visibility stress test. The timings exclude selection, trace preparation, validation, model projection and application costs. Host contention and runtime warm-up varied. No end-to-end chat speed or full-context capacity follows from these times.

The clean rebuild used the same heap selector on all five tokens and reproduced the [complete comparison](semantic-trunk.json) and [restart outcomes](semantic-restart.json). The [selector tests](../test/attention.test.mjs) compare every winner count in a fixture against stable sorting, exercise ties and reversed enumeration, and check every unfinished group length for the imported pool width.

## Reproduction

Follow the [numerical trial setup](numerical-continuity.md). Run `node test/attention.test.mjs` for the focused regressions. The full `tools/check-semantic.sh` run invokes `node tools/measure-attention.mjs "$work/trace"` while the native trace exists and checks every receipt field except duration. The [earlier traversal](../tools/attention-control.mjs) is a test control. The browser, installed API and embedded provider have no measured improvement from this experiment.
