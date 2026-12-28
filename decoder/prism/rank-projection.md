# Signed projections in portable text inference

The [text binding](text-binding.json) admits one [SIMD128 guest](../dist/ranked-graph.wasm) with direct contraction and signed-rank execution. The CLI and portable module both use it. An immutable view encodes coefficients independently of the activation. Each new input still needs quantization, multiplication and ordered reduction. Reading a view never replays an earlier output.

## When to prepare a view

The [provider](../src/prism/rank-provider.mjs) tracks demand by operand and interval. Measurements are local to the guest, numerical basis, interval length and output batch geometry. The direct execution establishes its own cost. Once repeated demand is indicated, calibration compares publication and subsequent consumption against the direct result. Both source and view must fit the grant. Calibration cannot evict existing representations or pay for memory growth.

For a forecast of *v* additional uses, the projected saving in microseconds is

    (1 + v) × direct − (publish + v × read)

Publication includes the first product and placement. The provider also charges for displacement, restoration pressure and observed memory expansion. Unpriced expansion cannot be admitted. A profitable publication replaces the encoded source only after completion. The resident interval retains its logical coverage and charges its actual physical bytes until retirement. The decision is local to each request for an interval. It gives no guarantee of global optimality with unknown future routing.

The [execution estimator](../src/prism/execution-prices.mjs) separates the first measured invocation from subsequent samples. Once sustained evidence exists, the recent duration and the running mean compete on their cumulative prediction errors. The verifier times numerical comparisons separately. When preparation appears uneconomic, direct work on eligible requests funds further probes. After *n* probes costing *c* microseconds in total, the next comparison can run once eligible direct work reaches *n × c*. This limits the fraction spent exploring a consistently expensive path as evidence accumulates. The decision also needs available space. A refused placement can be reconsidered with a later grant.

[Demand history](../src/prism/demand.mjs) now records both consecutive hits and gaps ending in a return. It estimates a delayed return from completed gaps divided by their total length, weighted by the probability of missing the immediate next selection. An open gap adds elapsed distance to the price of a potential displacement. A causal cut clears this evidence. Intervening experts leave it intact. Each observed ordinal requires one record per stream, independent of context length.

The [displacement quote](../src/prism/lifetime.mjs) includes any required write, restoration and growth pressure on bytes beyond the displaced span. Disclosed consumers override the forecast. A prepared operand's quote includes its checkpoint restoration and the measured additional cost of the cheaper next evaluation over a resident read, when priced. The provider tracks these estimated opportunity costs separately from elapsed time. A calibration relinquishes the borrowed span and cannot displace other work.

## Transfer between programs

The [direct](rank-handoff.json) and [reverse](rank-reverse.json) trials use distinct compact and unrolled implementations. They share a verified signed layout derived from the source codec, alphabet, block definition, alignment, lanes and stride. Each reader requires its own authorized image and fresh execution lease. Prices are scoped to program and geometry. The [storage owner](../src/prism/operand-link.mjs) clears the private prefix on release and holds immutable operands in place. Ownership ends on revocation. This experiment spans execution instances within a single process.

| Writer → reader | Inherited reads | Prepared bytes consumed | Retained next position | Empty next position |
| --- | ---: | ---: | ---: | ---: |
| Compact → unrolled | 323 | 185,221,120 | 3.357 s | 3.303 s |
| Unrolled → compact | 318 | 182,353,920 | 3.989 s | 4.145 s |

All four continuations computed 1,465 products, matched all 248,320 scores by digest and returned the same successor and token 984. Retaining the operand pool reduced checkpoint-reader traffic from 2,229,797,792 to 130,007,040 bytes per continuation. That comparison includes both encoded and prepared operands. It cannot isolate the benefit of signed views. Inherited bytes measure accesses to existing memory and are separate from checkpoint transport. See the [encoded controls](operand-handoff.md).

## Numerical evidence

The [checkpoint sweep](rank-coverage.json) read 13,035,896,832 bytes of IQ3_S and IQ3_XXS operands after opening the checkpoint. It verified 30,720 expert matrices across 120 tensors. For each matrix, both implementations produced identical prepared bytes. The driver compared both outputs against the previous compiled guest, cleared the encoded sources, exchanged the views and used a changed activation for independent reads. All 62,914,560 float32 comparisons per program matched bit for bit. The two deterministic inputs per matrix test these checkpoint rows and activation fixtures. They do not prove equality on all inputs.

The [layer trial](rank-projection.json) uses native layer activations and 40 matrices per projection. The following single-run means in microseconds per matrix exclude checkpoint I/O, placement and eviction. The direct column uses the previous compiled guest. These observations do not set a threshold.

