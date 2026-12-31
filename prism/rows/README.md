# Shared numerical rows on Linux

Two HTTP clients can need the same numerical input and different decisions. A consumer whose grant ends at its first sample leaves the prompt row live. The Linux scheduler now derives this read effect from the [browser access law](../../src/prism/row-access.mjs). An already admitted worker can serve other waiting readers of that same row, then a consumer that may advance it.

The schedule uses the existing model, owner, ordered messages, template and tools. Requests that decline prompt caching cannot join. The worker still checks the actual token sequence, recurrent position, slot, adapter, backend and logits eligibility. No logits are exported. No state crosses worker address spaces. Each request retains its sampler, stream, verifier and OpenTelemetry accounting. Production has no wait interval or configured group size.

The group closes at the first handover. Later arrivals cannot keep a team indefinitely. A secondary worker retains its reservation across the group and closes it once at the end. Withdrawal removes a waiting dependency. Failed or cancelled producers cannot transfer a lease. A live read requires the writer to finish exporting state, but can proceed while the immutable export is being verified. A separate execution provider must establish its own access to verified state.

## Numerical comparison

The workload uses the existing 48-position coding fixture. One consumer suppresses the prior winning token and the other receives the original distribution. Both consumers request one sample with its highest log probability. Each is checked against a separate uncached evaluation on each executable. The test compares the returned text and the entire reported log-probability digest.

| Concurrent HTTP pair | RC 17 | RC 18 |
| --- | ---: | ---: |
| Maximum observed active workers | 2 | 1 |
| Fresh prompt positions | 96 | 48 |
| Reused prompt positions | 0 | 48 |
| Time until both samples arrived | 27.91 s | 18.54 s |
| Matches against independent samples | 2 of 2 | 2 of 2 |

This is one comparison after readiness. Host load varied. The [control](control.json) and [candidate](joined.json) distinguish time to readiness, concurrent elapsed time and independent reference runs. This experiment measures a shared prefill and separate sampling decisions. It establishes neither a sustained generation speedup nor fusion of unrelated matrix products.

The [publication test](retention.json) holds verification in flight while two more readers consume a single prepared snapshot. [Separate branches](branches.json) each recovered 77 positions and evaluated 25 new positions on independent workers. [Migration](upgrade.json) exercises service replacement and a streaming restart.

## Reproduction

Use the [RC 17 Linux distribution](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.17), the verified checkpoint and a clean staging directory. The build checks the previous executable, verifier and numerical backend. The workflow requests real Prism Console receipts for the generated graph. The local tests establish the physical and numerical observations.

```sh
bash tools/rows/build.sh "$work/app" "$previous"
bash tools/rows/qualify.sh "$work/app" "$work/results" "$previous"
node tools/rows/verify.mjs prism/rows
```
