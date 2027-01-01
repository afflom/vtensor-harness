# Browser SIMD coordinate lowering

The grouped Q4_K, Q5_K and Q6_K programs already pair coefficients separated by the number of independent integer sums. The browser compiler now derives both operand shuffles from that relation. On each complete SIMD block it visits positions s and s + SUMS side by side, so a signed dot lane still contributes to the same ordered sum. Each original position occurs exactly once. Scale decoding, minima corrections, floating-point order, invalid-input handling, checkpoint identity, routing, immutable weight storage and the worker ownership protocol are unchanged.

The [lowering](../../tools/interleave/lower.mjs) checks the input relation and emits constant shuffle masks, with compile-time checks for the reduction domain, full blocks and signed overflow. The [WASM test](../../tools/interleave/check.rs) compares both row programs after each block, including invalid encodings, across 66,048 cases for each of the three formats. The [emitted instruction counts](instructions.json) describe static functions including inlined copies. They do not measure executed work. There were 14 individual byte-lane loads in the original grouped functions and none in the candidate.

## Observations

Each [fresh worker](orders.json) consumed the same ordered operand identities, evaluated 48 uncached positions and produced one token. Each sample includes the same diagnostic collection. Order alternates within adjacent pairs. Host load varied.

| Module | Ready | Inference | Launch through delivery |
|---|---:|---:|---:|
| Generated | 13.75 s | 32.77 s | 47.64 s |
| Original | 13.50 s | 38.23 s | 52.62 s |
| Original | 13.46 s | 34.00 s | 48.22 s |
| Generated | 13.30 s | 33.65 s | 47.83 s |

Mean inference fell from 36.11 s to 33.21 s. Mean launch through delivery fell from 50.42 s to 47.74 s. The smaller inference difference was 0.35 s. These two pairs establish observations on one host, with no guarantee of repeatability across devices. The source reader still reported 4,743,311,484 bytes each time. These are logical reader bytes. The maximum reported transport buffer remained 3,604,480 bytes. Runtime peak increased by 56 bytes by the provider counter, which excludes browser process overhead.

The [control](control.json) and [candidate](lifecycle.json) also cover replay, alternative sampling, continuation, repeat continuation, two-position recomputation, generation and prompt processing. The suite hashes ordered logical keys and strides across acquisition boundaries, and compares usage, token IDs and returned top probabilities. Placement costs can differ. Cross-request, within-request and first-use bytes are tracked separately. The extra source category records reader traffic outside the reported expert and indexed dispatch counters. [Withdrawal](withdraw.json) checks an interrupted active request, queued cancellation and a surviving consumer.

A separate [streaming trial](stream.json) through the Chromium worker processed 75 uncached positions and generated 13 tokens. First content arrived at 64.17 s and completion at 91.51 s, with concurrent build activity. The reader reported 7,744,565,778 bytes. The response contained `lambda x: x * 3` in a Markdown fence. The expression was correct, though the fence violated the request for only the expression. This trial used the browser API and local checkpoint files. It measures neither rendered text latency nor the deployed site's model discovery.

## Reproduction

Run the following in the repository root with the prepared Wllama tree, original CMake objects, Emscripten toolchain, Rust wasm32 target, wasm-tools, dependencies, browser and local model shards used by the browser release.

```sh
node --test test/browser-coordinates.test.mjs test/browser-pins.test.mjs
work=$(mktemp -d)
bash tools/interleave/qualify.sh "$WLLAMA_ROOT" "$work"
node tools/interleave/verify.mjs prism/interleave
```

Qualification uses a disposable tree. The original image is reconstructed from its Git blob and the relinked control must equal it byte for byte. The current tree's verification command checks published evidence. The console receipt establishes dependency closure. Numerical equality and timing come from the executable experiments. These Chromium trials use local files and exclude online model discovery, download and rendering.
