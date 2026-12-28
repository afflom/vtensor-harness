# Signed projections in portable text inference

The [text binding](text-binding.json) admits one [SIMD128 guest](../dist/ranked-graph.wasm) with direct contraction and signed-rank execution. The CLI and portable module both use it. An immutable view encodes coefficients independently of the activation. Each new input still needs quantization, multiplication and ordered reduction. Reading a view never replays an earlier output.

## When to prepare a view

The [provider](../src/prism/rank-provider.mjs) tracks demand by operand and interval. Measurements are local to the guest, numerical basis, interval length and output batch geometry. The direct execution establishes its own cost. Once repeated demand is indicated, calibration compares publication and subsequent consumption against the direct result. Both source and view must fit the grant. Calibration cannot evict existing representations or pay for memory growth.

For a forecast of *v* additional uses, the projected saving in microseconds is

    (1 + v) × direct − (publish + v × read)

Publication includes the first product and placement. The provider also charges for displacement, restoration pressure and observed memory expansion. Unpriced expansion cannot be admitted. A profitable publication replaces the encoded source only after completion. The resident interval retains its logical coverage and charges its actual physical bytes until retirement. The decision is local to each request for an interval. It gives no guarantee of global optimality with unknown future routing. Prepared views remain local to this execution instance. The [program replacement tests](operand-handoff.md) exercise the earlier shared encoded format separately.

## Numerical evidence

The [checkpoint sweep](rank-coverage.json) read 13,035,896,832 bytes of IQ3_S and IQ3_XXS operands after opening the checkpoint. It verified 30,720 expert matrices across 120 tensors. For each matrix the driver compared the publication output against the previous compiled guest, cleared the candidate's source, changed the activation and compared the prepared read against a fresh direct evaluation. All 62,914,560 float32 outputs matched bit for bit. The two deterministic inputs per matrix test these checkpoint rows and activation fixtures. They do not prove equality on all inputs.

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
| CLI | 9078 | 3 | 119 | 259 | 297 | 23.069 | 33.651 | 3584361344 |
| Portable | 9456 | 3 | 0 | 0 | 0 | 19.752 | 27.313 | 3569738624 |
| Restored | 8221 | 3 | 435 | 776 | 824 | 30.244 | 35.854 | 3668315008 |

Direct executions include the controls for calibration. Prepared reads exclude calibration. Both fresh runs read 3,575,049,728 checkpoint bytes and executed 14,464 products. The [prior measurements](https://github.com/afflom/vtensor-harness/blob/decoder-v0.7.32/decoder/prism/linked-text.json) used the same checkpoint traffic and product count. Every emitted token, full score digest and successor matched the corresponding reference. These short, single trials cannot establish a sustained latency improvement, long-context capacity or deployed browser behavior.

## Reproduction

From the assembled decoder with the Qwen checkpoint available, use the pinned vTensor revision and a dedicated working directory. The layer measurement requires the Qwen fixture from the native layer comparison. Timings and placement decisions depend on the host.

```sh
set -eu
work=$(mktemp -d)
VTENSOR_SRC=/path/to/vTensor bash tools/build-encoded-graph.sh "$work" ranked
cmp dist/ranked-graph.wasm "$work/ranked-graph.wasm"
node tools/verify-ranked.mjs >"$work/coverage.json"
cmp prism/rank-coverage.json "$work/coverage.json"
node tools/measure-ranked.mjs "$layers/qwen" >"$work/timing.json"
node test/rank-projection.test.mjs
node test/raw.test.mjs
```
