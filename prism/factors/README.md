# Shared attention index inputs

Prism derives the scope of each exact factor view from the coordinates of its input. A query bank belongs to one stream and token in an execution fragment. Every visible key in that fragment reads the same bank. A key view survives across heads until the key changes. Independent tokens, workers and streams retain separate outputs and scratch. No input is guessed during startup.

The [lowering](../../native/factors/lower.mjs) lifts the checked producer out of the admitted operation and specializes the same ordered reduction for two prepared operands. It checks the prior source, numerical domain and reducer digest. The [bindings](../../native/factors/bind.mjs) preserve each host's argument order, mask and score reduction. The browser plans scratch from the actual factor size, embedding width, head count, key conversion and active tasks. It no longer allocates a score vector inside the worker. Both hosts skip excluded keys. A fully excluded fragment avoids query conversion.

For a fragment with width *d*, *h* heads and *n* visible keys, both hosts now prepare *d(h+n)* scalar factors when *n* is positive. The previous Linux count was *dh(1+n)* and the browser count was *2dhn*. The dot products and their accumulation order remain unchanged. This sharing is local to an index fragment. It does not merge conversations or remove checkpoint I/O.

## Measured Linux provider

[All score bytes](index.json) matched the backend extracted from the authenticated RC 20 executable, including with one candidate worker. Each time below averages two 12-worker runs of ten calls using the [existing vTensor graph fixture](../../tools/resolution/check.cpp). Inputs are deterministic. A complete Linux chat and a service update require separate package and continuation qualification.

| Keys | Tokens × streams | RC 20 | Candidate |
| ---: | ---: | ---: | ---: |
| 11,880 | 1 × 1 | 49.59 ms | 36.51 ms |
| 2,049 | 5 × 1 | 31.29 ms | 26.54 ms |
| 13 | 3 × 2 | 2.38 ms | 1.59 ms |
| 1 | 1 × 1 | 0.96 ms | 1.05 ms |

## Measured browser

The [single-fragment checks](contractions.json) run optimized Rust on Linux and SIMD128 in Node. They include failure and visibility cases. The 11,880-key WASM fixture took 21.1% less time in aggregate. One key took 21.9% more. These comparisons include scratch allocation and do not measure Chromium inference.

The [Chromium suite](lifecycle.json) matched all nine reference outcomes. [Four fresh sessions](paired.json) used both module orders with the same worker and local checkpoint. Each evaluated 48 uncached positions, generated one token and read 4,702,654,128 bytes. Mean inference took 36.32 s before and 36.54 s after. Session wall time averaged 51.85 s before and 52.88 s after. Neither module won both orders. No end-to-end speedup is established. This suite does not exercise online model discovery or an OpenCode session.

## Reproduction

Use a full Git checkout containing the [previous browser blob](lineage.json), the pinned Emscripten and Rust toolchains, a prepared Wllama tree, local model checkpoint, GGML build, RC 20 executable and the vTensor checkout selected by `VTENSOR_SRC`. The browser control must relink byte for byte before the new module can be built. Run the rebuilding commands from a disposable worktree. They stage the Pages application and submit the new verification graph to Prism Console.

```sh
bash tools/factors/reproduce.sh "$WLLAMA" "$NEW_DIRECTORY" "$GGML_BUILD" "$RC20"
```

The committed [Console receipt](equivalence.json) binds the measured inputs and results. Verify it locally with `node tools/factors/verify.mjs prism/factors`. The verifier checks both images and the published asset set. Rebuilding historical evidence requires the previous Git blob. An unrecorded image transition is rejected. When the browser acceptance witness changes, `node tools/factors/seal.mjs` reissues the production and decoder graphs and verifies the assembled package.
