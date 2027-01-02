# Browser image and coefficient lifetimes

**Retain the released numerical module.** The [decision](decision.json) checks each clock in both launch orders and the combined observations. Every comparison must improve at least one endpoint and regress on none.

## Ship the model once

The [independent export](../offline/README.md#export-an-independent-browser-bundle) takes an existing model folder, reads the authenticated placement and writes the browser operands in physical order. It verifies the receiving medium in logical checkpoint order. The [production extent](extent.json) covers 18,532,219,392 bytes and excludes 19,383,808 unrelated bytes. The physical offsets and logical file size are preserved. There is no GGUF staging step.

A [fresh chat](local.json) using the verified full-size source bundle completed in 55.34 seconds with zero external or model HTTP requests. Chromium went offline before selecting the model. Other build and verification work overlapped that run. The [transfer receipt](transfer.json) covers the source, extent and offline observations. Independent destination creation and source removal were tested with [sparse fixtures](../../test/browser-transfer-image.test.mjs). A second full-size export was not written.

## Resolve the last use inside each strip

The [compiler](../../tools/coefficient-stream/lower.mjs) derives the independent column relation from the [linear-use program](../obligations/linear.mjs). It joins the existing grouped coefficient producer to the SIMD consumer for a singleton strip, including a tail. One group is live in that source expression. A wider strip retains the [shared prepared block](../coefficient-grant/README.md). Decoding, lane correspondence and ordered reductions come from the same source. Fallible reads precede updates to the public accumulator. The linked module still contains both paths. This gives no bound on JIT spilling or cache traffic.

Across 13 shapes of Q4_K, Q5_K and Q6_K, [linked outputs](rows.json) matched by bits for 294,929 singleton and 1,976 shared outputs. Summing mean single-column matrix times gave 467.10 ms for control and 398.55 ms for the candidate. The [independent sweep](oracle.json) checked 66,048 activation cases and 327,680 scale cases. These samples do not exhaust the numerical domain.

## Fresh Chromium measurements

The [protocol](protocol.json) binds the original worker and both WASM digests. Each run used an empty prompt cache and the same local model image. The [result](equivalence.json) also binds the continuation, damage and incomplete-image checks. Each order has one observation per arm and workload. Host load can vary.

| Order | Task | Clock in source | Control (s) | Candidate (s) |
|---|---|---|---:|---:|
| forward | prefill | elapsedMs | 18.31 | 20.06 |
| forward | prefill | wallMs | 31.85 | 31.78 |
| forward | stream | elapsedMs | 43.96 | 41.67 |
| forward | stream | wallMs | 57.02 | 53.84 |
| forward | stream | firstMs | 28.02 | 27.82 |
| forward | stream | afterFirstMs | 15.94 | 13.85 |
| reverse | prefill | elapsedMs | 19.99 | 17.56 |
| reverse | prefill | wallMs | 33.02 | 30.64 |
| reverse | stream | elapsedMs | 39.53 | 41.55 |
| reverse | stream | wallMs | 51.00 | 55.45 |
| reverse | stream | firstMs | 25.02 | 26.44 |
| reverse | stream | afterFirstMs | 14.50 | 15.10 |
| combined | prefill | elapsedMs | 19.15 | 18.81 |
| combined | prefill | wallMs | 32.43 | 31.21 |
| combined | stream | elapsedMs | 41.74 | 41.61 |
| combined | stream | wallMs | 54.01 | 54.65 |
| combined | stream | firstMs | 26.52 | 27.13 |
| combined | stream | afterFirstMs | 15.22 | 14.48 |

The 48-position [candidate prompt](forward-candidate-prefill.json) issued 4,743,311,484 reader bytes and 47,135,588,352 routed multiply-accumulates. Its runtime peak was 2,921,845,160 bytes, with a separate transport peak of 3,604,480 bytes. Those peaks may overlap. Reader bytes do not establish disk traffic. The grouped projection change does not eliminate the routed arithmetic.

## Reproduce

Run the first command in a new scratch directory with the [prepared browser tree](../shell/README.md). The report replays the published evidence without downloading weights.

~~~sh
bash tools/coefficient-stream/qualify.sh "$WLLAMA" "$BUNDLE/model" "$SCRATCH"
node tools/image/offline.mjs "$SCRATCH/control" "$BUNDLE" "$SCRATCH/results/local.json"
node tools/image/transfer-evidence.mjs "$SCRATCH/results" "$BUNDLE"
node tools/coefficient-stream/report.mjs prism/coefficient-stream
~~~
