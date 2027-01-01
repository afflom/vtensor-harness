# Reusing activation sums in browser contractions

The [Prism definition](../obligations/grid-step.mjs) separates the immutable coefficient grid, the activation and the row-specific group factor. The [compiler](../../tools/grid-step/lower.mjs) reads each dictionary and derives the largest common step d from the differences of signed coefficients. For maximum magnitude M, the stored coordinate is q = (w + M) / d.

For each activation x and group multiplier f, the integer block result is

```text
d × Σ_groups f × dot(q, x) − M × Σ_groups f × sum(x)
```

The quantizer already produces the sums. Only the unweighted sums are shared across consuming rows. Each row supplies its own factors and signed coordinates. The reconstruction precedes floating-point scaling and leaves the order of the block fold unchanged. The codebook occupies the same 49,152 bytes. The candidate needs no second codebook or activation allocation.

| Grid | M | d | Maximum unsigned coordinate | Bound for four products |
| --- | ---: | ---: | ---: | ---: |
| IQ3_XXS | 62 | 2 | 62 | 31,744 |
| IQ3_S | 15 | 2 | 15 | 7,680 |

The compiler rejects an unsupported lane bound before emitting the program. The two parts of a group can be added in signed 16-bit lanes. Each sum is widened independently before the row factor is applied. The [linked instruction check](../../tools/grid-step/linked.mjs) visits both single-column and shared-column paths.

## Lifetime of an activation summary

A buffer may contain a valid sum from an earlier activation. The [linked producer probe](producer.json) found that all 16 sums survived a zero-block write unchanged in both modules. The generated consumer checks the scale before forming a reference to the sums. A zero block still passes through weight validation. For externally prequantized input the [admission code](../../tools/grid-step/intake.mjs) checks every group against its current codes before either row loop. Moving a unit between positions within a group preserves the summary. Moving it across groups invalidates that summary even if the overall block sum is unchanged.

The arithmetic probe checked 8,704 cases. The linked quantizer and row comparison checked 4,096 group sums and 1,542 output values per image. The checkpoint comparison covered 231 cases with 9,225,216 output values. The single-column and shared-column checks exercised every finite binary16 weight scale and rejection witnesses for nonfinite scales. These are observations on the tested implementations.

## Reproduction

Run `node --test test/browser-grid-step*.test.mjs` using the project toolchain. Run `node tools/grid-step/verify.mjs prism/grid-step` to replay the public price decision. Full local qualification requires the prepared Wllama source, checkpoint, Chromium, Rust WASM and Console access. Run `bash tools/grid-step/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`.

The [first receipt](protocol.json) commits to the original launches and comparison rule before independent launches in reversed workload order. The [final receipt](equivalence.json) binds the producer and intake records, numerical evidence, [prices](prices.json) and decision. The public data allow replay of the decision. Reproducing the numerical measurements requires the local artifacts.

## Browser release decision

**Keep the released worker.** Isolated checkpoint row calls took 4.43 seconds in aggregate for the released worker and 3.94 seconds for the candidate. The full browser comparisons went the other way. All four prompt pairs favored the released image. The generation results varied between pairs.

| Workload | Released inference | Candidate inference | Released wall | Candidate wall |
| --- | ---: | ---: | ---: | ---: |
| 48 input positions and one output | 30.863 s | 33.604 s | 42.394 s | 45.839 s |
| One input position and eight outputs | 19.229 s | 20.157 s | 31.398 s | 33.712 s |

These are means across 16 fresh Chromium launches on a shared host with the local checkpoint. The clocks exclude initial model download and UI rendering. Host pressure varied during qualification. They establish a release decision for this comparison and cannot isolate the cause of the latency difference.

Each prompt still required 4,743,311,484 reader bytes, including 4,702,642,176 first-encounter operand bytes. No operand bytes were read repeatedly in that workload. Both images shared 104 prepared operands and requested 47,135,588,352 logical multiply-accumulates across 44,952 columns. Peak transport occupancy was 3,604,480 bytes. Runtime occupancy peaked at 2,921,844,832 bytes for the released image and 2,921,845,248 for the candidate. These counters can overlap and exclude browser internals. Reader traffic may hit the operating system cache.
