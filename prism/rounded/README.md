# Exact browser activation arithmetic

**Keep the current numerical module.** The [decision](decision.json) checks the complete requests in each order and in combination. Each comparison requires an improvement with no regression on any measured endpoint.

## Resolve invariant division when compiling the model

The [lowering](../../tools/rounded/lower.mjs) checks the activation definition and constants against the admitted model. The range reduction discloses a nonnegative residual bounded by the fixed logarithm. Its rounding and the 12 ordered recurrence terms have immutable denominators. The [Prism support compiler](../../prism/obligations/rounded.mjs) propagates the maximum numerator through each monotone step and emits the arithmetic once. The same definition serves every activation. No per-input price search or table allocation is required.

For each positive even denominator D, let t = n + D/2 and factor D = d × 2^k with odd d. Then x = floor(t / 2^k). The compiler chooses the first power p for which m = ceil(2^p / d) gives x_max × (m × d − 2^p) < 2^p and the full product fits the word. The excess is strictly below 1/d, so floor(x × m / 2^p) is exactly floor(t / D). If this quotient z is odd and t equals z × D, subtract one for ties to even. The [stage certificates](program.json) retain all bounds, including the final upper bound 4,294,967,297. Other divisions and the final conversion keep their original semantics.

## Evidence at three levels

The [scalar comparison](oracle.json) checked the original and generated WASM on all 4,294,967,296 binary32 inputs. It compares output bits and rejection separately. The [linked comparison](linked.json) used a private additional export to reach the actual hyper-connection code. Each single-gate view consumed all 65,280 finite BF16 values. The F32 view used the same values. Both views and builds agreed by bits. This does not exhaust all possible multi-input operations.

The exponential body went from 1 loop and 2 unsigned i64 division sites to 0 loops and 1 such sites. The complete module changed from 10,163,613 to 10,163,964 bytes. These are static counts. The isolated times below include the call boundary and JIT effects.

| Linked gate | Control mean (ms) | Candidate mean (ms) |
|---|---:|---:|
| F32 | 4.269 | 4.426 |
| BF16 | 3.880 | 2.706 |

The [Prism Console protocol](protocol.json) fixes the operand image, worker, module digests and launch orders. Each browser probe uses a fresh Chromium process and the verified local image. The prompts and responses are public fixtures. First content uses the worker clock. The wall clock includes startup. These measurements do not time the full chat UI. The [receipt](equivalence.json) binds the outcome to the scores, streamed text, lifecycle, corruption and incomplete-image checks.

| Order | Task | Recorded field | Control (s) | Candidate (s) |
|---|---|---|---:|---:|
| forward | prefill | elapsedMs | 19.33 | 20.71 |
| forward | prefill | wallMs | 31.41 | 34.38 |
| forward | stream | elapsedMs | 40.55 | 40.65 |
| forward | stream | wallMs | 55.39 | 55.03 |
| forward | stream | firstMs | 26.15 | 26.36 |
| forward | stream | afterFirstMs | 14.40 | 14.29 |
| reverse | prefill | elapsedMs | 17.85 | 16.76 |
| reverse | prefill | wallMs | 32.33 | 28.26 |
| reverse | stream | elapsedMs | 41.99 | 36.92 |
| reverse | stream | wallMs | 54.82 | 49.26 |
| reverse | stream | firstMs | 27.86 | 24.90 |
| reverse | stream | afterFirstMs | 14.13 | 12.02 |
| combined | prefill | elapsedMs | 18.59 | 18.74 |
| combined | prefill | wallMs | 31.87 | 31.32 |
| combined | stream | elapsedMs | 41.27 | 38.78 |
| combined | stream | wallMs | 55.10 | 52.15 |
| combined | stream | firstMs | 27.00 | 25.63 |
| combined | stream | afterFirstMs | 14.27 | 13.16 |

## Independent costs

The [model package](delivery.json) contains 18,543,226,176 checkpoint bytes represented by 18,563,419,482 file bytes. The full bundle identity matched the released offline copy. Neither model size nor storage location changed between arms.

| Order | Task | Arm | Reader bytes | Routed MACs | Peak runtime bytes | Retired bytes | Transport wait (s) |
|---|---|---|---:|---:|---:|---:|---:|
| forward | prefill | candidate | 4,743,311,484 | 47,135,588,352 | 2,921,845,040 | 3,344,965,632 | 4.03 |
| forward | prefill | control | 4,743,311,484 | 47,135,588,352 | 2,921,844,752 | 3,344,965,632 | 3.29 |
| forward | stream | candidate | 7,792,087,570 | 85,714,796,544 | 2,921,974,680 | 6,546,727,358 | 8.26 |
| forward | stream | control | 7,955,509,778 | 85,714,796,544 | 2,921,974,616 | 7,147,102,210 | 7.46 |
| reverse | prefill | control | 4,743,311,484 | 47,135,588,352 | 2,921,844,760 | 3,344,965,632 | 3.05 |
| reverse | prefill | candidate | 4,743,311,484 | 47,135,588,352 | 2,921,845,088 | 3,344,965,632 | 2.99 |
| reverse | stream | control | 7,766,790,674 | 85,714,796,544 | 2,921,974,704 | 6,451,364,322 | 7.76 |
| reverse | stream | candidate | 7,769,248,274 | 85,714,796,544 | 2,921,974,728 | 6,511,428,284 | 7.23 |

Reader traffic can hit operating-system caches. The transport counter spans the gather start to the final buffer arrival. This interval can include local work and overlaps other counters. Routed counts omit activation arithmetic. Retired bytes measure displacement volume and cannot be added to a peak or converted into time without further evidence. Two pairs per task can reveal order sensitivity. They cannot establish a universal speedup.

## Reproduce

Use a [prepared browser tree](../shell/README.md), the [offline bundle](../offline/README.md) and an empty scratch directory. The full qualification needs Prism Console. The report replays the stored receipts locally.

~~~sh
bash tools/rounded/qualify.sh "$WLLAMA" "$BUNDLE/model" "$SCRATCH"
node tools/rounded/report.mjs prism/rounded
~~~
