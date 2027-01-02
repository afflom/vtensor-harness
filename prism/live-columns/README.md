# What remains after shipping the model

The [offline bundle](../offline/README.md) is sufficient to reconstruct both pinned checkpoint shards. The model travels as an operand image, its address directory and its headers. The [verified delivery](verified.json) covers 18,543,226,176 original bytes represented by files totaling 18,563,419,482 bytes. File lengths include regions outside the browser operand domain. They do not describe allocated disk blocks or RAM residency.

The streaming encoder reads the third-party sources once during packaging and never writes an intermediate GGUF file. Keep the verified model folder and an independent recovery copy. Removing a separate source copy cannot remove the information that the decoder still consumes. The Pages site can open the same folder. Only the application ships through Pages.

## Independent observations

In a [fresh Chromium chat](offline.json) the launcher served the application on loopback. The test disabled the browser network before choosing the model folder. Activation took 11.35 seconds. The requested expression appeared 36.09 seconds after submission and generation finished after 42.66 seconds. There were no HTTP requests for weights and no external requests. This test checked a visible expression. It did not execute generated code.

Separate profiled browser processes exercised the release worker and numerical module with the same image. They checked the native top scores for [fresh prefill](prefill.json) and the complete [streamed answer](stream.json) against the release fixtures. The measurements include instrumentation. The [prefill samples](prefill-samples.json) and [stream samples](stream-samples.json) count observed leaf frames within each interval. Renderer CPU includes browser work in the page process and concurrent workers. The sampled symbols can include stalls, glue and synchronization. Neither the counts nor their proportions measure CPU seconds or causal contributions to UI latency.

The 48-position request incurred 4,743,311,484 logical reader bytes, 47,135,588,352 routed multiply-accumulates and 44,952 routed columns. Runtime peak was 2,921,844,688 bytes. Transport peak was 3,604,480 bytes. Memory lifetimes may overlap, and local reads may hit OS caches. No inference time is attributed to downloading weights.

## Replay

Use a trusted checkout, a [prepared Wllama source tree](../shell/README.md), the complete offline bundle and an empty work directory. The first command verifies the package, runs the UI without profiling and then measures the two numerical fixtures in separate processes. The second command checks the published [Prism Console receipt](equivalence.json) locally.

```sh
bash tools/live-columns/run.sh "$WLLAMA" "$BUNDLE" "$WORK"
node tools/live-columns/verify.mjs prism/live-columns
```

Only aggregates are saved. The profiler filters by the page process and resolves samples against each isolate's own profile. A contribution at the first streamed content boundary belongs to the subsequent interval. The Console receipt binds the measurements and the verification graph. The browser supplied the observations. This diagnostic does not change the deployed inference program.

## What to test next

The streamed request evaluated 75 fresh positions and generated 13 tokens. Across the two phases it requested 7,752,167,954 reader bytes and 85,714,796,544 routed multiply-accumulates. All 12 numerical profiles appeared in both intervals.

| Instrumented interval | Wall seconds | Renderer CPU seconds | Most frequent named numerical leaf | Samples of that leaf |
| --- | ---: | ---: | --- | ---: |
| 48 positions through one output | 22.87 | 172.59 | prism_delta | 38,861 |
| Stream through first content | 31.32 | 241.68 | prism_delta | 66,121 |
| First content through completion | 16.33 | 108.67 | prism_q5_k | 42,116 |

The phases suggest different experiments. For prompt processing, compare the cost of exact accumulation and lane extraction within the [already fused recurrence](../stream/README.md). For generation, measure how often the same immutable quantized blocks require repeated decoding, alongside the cost of retaining decoded representations. A candidate must improve uninstrumented execution with the original numerical checks and occupancy accounting. These observations alone cannot select a faster implementation.
