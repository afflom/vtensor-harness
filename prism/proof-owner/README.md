# Browser proof ownership and placement

**Keep the released worker.** Neither candidate passed the [latency comparison](decision.json). Both used the same numerical WASM, addressed operands and verification law as the control. The results show why the number of proofs left to assign and the number of buffers still to place must be tracked separately.

## Two obligations for one address

The released worker counts every unwitnessed address at the start of a gather. Some arrive verified by peers. Those receipts skip the post-placement proof function, so its original count can remain positive after the last local check. A positive count permits sending work to a peer when the owner might already be free.

The [compiler](../../tools/proof-owner/lower.mjs) applies the [support relation](../obligations/proof-owner.mjs) to the distinct, authorized addresses in this gather. The proof-only worker assigns each new check once. A prior witness or a peer claim removes that address from the local proof domain. A claim cannot authorize reading the result. Each delegated check still needs a validated reply.

The [placement-aware worker](../../tools/proof-owner/placement.mjs) also tracks every outstanding physical delivery, including a previously verified buffer. It can delegate a check while the owner has another range to place and a proof worker is available. With the same operands, changing the order of arrival changes which work can overlap. Neither plan requests another buffer, increases the provider grant or alters the ordered reduction.

The [compiled-worker tests](../../test/browser-proof-owner-worker.test.mjs) delay a proof while another placement finishes. The descriptor stays private until the delayed reply is accepted. Duplicate operands share one interval. A wrong reply coordinate prevents publication and releases the private intervals.

## Paired observations

Times are seconds, control / candidate. Each order uses a fresh Chromium process per observation. The forward run starts with the candidate. Reverse starts with the control. Each comparison has its own controls. Both timed probes use the verified local image through the browser volume loader. They measure the worker outside the chat UI. The stream clock starts at request submission and first text requires a non-whitespace content delta.

| Worker comparison | Order | 48-position evaluation | First visible text | 75-position answer |
| --- | --- | ---: | ---: | ---: |
| Proof-only | forward | 30.46 / 42.13 | 33.54 / 40.19 | 53.05 / 60.36 |
| Proof-only | reverse | 20.83 / 18.88 | 32.29 / 35.97 | 54.39 / 51.49 |
| Proof-only | combined | 25.65 / 30.50 | 32.91 / 38.08 | 53.72 / 55.93 |
| Placement-aware | forward | 23.47 / 21.25 | 33.86 / 36.55 | 50.86 / 58.35 |
| Placement-aware | reverse | 25.20 / 24.51 | 33.89 / 30.81 | 50.48 / 46.67 |
| Placement-aware | combined | 24.33 / 22.88 | 33.87 / 33.68 | 50.67 / 52.51 |

In the placement-aware trials, the prompt improved in both orders. The streamed answer moved in opposite directions. The mean time from first content to completion rose from 16.80 to 18.83 seconds. A small reduction in average time to first content did not carry through to completion. Each stream used the same 75 input positions and generated 13 tokens. Those timings cannot isolate token decoding from the other work that overlaps it.

The [protocol](protocol.json) covers both worker identities and the order and endpoints of the comparison. It was recorded after the exploratory proof-only comparison began and before the placement-aware trials. The [selection program](../../tools/proof-owner/verify.mjs) independently checks both orders and their combined means. Each must improve at least one endpoint and regress on none. Full launch time and time after first text also participate. These small samples cannot establish a population speedup or isolate the cause of a timing change.

## Independent physical accounting

For the 75-position stream the table reports means across the two orders, except for the largest reported runtime peak. Reader counters do not measure disk traffic. Runtime and pool peaks are provider observations. Browser process memory can differ. The [ledger](../obligations/proof-ledger.mjs) separately verifies counts and bytes. It distinguishes proofs on the read worker, proofs on a peer after placement, and proofs on the owner.

| Comparison | Worker | Post-placement checks by peers | Repeated expert reads | Reader bytes | Peak runtime bytes | Routed MACs |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Proof-only | control | 1,246 | 3,854.5 | 7,890,223,634 | 2,921,974,664 | 85,714,796,544 |
| Proof-only | candidate | 254.5 | 3,529.5 | 7,757,308,434 | 2,921,974,608 | 85,714,796,544 |
| Placement-aware | control | 1,252.5 | 3,572.5 | 7,776,461,330 | 2,921,974,712 | 85,714,796,544 |
| Placement-aware | candidate | 1,065 | 3,535 | 7,758,262,802 | 2,921,974,664 | 85,714,796,544 |

Each 48-position run addressed 11,067 new expert payloads and read 4,743,311,484 bytes, including 4,702,642,176 expert bytes. Every run performed 47,135,588,352 routed multiply-accumulates across 44,952 columns. The scheduling change does not reduce this first-encounter demand. Hashing, transportation and waiting overlap and are never added to the request clock.

The [Console receipt](equivalence.json) binds the comparison to the observations and integrity checks. Both candidates matched the reference prompt scores and stream text. The [proof-only](residual/check-candidate-lifecycle.json) and [placement-aware](physical/check-candidate-lifecycle.json) lifecycle trials also check the released scores for replay, extension and generation. Verification of a graph alone cannot establish the elapsed time or result of an inference.

## Reproduce

Run from the repository root with a prepared Wllama tree, a verified Prism model folder and an empty scratch directory. The qualification command requests new Console receipts. The replay command checks the saved receipts locally.

~~~sh
node tools/proof-owner/verify.mjs prism/proof-owner
node --test test/browser-proof-owner*.test.mjs
bash tools/proof-owner/qualify.sh "$WLLAMA" "$MODEL_FOLDER" "$SCRATCH"
~~~
