# Signed grid coordinates across browser columns

The [selection](selection.json) keeps the [deployed browser runtime](../settle/). The candidate improved the mean prompt time in both runs. Its combined generation wall clock missed the existing promotion rule by 124 ms. The spread of individual trials exceeds that difference. These observations establish neither a sustained speedup nor a sustained regression.

## Which work is independent of the activation?

A signed dictionary coordinate depends on the immutable code byte, orientation nibble and, for IQ3_S, a bank bit. The [compiler](../../tools/grid-index/lower.mjs) derives the coordinate graph through Prism's typed support relation and lowers each group to eight parallel SIMD128 indices. The same indices address the dictionary before any activation column uses those coefficients. The columns retain their own activation, integer products, scales and ordered reductions. Coincident coefficients alone cannot establish equal products.

The [address check](../../tools/grid-index/addresses.mjs) compares the indices themselves, including locations containing equal values. All 1,572,864 lane checks and 66,048 differential cases passed. The generated block remains 400 bytes. Each linked compact kernel has eight fewer static byte loads and eight additional lane extractions. The dot and multiplication instruction counts stay unchanged. These are [compiled instruction counts](instructions.json), independent of execution frequency.

The [linked row comparison](rows.json) covers 417,792 bit-identical outputs on authenticated checkpoint weights with deterministic activations. Across 16 column counts, IQ3_S improved in 16 cases for width 2,048 and 15 for width 512. IQ3_XXS improved in four at width 2,048. These fixtures do not establish which implementation the provider chooses on live work.

## Measured request costs

Each workload used candidate, control, control, candidate in fresh Chromium instances with 12 workers and a local checkpoint. The [confirmation protocol](protocol.json) committed the first observations before reversing the workload order. The [decision](../../tools/joins/promote.mjs) requires improvement without a worse mean on any clock for both the confirmation and combined observations. The table shows combined means in seconds over four launches per image per workload. Wall time includes setup and teardown.

| Workload | Clock | Deployed | Candidate |
| --- | --- | ---: | ---: |
| 48 uncached positions, one generated | Inference | 32.960 | 28.859 |
| Same | Wall | 44.272 | 38.898 |
| One uncached position, eight generated | Inference | 20.105 | 19.736 |
| Same | Wall | 29.777 | 29.902 |

All prompt launches requested 4,743,311,484 checkpoint bytes, including 4,702,642,176 first payload bytes and 40,669,308 proof bytes. The reader recorded zero repeated payload bytes. These counters do not measure physical disk I/O. Peak transport was 3,604,480 bytes. Maximum reported runtime occupancy was 2,921,600,288 bytes for the control and 2,921,600,336 for the candidate. Every run of this prompt required 44,952 routed columns and 47,135,588,352 logical multiply-accumulates.

## Numerical work beyond the model graph

A separate [instrumented candidate](exposure.json) charged the whole prompt to actual worker choices. No instrumented timing enters the comparison. For each physical tile the [observer](../../tools/grid-index/meter.mjs) records width times rows once, then multiplies by the number of input columns to recover the logical products. It separates calibration from calls using an established price.

| Tile path | IQ3_S logical products | IQ3_XXS logical products |
| --- | ---: | ---: |
| Calibration | 98,893,824 | 89,128,960 |
| Direct | 459,603,968 | 1,391,104,000 |
| Lookup | 0 | 147,292,160 |
| Compact | 21,595,815,936 | 23,353,749,504 |

The compact programs handled 95.36% of logical products in this observation. The 11,604,590,592 disclosed coefficient coordinates incurred 12,205,424,640 tile visits before calibration repeats. Splitting columns can revisit a coordinate while the operand remains pinned. Those 600,834,048 extra visits count coefficient positions, not independent reader requests or identical activation products.

The [admitted pricing program](../../tools/prices/demand.mjs) evaluates each calibration tile in both orders across three kernels, then measures rank publication and borrowing. Its eight evaluations over 188,022,784 logical products imply 1,316,159,488 additional product-equivalents, bringing evaluated work to 48,451,747,840. Product-equivalents describe the size of numerical evaluations. They cannot predict hardware instruction counts, elapsed time or the cost of verification.

The next comparison should bind a prepared group once across compatible column ranges, then price that lifetime against the cost of rereading pinned coordinates. A shared result needs matching activation dependencies as well as matching coefficients. Keep the causal reduction order and compare both endpoint clocks against the deployed image.

## Reproduction

Run from the repository root with the browser build toolchain installed. The [Prism Console receipt](equivalence.json) binds the dependency graph and evidence digests. The local verifier checks the artifacts and reconstructs the decision. The browser comparison also needs the prepared Wllama build, local checkpoint, Chromium and access to Console for the confirmation protocol.

```sh
node tools/grid-index/meter.mjs --report prism/grid-index/exposure.json
node tools/grid-index/verify.mjs prism/grid-index
node --test test/browser-grid-index*.test.mjs
bash tools/grid-index/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH
```
