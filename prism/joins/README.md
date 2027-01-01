# Scheduling browser projections

Prism can start work on the next disclosed projection while the current projection still owns its executable spans. The numerical module, activation order and checkpoint stay unchanged.

## What a route authorizes

[The relation](../../src/prism/route-frontier.mjs) resolves the next nonempty interval in the current projection. Only after that suffix is exhausted can it advance to the next member of the same admitted family. It uses the next member's own open source, dictionary, stride and transport grant. A missing grant leaves the demand unresolved until its ordinary disclosure. First use does not predict an expert or open another source.

The provider resolves resident payloads before issuing any read. Equal missing payloads share one read within the grant. Publishing a descriptor still requires the exact generation, selected offsets, verified contents and a destination acquired after the preceding reader has joined. Changing the coordinates drains incompatible reads. A failed proof cannot publish a descriptor. Prepared bytes have no authority to supply another projection's activation, output or recurrent state.

## What the clock measures

[The planner](../../src/prism/join-cost.mjs) measures the interval from scheduling at one numerical dispatch through completion of the next gather. This includes concurrent numerical work, waiting, restoration, verification, placement and any displacement on that edge. It does not price downstream work after the join. A provider keeps mean durations by geometry, column count, outstanding payload count, proof demand and available lanes. It measures unknown alternatives on actual requests before comparing prices, and updates the chosen price on matching observations. It never repeats a numerical evaluation for calibration. A change of generation or offsets discards the observation.

The alternatives are reading at demand, reading ahead and verifying at demand, or reading and verifying ahead. For a transition priced at execution time, the third requires unverified work, an idle helper and a processor outside the active numerical team's grant. All use the same placement barrier. The grant bounds scheduling and does not guarantee physical CPU availability. Prices are local to this worker and can lag changes in host contention.

The OpenTelemetry fields distinguish mathematical work, physical occupancy and elapsed time. Route coefficients count matrix entries once per selected projection incidence. Route MACs count the corresponding logical multiply-accumulates across all activation columns. They do not measure SIMD instructions or prove actual arithmetic reuse. Source bytes measure checkpoint API traffic. Transport and runtime peaks are provider counters and do not include all browser process memory. Service times that overlap are never added to the request clock.

## Controls

All comparisons run fresh Chromium instances in both orders with the same local shards. Each request evaluates a single initial position and generates eight tokens. The verifier compares the generated IDs, reported scores, usage, model and worker evidence. The [prior worker](../ready) is the control in each block.

* [Unconditional advance](eager.json) joined the next projection but regressed in both pairs. The first candidate spent 66.70 seconds in activation under severe host contention. Its [lifecycle](eager-lifecycle.json) and [coding stream](eager-stream.json) are retained separately.
* [Locally priced advance](unconstrained.json) used idle proof helpers without charging them against the running numerical team. Mean materialization dropped from 4.55 to 3.66 seconds while mean generation increased from 15.19 to 15.82 seconds. See the [lifecycle](unconstrained-lifecycle.json) and [stream](unconstrained-stream.json).

* [Processor reservations](reserved/selection.json) constrained verification by subtracting the numerical team from browser concurrency. All 12 processors were assigned to numerics on the measurement host. This plan reduced mean generation time from 12.62 to 11.51 seconds across four pairs but increased fresh 48-position inference from 24.21 to 29.46 seconds across two pairs. The compiler refused to promote that whole worker.

## Deriving the combined worker

The [compiler](../../tools/joins/relations.mjs) validates the reserved-worker evidence, matches it to the earlier control and obtains each comparison's relation from actual joined bytes. The one-position generation trials only advanced across projections. The first-encounter prefill trials only advanced within a projection. An observation containing both kinds cannot establish the price of either independently.

For each isolated relation the compiler compares provider-ready and launch-through-delivery mean latency. Without a declared workload mix, an improvement on one clock cannot purchase a regression on another. These observations select measured scheduling across projections and the original concurrent preparation within a projection. In that original plan, helper eligibility comes from the verification grant. It can overlap the numerical workers. Reported logical processors are not a universal exclusion rule.

