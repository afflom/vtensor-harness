# Ordered transfer relations

The native service takes a tensor layout, a representation and an optional index operand. The [planner](../../native/relations/spans.rs) proves the physical extent of each input and the volume of the output before writing any result. It folds contiguous axes into spans in logical order. A selection replaces the row coordinate while preserving its plane, ordering and multiplicity. A late invalid index rejects the operation before any output is published. No per-site instruction array, index copy or expanded source matrix is retained.

The [GGML binding](../../native/relations/transfer.rs) uses that plan for compatible copy, contiguous and selected-row operations. It borrows disjoint source and index views for the lifetime of the transfer and writes directly into the admitted dense destination. Identical F32 and I32 spans preserve bytes. F16 and BF16 use the verified word projection into F32. Layouts requiring alias ordering, other codecs and non-dense destinations retain their existing C4 semantics. An invalid admitted selection is an error. No request classifier, prompt threshold or harness setting is involved.

## Measurements

The [isolated graph check](../../tools/relations/check.cpp) exercises a padded two-dimensional source, nonzero base offset and repeated and reversed indices. It checks output bits against an independent coordinate oracle. The [comparison](comparison.txt) derives width, rows and count from the admitted trunk. It measures ten graph evaluations on 2,048 indexed rows of 128 coordinates per graph, with one measurement in each direction to expose order effects.

| Storage | RC 2 passes (ms) | RC 3 passes (ms) |
| --- | ---: | ---: |
| F16 | 633.55, 666.08 | 2.36, 2.64 |
| F32 | 604.58, 708.37 | 2.31, 3.37 |
| BF16 | 627.63, 738.52 | 3.14, 3.66 |

The [service trial](result.json) includes the actual provider, cold activation, replay, temporary workspace grants, and simultaneous and isolated consumers. The cold trial had 416,645,120 bytes of raw headroom at reservation. The provider admitted a 708,435,968-byte minimum after accounting for reclaimable pages. The structured answer arrived in 31.07 seconds after readiness. Exact replay took 60.59 ms without new positions. The larger reservation returned to the measured minimum.

| Client elapsed time | Isolated | Concurrent |
| --- | ---: | ---: |
| 48 positions | 33.92 s | 33.50 s |
| One position | 5.15 s | 13.91 s |

Both responses matched the established content and top-five probability digests. The 48-position isolated run spent 680 ms in the transfer partition across five graphs, compared with 1,527 ms in the [previous trial](../word-views/result.json). Background demand varied, and the short concurrent request took longer than in the previous trial. The graph comparison does not predict full conversation speed. Cold startup, fresh prompt evaluation, paging and serial generation remain separate costs.

The Console [model and control vectors](emission.json), [flow](flow.json), [delivery receipt](receipt.json) and [combined verification](contractions.json) bind the service and its numerical evidence. The two-pass timings above are local measurements. They are independent of the Console receipts.

## Reproduction

Use the pinned checkout in `VTENSOR_SRC`, the native build prerequisites, installed dependencies and verified local shards. Choose fresh output directories. The ordinary native build includes the layout checks before compilation. Historical application identities remain independently reconstructible.

```sh
bash tools/words/build.sh .local/native
bash tools/words/qualify.sh .local/native .local/qualification
node tools/words/verify.mjs .local/qualification
bash tools/relations/compare.sh .local/native/.local/build/native "$REFERENCE_LIBRARY" .local/native/.local/build/provider/release/libvtensor_backend.so
```

To verify the checked-in evidence and reproduce the matching pipeline client independently of compilation, run

```sh
node tools/relations/materialize.mjs .local/span-client
node .local/span-client/tools/agent.mjs --pipeline
```
