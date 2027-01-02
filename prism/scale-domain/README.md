# Exact integer scale domains in the browser

**Keep the existing browser image.** The [worker decision](decision.json) names the selected module. The [Console receipt](equivalence.json) binds the numerical comparison and its unfavorable timing evidence. Factoring the integer scales preserved the scores and reduced the traffic inside the measured visitor. The streamed request regressed in one order and on average.

## Complete browser requests

Each workload ran in fresh local Chromium sessions against the verified local checkpoint with the same worker. Each image ran once before and once after its peer. The table reports means of those two observations per image. Times exclude session startup except for the wall clock. This experiment measures local browser inference. It leaves remote model discovery and download outside the comparison.

| Uncached workload and clock | Current s | Factored s |
| --- | ---: | ---: |
| 48 input positions, one generated, elapsed | 23.21 | 22.00 |
| Same request, wall | 38.87 | 37.71 |
| 75 input positions, 13 generated, first text | 34.43 | 34.59 |
| Same stream, after first text | 18.24 | 18.81 |
| Same stream, complete | 52.66 | 53.40 |
| Same stream, wall | 68.77 | 68.86 |

Stream completion went from 53.43 to 60.69 seconds in the forward order and from 51.89 to 46.11 seconds in reverse. A single order would have obscured this reversal. These observations establish no general speedup.

The shorter workload still read 4,743,311,484 source bytes and required 47,135,588,352 routed multiply-accumulates in each run. The reported runtime peak ranged from 2,921,844,704 to 2,921,845,128 bytes, with a separate transport peak of 3,604,480 bytes. Peaks can overlap. Each streamed execution required 85,714,796,544 routed multiply-accumulates. See the [continuation](check-candidate-lifecycle.json), [extent mismatch](check-candidate-gap.json) and [damage](check-candidate-damage.json) checks for independent state and integrity evidence.

## Does a wider activation change the choice?

The [width plan](width-plan.json) binds the same linked WASM modules and the 13 checkpoint matrices. The [isolated measurements](widths.json) use deterministic activations in Node and cover one through 17 columns, including the first column beyond a SIMD strip. Timing includes the row calls with resident inputs. Allocation, initial copying and result hashing are outside that interval. For each point the order was current, factored, factored, current. All four output digests agreed across 45,122,148 result coordinates per pass. The [selection receipt](width-evidence.json) requires no regression in either order and a strict improvement in at least one. Each comparison is scoped to the exact operand, encoding, shape and active column count.

| Encoding | Current wins | Factored wins | Unresolved |
| --- | ---: | ---: | ---: |
| Q4_K | 110 | 2 | 24 |
| Q5_K | 14 | 24 | 13 |
| Q6_K | 13 | 12 | 9 |

On the same 248,320-row readout, one column favored the factored form in both orders (744.48 → 471.13 ms and 497.25 → 327.03 ms). Two columns favored the existing form (565.23 → 603.29 ms and 608.23 → 616.60 ms). The isolated comparisons cannot justify dispatch by codec alone. A combined realization would need evidence for the cost of selection, preparation, placement, displacement and complete delivery in its own linked worker. No timing table is embedded in the application.

## How much elapsed time can this transformation address?

The [independent graph measurement](../graph-cost/README.md) separates dense dispatch, routed work, acquisition and joins. Summing only the exclusive dispatch intervals for the three affected formats gives this scope on that earlier worker trace.

| Historical interval | Q4_K s | Q5_K s | Q6_K s | Entire graph s |
| --- | ---: | ---: | ---: | ---: |
| [48 positions](../graph-cost/prefill.json) | 1.557 | 0.414 | 0.807 | 23.321 |
| [Stream to first content](../graph-cost/stream.json) | 2.825 | 0.780 | 1.472 | 34.517 |
| Stream after first content | 1.254 | 1.621 | 0.783 | 17.036 |

The [review](../../tools/scale-domain/review.mjs) intersects both single-column sweeps in both orders for every sampled matrix. It uses the [observed content boundary](../../tools/graph-cost/account.mjs), which includes two graphs before visible output in this trace. The two formats with consistent isolated single-column gains, Q5_K and Q6_K, occupied 2.252 seconds of the 34.517 seconds before first content. Even removing their entire dispatch across **all** widths would leave 32.265 seconds if other costs held fixed. These historical intervals give the scope of a proposal. They cannot predict the speed of a different worker or grant credit against an unrelated gather or join.

## When can an integer factor move?

For the grouped row formats, coefficient `w[i]` and activation `x[i]` enter accumulator `i mod 8`. A 32-code group consists of two 16-code halves. Each half has an integer factor. A Q4_K or Q5_K group uses the same factor twice. Q6_K can use two different signed factors.

