# Does moving the permutation before decoding help the browser?

**Keep the deployed browser worker.** The packed decoder computed the same answers, yet took longer on both fresh prompt comparisons. The [decision](decision.json) and [Console verification](equivalence.json) preserve the two launch orders. The [protocol](protocol.json) was sealed before timing the workers.

| Inference seconds | Control first pair | Packed first pair | Control reversed | Packed reversed | Control mean | Packed mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 48 positions through one output | 22.35 | 25.34 | 21.65 | 28.37 | 22.00 | 26.85 |
| Stream to first visible content | 29.79 | 24.52 | 31.50 | 37.38 | 30.65 | 30.95 |
| 75 positions through 13 outputs | 47.97 | 38.38 | 54.54 | 57.60 | 51.26 | 47.99 |

Each comparison used an independent Chromium launch, the same worker and local checkpoint image, and zero cached prompt positions. The candidate ran first in the first pair and last in the second. The inference clocks exclude startup and teardown. Across these pairs the complete launch clock averaged 36.80 versus 42.91 seconds for the prompt and 66.07 versus 63.44 seconds for the stream. The streaming order reversal precludes a consistent speed claim.

The 48-position demand held at 4,743,311,484 checkpoint-reader bytes and 47,135,588,352 routed multiply-accumulates. The 75-position stream performed 85,714,796,544 routed multiply-accumulates, with reader demand ranging from 7.72 to 7.94 GB. The largest accounted runtime peak was 2,921,974,824 bytes. The separate transport peak was 3,604,480 bytes. Their lifetimes may overlap. Each run reconciled ownership, proof transfers, pins, drains and capacity. The [continuation](check-candidate-lifecycle.json), [missing input](check-candidate-gap.json) and [damaged input](check-candidate-damage.json) checks also passed.

## What actually executed

A second, untimed [observer](../../tools/packed-order/observe.mjs) extracts each closed visitor from the corresponding authenticated WASM. It uses that module's initialized tables, derives scratch from the compiled frame, traps on a panic call and checks stack restoration. The [meter](../../tools/packed-order/meter.mjs) charges executed loads and stores by operand width. It accounts for fills as writes and copies as both reads and writes at the runtime length. Counted accesses belong to WASM linear memory. Disk, cache-line and physical DRAM traffic require other observations.

The [counter replay](meter.json) matched the first-row digest at every tested width for both modules. Across these 442 visits the [verified accounting](accounting.json) shows why permutation count alone cannot select an execution plan.

| Executed demand | Control | Packed | Change |
| --- | ---: | ---: | ---: |
| Linear memory bytes read and written | 28,593,339 | 22,138,401 | −22.57% |
| Scalar load and store instructions | 544,218 | 668,495 | +22.84% |
| Vector load and store instructions | 1,487,628 | 1,405,422 | −5.53% |
| SIMD shuffles | 429,408 | 379,116 | −11.71% |
| Signed SIMD dot products | 695,232 | 695,232 | 0% |

Single-column visits moved 54.90% fewer bytes but executed 67.97% more scalar accesses. Shared-column visits moved 21.82% fewer bytes and executed 21.98% more scalar accesses. The replay weights all tested shapes and widths once. It measures the mechanism in isolation. The paired timing includes competing work, different operand lifetimes and actual routing. It cannot attribute the complete elapsed difference to any one instruction class.

## What can be shared

The [Console proposal](proposal.json) binds the lane relation to the admitted browser, coefficient decoder, scale support, column domain and numerical reference. [Admission](admission.json) and [dependency verification](permission.json) authorize a comparison. The arithmetical expression and the value obtained by evaluating it carry different identities. This follows the Term and Datum distinction in *Arithmetic Interfaces* v1.0.0 (`uor://afflom/prisms/arithmetic-interfaces`).

For output lane `i`, let `p(i)` denote the required input lane. For each packed field, let `a(i)` denote the byte read by its decoder. A packed permutation `q` must satisfy

```text
q(a(i)) = a(p(i))
```

The [compiler](../obligations/packed-order.mjs) groups every occurrence by source byte. All occurrences must agree on the value of the right side. Each factor, nibble and bit selection must also remain unchanged. Each field must decompose into complete SIMD words with the verified order. Disagreement rules out the transformation. The Console guest checks support and the host checks ordered equality separately.

The [browser binding](../../tools/packed-order/lower.mjs) uses the existing scale, minimum, code, multiplication and reduction expressions. It emits a safe Rust array permutation for each packed plane. The decoded coefficient slot belongs to the visit and serves every compatible column in that strip. Each column has its own activation, accumulator and ordered fold. The transformation needs no second weight image or persistent packing cache.

| Codec | Expanded 16-bit vector permutations per block | Packed low byte vectors | Packed high byte vectors |
| --- | ---: | ---: | ---: |
| Q4_K | 32 | 8 | 0 |
| Q5_K | 32 | 8 | 2 |
| Q6_K | 32 | 8 | 4 |

These are analytical counts from the [coordinate maps](program.json). Compilers can split, combine or scalarize them.

## Qualification

The [first link](outlined.json) moved preparation outside the checked visitor. Its row digests matched, but the call violated the closed-body requirement. The final link specializes preparation inside the caller. The [linked inspection](linked.json) found no remaining bulk copies or unexpected calls. The control has four bulk copy sites across the three visitors.

The [standalone sweep](oracle.json) compared 66,048 activation cases and 327,680 scale cases, including malformed inputs and slot reuse. The [checkpoint comparison](rows.json) covers 13 distinct matrix shapes, 294,929 single-column outputs and 1,976 shared-column outputs. It checks all widths through the first strip boundary plus one on the first row of each shape. The control is a byte-identical rebuild of the deployed numerical module.

## Reproduction

With the repository's prepared Wllama tree, browser toolchain and verified private image, use an empty scratch directory. Run the counter replay after qualification to keep instrumentation off the timed path.

```sh
bash tools/packed-order/qualify.sh "$WLLAMA_ROOT" "$work" "$model"
node tools/packed-order/check.mjs
node --experimental-wasm-jspi --js-float16array tools/packed-order/observe.mjs "$work" "$model" >"$work/results/meter.json"
cp prism/packed-order/permission.json "$work/results/"
node tools/packed-order/account.mjs "$work/results" issue
```

Use `node tools/packed-order/review.mjs` to replay the published evidence without a local checkpoint.
