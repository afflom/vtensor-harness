# Browser row admission across workers

The [release decision](selection.json) retains the deployed [joined operand runtime](../joins/). The candidate reduces duplicated admission work. Its end-to-end generation clock did not improve across the measured pairs.

## What can be shared

The [compiler](../../tools/prices/demand.mjs) reconstructs the release row program and asks the operand compiler to identify identical pure observations of one pinned tile and its private activation columns. Six ordinary evaluations have three distinct numerical witnesses. Rank construction and the subsequent borrow remain ordered effects. Each worker keeps its own inputs, outputs and sustained timing history.

The [binding](binding.json) identifies the admitted geometry and program. One worker compares every witness bitwise against its direct result, then publishes the initial prices with release ordering. While verification is outstanding, peers can compute their own results with the already admitted direct program. After acquisition each worker times the eligible programs on real work and updates the selected program's mean. Timings across workers can differ. The finite basis, SIMD128 row comparison and full request traces are independent checks. A single matching tile would be insufficient to establish numerical equivalence for arbitrary new kernels.

## Fresh workers

Each workload uses candidate, deployed, deployed, candidate in that order, with the same JavaScript worker and local checkpoint. Each mean represents two observations. Wall time includes the browser probe, startup, inference and teardown. Samples are too few to establish a stable speedup.

| Workload | Clock | Deployed seconds | Candidate seconds |
| --- | --- | ---: | ---: |
| 48 new positions, 1 generated | Inference | 25.545 | 24.332 |
| Same | Wall | 33.909 | 33.245 |
| 1 new position, 8 generated | Inference | 11.760 | 11.561 |
| Same | Wall | 19.656 | 19.701 |

The [generation](generation.json) and [prompt](prefill.json) trials alone determine promotion under the existing [rule](../../tools/joins/promote.mjs). The separate exploratory runs included a dormant worker exit probe. Their mean inference times were 15.621 to 12.343 seconds for generation and 22.223 to 22.309 seconds for the prompt. They remain separate from acceptance.

All prompt trials requested 4,743,311,484 checkpoint bytes, including 4,702,642,176 first reads and 40,669,308 index proof bytes. Repeated payload reads within and across evaluations were zero. The routed work was 47,135,588,352 logical multiply-accumulates. Peak runtime occupancy rose from 2,921,600,344 to 2,921,644,872 bytes. Peak transport was 3,604,480 bytes. Reader volume, physical disk traffic, logical work and peak occupancy describe different quantities.

## Causal evidence

The separate [instrumented lifecycle](diagnostic.json) observed 960 worker bindings and 112 publications across 1,215,336 useful tiles. The 448 additional tile evaluations compare with a derived 6,720 under the previous rule applied to those same bindings. This comparison counts evaluations of variable size. The measured 657,800 microseconds of aggregate owner time can overlap other workers. Exact replay advanced none of these counters.

See the independent [unmodified lifecycle](lifecycle.json), [withdrawal](withdraw.json), [stream](stream.json) and [finite-domain checks](basis.json). The [receipt](equivalence.json) binds the evidence graph. The compiler, numerical tests and browser comparisons establish separate obligations.

## Reproduce

Run from the repository root with the prepared release Wllama build, its Emscripten environment, local authenticated checkpoint and Chromium available.

```sh
node --test test/browser-prices*.test.mjs
node tools/prices/verify.mjs prism/prices
bash tools/prices/qualify.sh "$WLLAMA_ROOT" "$(mktemp -d)"
```

The last command builds into a fresh scratch directory, measures both images and requests a Console receipt only if the selected image matches the current site. A changed decision requires qualifying the new site before issuing its receipt. No checkpoint or scratch image is committed.

## Next decision

The fresh prompt has no duplicate payload reads left in this trace. Across 1,323 preparation intervals per run, 4,295,270,400 bytes joined a read issued ahead of use. The candidate recorded 4.12 and 4.41 seconds summed from the start of each gather to the last returned payload. That interval can include placement of earlier payloads and verification completed during transport. The separate storage wait counter was 2.33 and 2.67 seconds, while aggregate hash time was 6.32 and 6.63 seconds. These clocks overlap. Neither wait counter establishes how much time an alternative plan would save. Trace each first-use deadline from dependency disclosure through placement, proof and first consumption. Price moving independent work earlier against the measured wait it removes, the additional live byte-time and any delay to competing consumers. Reducing unique reader volume would require an independently justified change of representation.

The single local stream returned the expected Python lambda after 33.60 seconds to first text and 50.54 seconds to completion. This check exercises delivery and correctness. It has no paired latency control.