Following the Term and Datum distinction in *Arithmetic Interfaces* v1.0.0 (`uor://afflom/prisms/arithmetic-interfaces`), the [compiler](../obligations/scale-domain.mjs) derives one relation for all groups before any weight or activation exists. Each term carries its **coefficient index, activation index, factor index and destination lane** together. The [browser binding](../../tools/scale-domain/lower.mjs) checks the codec and reduction domain, then lowers the typed relation to WASM SIMD128. For a group with half factors `s` and `t` and lane `j`, the partial sum is

```text
s * (w[j]    * x[j]    + w[j+8]  * x[j+8])
+
t * (w[j+16] * x[j+16] + w[j+24] * x[j+24])
```

The compiler evaluates the relation symbolically, uses the Console guest for coverage and compares the ordered tuples with the original index domain. Exchanging two equal-sized halves preserves marginal coverage but fails this check. Source indices retain their original physical order. Only the integer pair sums are interleaved for the scaled dot.

The admitted codes have magnitude at most 32. The maximum absolute pair sum is 8,192, within signed 16 bits. The scaled group bound is 2,097,152 and the full lane bound is 16,777,216, both within signed 32 bits. The compiler rejects the corresponding reduction on an unrestricted signed byte pair, which could produce 32,768. Q6_K centering happens before multiplying. The binary floating scale, minimum correction, per-block accumulation and final ordered fold still use the reference expressions.

## Physical scope and verification

The [proposal](proposal.json), [guest](admission.json) and [dependency receipt](permission.json) authorize a comparison on the browser target. A block's coefficient fields occupy 256 code bytes and 32 factor bytes instead of 512 scaled coefficient bytes. This comparison excludes the unchanged fields and compiler scratch. One exclusive preparation lends the validated result to each column in the strip. Each column has its own activation, sums and output. The transformation requires no persistent packed cache.

The [first link](outlined.json) outlined the consumer. Its visitor had zero visible dot instructions. The verifier refused the incomplete accounting boundary. The [second link](linked.json) keeps the numerical body in the visitor. The [standalone checks](oracle.json) compare reconstructed coefficients and all ordered outputs across 66,048 activation cases and 327,680 scale cases. Both [linked modules](rows.json) agreed bit for bit across 294,929 single-column and 1,976 shared-column results on 13 matrix shapes.

The [adversarial inputs](../../tools/scale-domain/challenge.mjs) isolate four cases raised during peer review. The [results](challenge.json) are exact on both executable images.

| Case | Expected and observed | Error exposed |
| --- | ---: | --- |
| Distinct signed half scales | 1 | A scale exchange gives 2 |
| One paired position | 1 | Mismatched activation gives 0 |
| Large subtotal with a unit remainder | 15,237,121 | Late floating correction gives 15,237,120 |
| Signed extrema | −16,777,216 | Insufficient reduction width |

## Dynamic arithmetic and traffic

The separate [meter](meter.json) repeats the first row of every shape at each checked column width with original initialized tables. It verifies every digest before reporting. The linked module uses signed extending loads and 16-bit vector multiplies. Counting only explicit extending multiply opcodes would miss this work.

| Across 442 visitor calls, split equally between images | Control | Candidate |
| --- | ---: | ---: |
| Logical coefficient × activation products | 5,561,856 | 5,561,856 |
| SIMD dot instructions | 695,232 | 347,616 |
| SIMD 16-bit multiply instructions | 81,792 | 695,232 |
| SIMD shuffle instructions | 429,408 | 347,616 |
| Scalar loads and stores | 544,218 | 1,005,309 |
| Linear memory bytes read and written | 28,593,339 | 16,072,029 |

The control dots consume signed coefficients and activations. The candidate dots consume partial products and factors. Identical source work can therefore give very different dot counts. Linear memory bytes include both sides of copies and all fills. They do not measure checkpoint traffic, physical DRAM traffic or storage occupancy.

| Sum of mean single-column traversal times by codec | Control ms | Candidate ms |
| --- | ---: | ---: |
| Q4_K | 35.28 | 44.29 |
| Q5_K | 429.94 | 230.66 |
| Q6_K | 6.88 | 3.72 |

These isolated observations weight each shape once. Only paired cold requests price the complete worker. The [protocol](protocol.json) binds the worker, image grant, numerical witnesses, observation code and both modules before timing.

## Replay

Run `node tools/scale-domain/review.mjs` to replay the published evidence. To reproduce the measurement with the browser toolchain, the prepared Wllama tree and the verified local image, use an empty scratch directory.

```sh
bash tools/scale-domain/qualify.sh "$WLLAMA_ROOT" "$work" "$model"
node tools/scale-domain/selection.mjs "$work/results" commit
node --experimental-wasm-jspi --js-float16array tools/scale-domain/widths.mjs "$work" "$model" >"$work/results/widths.json"
node tools/scale-domain/selection.mjs "$work/results" issue
```
