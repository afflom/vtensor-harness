# Browser preparation cost by operand visit

The [compiler](../../tools/visit-price/lower.mjs) derives the work an activation requests from the projection contract and the Console program. A price scope records single and shared encoded visits, rank publication, borrowing and the number of columns served by each rank mode. The scope also retains the provider grant and contention coordinates. Equivalent counts allow comparisons of measured costs. They confer no right to share an operand, skip a proof or reorder a reduction.

The [learning bound](../obligations/learning.mjs) counts how many first observations could possibly inform a later choice within a fresh execution. This is a bound on opportunities. It assigns no duration to an observation. The [comparison](../../tools/visit-price/observe.mjs) also tests whether a decision survives removal of each paired launch. The browser keeps its existing worker when the evidence fails admission.

## Verification

Run `node --test test/browser-visit-price*.test.mjs` from the repository root. The checks derive the compiler witness again, verify its source binding and check the [dependency graph](graph.json) against the [Console receipt](equivalence.json). The receipt attests to the graph. Reproducing the timing decision requires the local run records.

Run `bash tools/visit-price/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` from the measured checkout to collect a new comparison. The prepared source and checkpoint requirements follow the [browser qualification script](../../tools/port-source/qualify.sh). The script keeps the records in the scratch directory and submits a [schema-checked graph](../../tools/visit-price/receipt.mjs) for verification. Use `node tools/visit-price/verify.mjs EMPTY_SCRATCH/results` to check those records against the same site.
