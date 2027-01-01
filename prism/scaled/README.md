# Sharing the exact integer scale in the browser

The browser already decodes a compact IQ3 block once for all activation columns in a visit. Its group multiplier still participates in the dot product on every column. The [binding](../../tools/scaled/lower.mjs) asks the shared [finite compiler](../obligations/finite.mjs) for a cut across those columns. In the resulting product, the coefficient and odd group factor depend only on the group and lane. Only the signed activation byte crosses the cut. The coefficient of that byte can therefore be prepared once per block. No table of activation values is necessary.

The largest magnitude in the admitted grids is 62. The largest odd multiplier is 31. A signed 16-bit lane can represent their product. The exact integer accumulator has absolute bound 62 × 31 × 128 × 256 = 62,980,096, including every prefix and SIMD partial. This permits reassociation inside the integer sum. The two floating-point scales, conversion, ordered block additions and codec normalization keep their original order. The block goes out of scope before the next block. No activation data travels across requests.

## Qualification

The [differential test](../../tools/scaled/check.rs) exercises both layouts with extreme values, rejected encodings, incomplete tails and one active coordinate at a time. The [linked test](../../tools/scaled/rows.mjs) resolves function table entries by their linked names and calls the actual browser modules in Node V8. It uses the first authenticated expert leaf in each distinct IQ3 matrix geometry and deterministic Q8 inputs. For each column count in one complete SIMD strip, every output bit must match the unmodified direct contraction. The recorded times include decoding and the row call. They exclude checkpoint reads, execution scheduling and result checks. Static instruction counts include the compiler's unrolling. Rust type sizes are distinct from actual physical spills.

Chromium trials use the same worker and local checkpoint shards with a fresh provider per request. Each run checks the ordered operand digest, usage, token IDs, returned top log probabilities, join accounting and placement. Prefill evaluates 48 uncached positions and produces one token. Generation starts with one position and produces eight tokens. The wall clock includes launch, readiness and delivery. The inference clock includes any runtime selection and first-use calibration. The probes exercise the browser worker API. They do not exercise website downloads or rendered chat.

## Result

The [decision](selection.json) retains the deployed browser. The [Console receipt](equivalence.json) binds this comparison to its compiler, numerical evidence and preceding browser release. Console checks graph consistency. Numerical agreement and elapsed times come from the local tests.

| Workload and clock | Deployed | Scaled |
| --- | ---: | ---: |
| [Prompt](prefill.json) inference | 40.55 s | 40.59 s |
| Prompt launch to delivery | 52.34 s | 53.45 s |
| [Eight-token](generation.json) inference | 13.68 s | 21.28 s |
| Eight-token launch to delivery | 23.44 s | 33.05 s |

Each mean uses two observations in opposite orders on a shared host. The prompt difference changed sign between pairs. Both generation pairs favored the incumbent. Neither workload justifies replacing the currently deployed image. The program the runtime chose after pricing each tile was unobserved, so the generation difference cannot be attributed solely to the modified arithmetic.

The [linked rows](rows.json) agreed with the direct program on all 417,792 outputs. The scaled variant had lower mean row time in 35 of 48 shape and width comparisons. At 16 columns the indexed 2,048-wide and explicit 512-wide samples improved while the explicit 2,048-wide sample regressed. The [temporary type](image.json) grew from 400 to 528 bytes. All prompt runs still reported 4,743,311,484 reader bytes, 47,135,588,352 logical MACs and 3,604,480 peak transport bytes. None of these counters measures time lost to host contention.

A subsequent experiment should record the actual implementation and the elapsed cost of acquiring each numerical price. The current worker evaluates a new shape eight times during calibration, including signed representation publication and borrowing. Its observations are local to the worker. The independent comparison here supplies no transfer rule for using one worker's prices on another.

## Reproduce

Use the release dependencies, local model shards, prepared browser build, Emscripten environment, wasm-tools and Rust wasm32 target from the [interleave build](../interleave). The script uses an empty scratch directory and submits only operation identifiers, dependencies and content digests to Prism Console.

```sh
node --test test/browser-scaled.test.mjs
bash tools/scaled/qualify.sh "$WLLAMA_ROOT" "$(mktemp -d)"
node tools/scaled/verify.mjs prism/scaled
```