The selected relation policy comes from this qualification host. Its per-dispatch prices are local to the executing worker. The experiment does not establish optimality across other devices or input distributions. The comparison repeats the same public fixtures in fresh Chromium instances. It is independent timing evidence on known inputs, not a held-out prompt corpus.

## Processor reservation experiment

The [lifecycle](reserved/lifecycle.json) records nine probes. The first activation had no authorized sibling sources. The next prompt extension joined 68,501,504 sibling bytes. Exact replay issued no transport and no routed arithmetic. During the 48-position lifecycle case the disclosed route required 47,135,588,352 logical MACs across 11,604,590,592 coefficient incidences. That ratio expresses potential input-column sharing. The numerical module has the same digest as the control. The experiment does not establish that new arithmetic sharing occurred.

The [withdrawal case](reserved/withdraw.json) checks active and queued cancellation and the output of an independent survivor. [Generated-worker tests](../../test/browser-joins.test.mjs) additionally check stale coordinates and source objects, spare helper grants, a single physical slot and withheld publication on integrity failure. The grant is the worker's existing source object. This does not establish transparent migration to another worker.

## Combined worker qualification

The [request comparison](selection.json) evaluates two independent clocks. Inference starts at an activated worker. Wall time includes startup and the Chromium harness. Each block reverses the order of candidate and control. The arithmetic WASM and public fixtures match across workers. All times below are seconds.

| Request | Pair | Control inference | Candidate inference | Control wall | Candidate wall |
|---|---|---:|---:|---:|---:|
| 48 input positions and one generated | Candidate first | 36.13 | 25.02 | 45.03 | 33.48 |
| 48 input positions and one generated | Control first | 26.49 | 29.86 | 36.41 | 40.11 |
| One input position and eight generated | Candidate first | 23.30 | 18.03 | 34.98 | 28.44 |
| One input position and eight generated | Control first | 18.09 | 22.12 | 28.66 | 34.67 |

The candidate improved both mean clocks on both workloads, and lost both control-first pairs. The [48-position trials](prefill.json) averaged 31.31 seconds for the control and 27.44 for the candidate. The [generation trials](pairs.json) averaged 20.69 and 20.07 seconds respectively. Host load varied. This small sample cannot separate order and host effects from execution improvements. The within-projection plan during fresh prefill is the earlier preparation plan. The fresh difference cannot be attributed to cross-projection advance, since the first encounter has no sibling grants.

Every prefill requested 4,743,311,484 checkpoint bytes. Mean generation requests increased from 1,523,805,446 to 1,544,547,590 bytes. The two candidate runs joined 396,189,696 and 456,974,336 sibling bytes respectively. Earlier issue moves work in time and does not eliminate these reads. Peak reported transport stayed at 3,604,480 bytes. The provider reported runtime peaks near 2.92 GB. These include the provider's accounted memory only.

The [combined lifecycle](lifecycle.json) checks numerical and causal continuity. The [withdrawal record](withdraw.json) checks the independent survivor. The [coding stream](stream.json) took 54.58 seconds from submission after activation to first nonempty content and 79.59 seconds to completion. The same fixture in the [processor reservation run](reserved/stream.json) took 36.75 and 51.49 seconds. These single, unpaired streams ran under different host load and exclude UI rendering. Its lambda triples the input, but Markdown fences violate the plain-expression request. Tests used local checkpoint files, excluding remote discovery and download.

## Reproduction

Use a prepared Wllama tree, the checkpoint shards and the original Git objects used to verify release history. The qualification script builds the control first and refuses to package a candidate when either workload regresses on either mean clock. The [release decision](../../tools/joins/promote.mjs) never adds nested CPU and wait counters to elapsed time.

```sh
node --test test/browser-joins.test.mjs test/browser-ready.test.mjs
work=$(mktemp -d)
bash tools/joins/qualify.sh "$WLLAMA_ROOT" "$work"
node tools/joins/promote.mjs prism/joins
node tools/joins/verify.mjs prism/joins
```
