# Prism RC 11 on Linux and the browser

[Linux binary and checksum](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.11) · [Pages application](https://afflom.github.io/vtensor-harness/) · [Paired measurements](comparison.json) · [Prism receipt](equivalence.json)

## Reusing a row check

[RC 10](../stream/README.md) combined state updates and exact integer accumulation. That saved row traversals but increased projected-row time in the isolated tests. The [compiler pass](../../native/lanes/pass.rs) now takes the total finite-value check from replay and applies it while producing each row. The check visits every lane even after an invalid result. Only the immediate consumer of that verified row can use the extracted factor decomposition. Standalone reductions and unverified inputs keep the checked entry point.

This separates the vectorizable update from the scalar bin updates. Projected execution reads each updated row again from its existing storage. No temporary row is allocated. The number of finiteness predicates stays the same. The same reduction body supplies all exact products, carry operations and final rounding. The correction still depends on completion of the first reduction. A late failure cannot publish the start of the next row.

The [admission check](../../native/lanes/lower.mjs) authenticates the complete host input against the previous evidence and recomputes the ordered update laws. Changing either producer or reducer requires new evidence. The arithmetic is generated from the existing definitions. Compiler infrastructure, tests and release drivers remain maintained source.

## What Neon challenged

The [peer review skill](../../.agents/skills/prism-host-performance/SKILL.md) supplied public release measurements and the Prism Console model to Neon High. The review raised the risk of duplicating a reducer or dropping a guard while changing the schedule. The compiler parameterizes one reducer. The [boundary tests](../../tools/lanes/boundaries.rs) exercise empty and mismatched inputs, overflow at each stage, separate multiply and add rounding, and a non-finite operand beyond the primitive's own carry span. [Native](../../tools/lanes/rejection.rs) and [WASM](../../tools/lanes/rejection.mjs) checks additionally verify state and output after early and late failure.

The follow-up proposed vectorizing integer dots. The existing [row implementation](../products/rows.rs) already proves its signed accumulator bound for the admitted block geometry. Inspection of the release artifacts found packed multiply-adds in Linux row products and SIMD dot instructions in the WASM expert operations. Widening every accumulator would require separate evidence of benefit.

## Qualification records

| Measurement | RC 10 | RC 11 |
| --- | ---: | ---: |
| Chromium, first single position | 9.18 s | 5.86 s |
| Chromium, one input and eight generated tokens | 35.31 s | 25.78 s |
| Chromium, 48 uncached positions and one generated token | 41.65 s | 36.06 s |
| Linux, constrained 49-position structured request | 43.80 s | 42.37 s |
| Linux, isolated 48-position request | 19.81 s | 13.47 s |
| Linux, concurrent 48-position request | 27.08 s | 22.78 s |
| Linux, isolated one-position request | 2.03 s | 2.13 s |
| Linux, concurrent one-position request | 6.36 s | 7.47 s |

Individual [Linux](result.json) and [Chromium](browser.json) runs had different background load and cache state. In the isolated 48-position Linux case, physical read counters fell from 2,534,264,832 to 180,224 bytes. This prevents attributing the elapsed difference to arithmetic alone. The [continuation test](probe.json) restored nine positions, evaluated one and matched the cold answer.

For RC 11 the concurrent run of the same 48-position task recorded 4,156,461,056 read bytes and 699,724 major faults. Comparing identical inputs and outputs distinguishes this change in physical activity from a changed task. Identifying repeated weight reads requires evidence for the individual extents. Wait intervals nest inside operator time and cannot be added to it.

## Paired results

The isolated row tests total the time for equal work in both execution orders, across the checkpoint width, adjacent widths and both decay layouts. These are kernel timings.

| Operation | RC 10 | RC 11 | Time saved |
| --- | ---: | ---: | ---: |
| Linux projection | 780.23 ms | 562.12 ms | 28.0% |
| Linux replay | 370.03 ms | 326.98 ms | 11.6% |
| WASM projection | 1499.68 ms | 1311.35 ms | 12.6% |
| WASM replay | 773.03 ms | 694.66 ms | 10.1% |

For the full 48-position Chromium request with one generated token, RC 10 averaged **65.94 s** and RC 11 averaged **70.98 s**. The four runs in execution order took RC 10 54.02 s, RC 11 60.08 s, RC 11 81.88 s, RC 10 77.85 s. Each used 12 workers, read 4,702,654,128 source bytes and matched the reference token and reported scores. Two observations per build with this spread cannot establish a general change in browser latency.

## Reproduce

Start with the [prepared build inputs](../stream/README.md) and the RC 10 Linux executable. Use a disposable build tree and a clean checkout for Pages staging. The browser build verifies its control against every preceding digest. Qualification derives the benchmark widths from the checkpoint state dimension and adjacent cases.

```sh
bash tools/lanes/build.sh "$native" "$rc10"
bash tools/lanes/browser.sh "$web"
bash tools/equations/site.sh "$web"
bash pages/stage.sh "$web"
bash tools/lanes/qualify.sh "$native" "$web" "$evidence"
```

Replay published evidence and reconstruct the service source independently.

```sh
node tools/lanes/verify.mjs prism/lanes
node tools/lanes/materialize.mjs "$new_directory"
node .agents/skills/prism-host-performance/scripts/observations.mjs prism/stream prism/lanes
```

The receipt joins the authenticated schedule, negative tests, numeric comparisons, paired execution, continuation and deployed WASM identity. Reissuing a release also requires the production and decoder checks in `node tools/qualify-release.mjs seal`. The browser inference tests use a local checkpoint. Site asset checks cover deployment separately.
