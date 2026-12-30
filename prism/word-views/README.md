# Direct attention word views

The [native provider](../../native/words/contract.diff) resolves each contiguous F16 or BF16 key from its original admitted byte range. One reduction consumes that range in coordinate order. Each product rounds to binary32 before widening, the binary64 additions follow the original order, and the final result narrows once. Changing the codec, reduction law, extent or layout requires a compatible view. Invalid lengths and incompatible arithmetic are refused.

The [word representation](../../native/words/view.rs) derives storage width from the element type and vector width from the instruction type. BF16 supplies the upper bits of the binary32 value. F16 uses the existing half projection with signed infinities and quiet NaN payloads preserved. AVX and F16C permit whole packs to convert in registers. The same projection handles individual words and tails. Value rows still supply the existing online mean. The implementation removes the expanded key buffer and the two dynamically built conversion tables. The independent finite scale table used by quantized weights remains.

The [check](../../tools/words/check.rs) compares every word and a deliberately unaligned packed view with the pinned Verdant converter. It verifies ordered products and partial lengths, including the empty reduction. Key width, selected key count and heads come from the admitted model geometry. Timings cover value decoding and key contraction in reference, direct, direct, reference order. The input is a deterministic arithmetic fixture. Timing includes scheduler contention.

## Reproduction

For this historical build, use the [RC 2 source](https://github.com/afflom/vtensor-harness/tree/native-v0.7.49-rc.2). The current build includes [ordered transfer relations](../span-relations). Use a Linux x86-64 checkout with installed dependencies, the pinned vTensor checkout in `VTENSOR_SRC`, the normal native build dependencies and the verified local shards. Choose new directories for the build and evidence.

```sh
bash tools/words/build.sh .local/words
bash tools/words/qualify.sh .local/words .local/word-results
node tools/words/verify.mjs .local/word-results
```

For the client matching this particular release, reconstruct the verified source tree from the published evidence.

```sh
node tools/words/materialize.mjs .local/word-client
node .local/word-client/tools/agent.mjs --pipeline
```

The service reports per-request work in `sequences[].computation.partitionNs` on its health endpoint. Each completed graph contributes the same operator and wait intervals that OpenTelemetry validates. The partition is a breakdown of elapsed work. Adding the intervals to the aggregate counters would double count. A running graph does not yet contribute to these totals.

## Measurements on the test host

The two passes of each [contraction](contractions.json) checked 32,768 rows of 256 coordinates per codec. The reference used the checked table conversion and a temporary key row. The direct path consumed the admitted word view.

| Codec | Reference passes | Direct passes |
| --- | --- | --- |
| F16 | 79.31, 54.21 ms | 17.45, 16.84 ms |
| BF16 | 73.21, 81.77 ms | 56.55, 57.56 ms |

All 65,536 encodings for each format matched the independent Verdant conversion in single-word and packed execution. Ordered reductions matched for lengths 0 through 264. The [application guest](emission.json) and [control flow](flow.json) come from Prism Console. The numerical comparisons run on the local provider.

A separate long request was running on the host. The packaged cold test used a 2,663,305,216-byte scope and began with idle CPU scheduling. The test moved to the normal service scheduling weight after readiness. The response took 79.51 seconds after readiness. The repeated task took 91.45 milliseconds with zero additional positions. The sampled raw headroom at allocation exceeded the minimum, so this trial does not reproduce the earlier zero-headroom case. The [previous measurement](../workspace-demand/active/result.json) covers that case.

Qualification uses the smaller measured worker envelope for cold activation. The concurrent trial uses the available host capacity up to the larger measured envelope. It must admit two live consumers and demonstrate simultaneous dispatch. The current test script inherits normal CPU scheduling for both trials and keeps background disk I/O priority.

The [two-consumer trial](result.json) completed the 48-position and one-position requests in 48.83 and 9.53 seconds concurrently. Their isolated times were 46.57 and 5.91 seconds. Both preserved generated content and the recorded top-five probability digests. The one-position consumer progressed while the longer request was active.

The 48-position isolated request recorded 58.68 seconds of partitioned work across five graphs. Routed products accounted for 26.16%, dense products 18.97%, activation 13.84%, recurrence 10.73% and attention 0.94%. Dispatch and tail waits together accounted for 21.05%. Work overlaps across workers, so these fractions describe accumulated work. The 46.57 seconds on the client clock measure elapsed time. The attention microbenchmark alone cannot establish an end-to-end gain.