| IQ3_S | Direct | Publish and compute | Read and compute |
| --- | ---: | ---: | ---: |
| Gate | 399.3 | 638.2 | 161.2 |
| Up | 388.9 | 607.0 | 146.6 |
| Down | 407.1 | 636.4 | 148.2 |

## Text comparison

The [three runs](linked-text.json) executed under Node, including the browser-target module. The first two use the same new prompt. The third resumes a different prompt from an earlier conversation. Times cover the request through first visible text and through completion. Peak bytes are provider counters, excluding separate reservations and other process memory.

| Run | Direct | Probes | Published | Prepared reads | Growth declined | Visible s | Total s | Peak bytes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CLI | 7654 | 83 | 629 | 1173 | 1246 | 31.676 | 44.239 | 3662906240 |
| Portable | 7727 | 84 | 599 | 1130 | 1292 | 30.166 | 40.632 | 3657253760 |
| Restored | 7596 | 76 | 704 | 1132 | 1315 | 44.409 | 52.044 | 3703090048 |

| Run | Provider grant B | Delayed intervals | Repeat probes | Calibration ms | Reader bytes | Products |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CLI | 7699861504 | 807 | 80 | 128.8 | 3575049728 | 14464 |
| Portable | 9895723008 | 807 | 81 | 124.3 | 3575049728 | 14464 |
| Restored | 12414771200 | 1407 | 73 | 169.8 | 3601763858 | 14433 |

Direct executions include the controls for calibration. Prepared reads exclude calibration. The [previous release](https://github.com/afflom/vtensor-harness/blob/decoder-v0.7.33/decoder/prism/linked-text.json) used 14,464 products and 3,575,049,728 checkpoint bytes per fresh trial. Calibration time includes its extra products and comparisons. It overlaps kernel counters and must not be added to elapsed time. Every emitted token, full score digest and successor matched the corresponding reference. These short, single trials cannot establish a sustained latency improvement, long-context capacity or deployed browser behavior.

## Cost of extending the mapping

Optional preparation competes with other uses of the same memory. The [mapping](../src/prism/projection-mapping.mjs) tracks expansion on behalf of a conversion separately once such evidence exists. For expansion the provider checks both predicted savings and the observed margin of prepared views. If *P* views have been published, *R* actual reads have reused those views and *D*, *B*, *C* denote current direct, publication and read costs, the available margin per publication is

    D − B + (R × (D − C) − calibration − earlier expansion) / P

An unused representation gets no reuse credit. Inherited reads under a different executable do not transfer prices to that program. The source stays intact until the complete replacement succeeds. A placement within existing memory can still establish further evidence. The margin is a measured estimate with a counterfactual direct price.

| Run | Earlier total s | Revised total s | Earlier optional growth s | Revised optional growth s | Expansions | Margin refusals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| CLI | 103.855 | 44.239 | 2.264 | 0.000 | 0 | 1 |
| Portable | 94.488 | 40.632 | 0.803 | 0.000 | 0 | 1 |
| Restored | 132.195 | 52.044 | 47.471 | 0.024 | 2 | 92 |

The [earlier development run](growth-control.json) used pooled expansion prices and forecast demand. The [revised run](linked-text.json) used the same prompts, checkpoint and numerical references. The host experienced substantial memory pressure, including swapping, and available grants varied. These sequential observations show which costs occurred on each run. They cannot establish a causal speedup. Optional growth is timed inside the request. No part of that interval should be added to request time.

## Reproduction

From the assembled decoder with the Qwen checkpoint available, use the pinned vTensor revision and a dedicated working directory. The layer measurement requires the Qwen fixture from the native layer comparison. Timings and placement decisions depend on the host.

```sh
set -eu
work=$(mktemp -d)
VTENSOR_SRC=/path/to/vTensor bash tools/build-encoded-graph.sh "$work" ranked
cmp dist/ranked-graph.wasm "$work/ranked-graph.wasm"
VTENSOR_SRC=/path/to/vTensor bash tools/build-encoded-graph.sh "$work/peer" ranked-grouped
cmp dist/ranked-grouped-graph.wasm "$work/peer/ranked-grouped-graph.wasm"
node tools/verify-ranked.mjs >"$work/coverage.json"
cmp prism/rank-coverage.json "$work/coverage.json"
node tools/measure-ranked.mjs "$layers/qwen" >"$work/timing.json"
node test/rank-projection.test.mjs
node test/raw.test.mjs
```
