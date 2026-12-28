# Indexed attention across causal successors

The experimental decoder now holds one view of the selected positions and their authorized causal root. The result depends on the logical sequence of KV rows. Changing a row program or process preserves that dependence. The [mixed restart](mixed-restart.json) changes the row program in both directions and checks the score digest and causal successor at each restored position.

## What runs

[Row definitions](../tools/derive-rows.mjs) generate typed operations for the two arithmetic contracts. The [index compiler](../src/prism/incidence.mjs) resolves the declared operand relationships. The [traversal](../src/prism/attention.mjs) follows the union of selected paths in increasing absolute position, including the cycle boundary of a wrapped window. The caller supplies visibility. Out-of-order or missing entries fail validation.

* The Qwen binary16 path decodes a key and value group once per visible position. All query heads using that group consume it immediately. Each head preserves its own pivot, normalization mass and accumulated output in causal order. The generated score and weighted updates retain the declared rounding and the finite binary16 exponential lookup.
* The Muse binary32 path retains separate score, normalization and weighted-value steps. Each view is traversed once per consumer. Fusing this path into the online reduction would require separate numerical evidence.
* The [selector](../src/prism/selection.mjs) keeps the requested winners in a heap, using output ordinals as index storage and borrowing one binary32 score per winner. Equal scores favor the lower ordinal. Routing returns rank order. Pooled attention restores chronological order. A causal view translates one ordinal per winning group into absolute positions and appends the unfinished suffix. An observer of the selection still gets every row ordinal.

The pooled score workspace scales with selected groups. Scoring still visits every complete group when pruning is required. The online attention trial used 2,176 bytes of managed scratch for two widened rows and two head vectors. This excludes the output, stored state, selection IDs, lookup table, tree, other live allocations and runtime overhead. The trial released its entire scratch lease.

## Demand before ranking

For a prefix of length `n`, group width `p` and selected row budget `k`, the completed groups contain `n - n % p` rows. Only a strict excess over `k` can exclude a group. Until then the index relation is the identity. The graph drops that edge from key and value views, then traces demand back from outputs, requested observations and all state writers. This removes the unused query projection, normalization and rotation. Key pooling still runs on every position. A restored or branched cursor resolves its schedule by position. The same schedule determines weight requests, activation sharing, plane reuse and workspace release.

At the admitted Qwen dimensions, the first possible exclusion occurs on input 2,052. Before then the direct view needs no row IDs. At that boundary, 512 leased 32-bit group ordinals replace 2,048 row ordinals. Ranking also borrows 512 scores. The [boundary tests](../test/visibility.test.mjs) use synthetic scores at this geometry and compare complete reduced layers across different group widths and split points. The full-weight [handoff trials](operand-handoff.md) cover the unpruned region. They preserve the entire score vector and the original successor identity.

## Measurements

The [first run](attention-costs.json) and a second recorded native trace produced the same output digests, counts, scratch peak and program identities. Timings are in milliseconds for each whole set of calls. Each row used the previous implementation, the shared traversal twice and then the previous implementation again.

| Input | Previous | Shared | Shared | Previous |
| --- | ---: | ---: | ---: | ---: |
| Native, first run | 117.85 | 12.72 | 7.61 | 96.97 |
| Native, repeat | 121.30 | 13.59 | 7.87 | 101.10 |
| Sparse, first run | 1,381.52 | 90.45 | 87.49 | 1,366.03 |
| Sparse, repeat | 1,390.32 | 99.11 | 91.73 | 1,415.32 |

All 50 Qwen attention outputs spanning 150 visible row visits matched native binary32 values exactly on each pass. These five positions never require pooled pruning. The sparse fixture repeats observed KV rows, skips alternate completed pools and keeps the unfinished tail. It selects 2,051 of 4,099 positions. Its reference is the earlier head-major arithmetic. This is a synthetic visibility stress test. The timings exclude selection, trace preparation, validation, model projection and application costs. Host contention and runtime warm-up varied. No end-to-end chat speed or full-context capacity follows from these times.

An earlier clean rebuild used the same heap selector on all five tokens and reproduced the [complete comparison](semantic-trunk.json) and [restart outcomes](semantic-restart.json). The [selector tests](../test/attention.test.mjs) compare every winner count in a fixture against stable sorting, exercise ties and reversed enumeration, and check every unfinished group length for the imported pool width.

## Reproduction

Follow the [numerical trial setup](numerical-continuity.md). Run `node test/attention.test.mjs` for the focused regressions. The full `tools/check-semantic.sh` run invokes `node tools/measure-attention.mjs "$work/trace"` while the native trace exists and checks every receipt field except duration. The [earlier traversal](../tools/attention-control.mjs) is a test control. The browser, installed API and embedded provider have no measured improvement from this experiment.
