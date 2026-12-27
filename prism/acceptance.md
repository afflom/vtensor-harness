# Live acceptance for v0.7.18

**Incomplete.** A visible answer, a completed stream and cache reuse can be demonstrated. Physical memory remains unbounded by the provider contract. The observed latency still prevents interactive use on this host.

These checks used [the published build](https://github.com/afflom/vtensor-harness/commit/6e91a0dcf42682cb412b16deb3b49a07b6491f01). HTML, service worker, graph bundle and Wasm matched the local artifacts. The installed service matched the [release checksum](https://github.com/afflom/vtensor-harness/releases/tag/v0.7.18). The regression suite checks stored evidence. It does not run live inference by itself.

| Criterion | Evidence | Verdict |
| --- | --- | --- |
| Fresh OpenCode conversation | A new OpenCode 2.0.18 session in the active project used the default agent and model. The saved assistant message identified agent `prism`, provider and model `prism-qwen-coder`, finish `stop`. It returned `x**2` after 151.24 s, with 296 input positions, zero cached and six output. | Passed via OpenCode CLI. Desktop GUI rendering unverified. |
| Deployed Pages chat | The existing in-app browser profile initially served v0.6.1. After activating the update the download link showed v0.7.18. Normal discovery found the cached model and verified it. The chat rendered `x**2` and returned to Send. | Passed for a cached installation. Cold download untested. |
| Sustained reasoning | Both hosts returned `35` with reasoning enabled, without an output limit set by the test. See below. | Passed for these requests. Extended stability unproven. |
| Multi-turn reuse | The browser returned `x**3` on the follow-up. Its context gauge showed 109 positions including 21 fresh and six generated, leaving 82 cached. | Passed for the unchanged template. Changing reasoning mode on the third turn yielded zero cached positions. |
| Physical memory bounded by actual provider capacity | The [memory audit](lifetime.md) establishes a gap between logical addresses and live allocations. No finite Linux cgroup memory maximum was present for the service or its non-root ancestors. The browser cannot address the full KV layout in its linear memory. | Failed. No end-to-end bound or bare-metal evidence. |

## Browser run

The chat used the public origin, ordinary model discovery and the UI for every turn. No file substitution or route interception was used. The observed times below are rounded UI counters. Other host processes were active and the second turn overlapped native work. These are user-path observations, unsuitable for ranking the two runtimes.

| Turn | Prefill | Generation | Answer |
| --- | ---: | ---: | --- |
| Python expression for the square of x | 77 positions in 106 s | 6 in 25 s | `x**2` |
| Now the cube of x, same format | 21 in 38 s | 6 in 38 s | `x**3` |
| Reasoning Max, Unlimited | 146 in 158 s | 44 in 123 s | `35` |

The context gauge uses the last response’s `prompt_n + cache_n + predicted_n`. The third turn showed 190 total, so all 146 input positions were evaluated. The reasoning counter appeared stationary at 12 while the host was active. Opening the context gauge showed 40 generated positions. The accessible reasoning header still reported progress after the answer appeared and Send returned. Reasoning was restored to Default.

During the third turn the monitored browser host process reached a high-water RSS of 3,447,020 KiB. This process-wide observation may include unrelated activity and exclude other browser processes. It cannot establish per-tab peaks or identify the cause of any earlier crash. An empty test profile correctly reported a cache miss and stopped. The [staged chat test](chat-execution.json) and numerical comparison use supplied files and are independent of this live observation.

## Repeating the checks

Use a new session with the installed service ready. Run the following without agent or model flags from the configured OpenCode project.

```sh
opencode run --format json --title 'Prism local check' 'Reply with just the Python expression for the square of x.'
```

For the browser, follow the [cache check](lifetime.md#reproduce) with chat statistics enabled. For the third turn select **Reasoning → Max** and use the same prompt as the service probe below. Wait for the answer, the return of Send and the final counters. Restore the prior reasoning setting.

```sh
node tools/check-reasoning.mjs 'In Python what does sum(i*i for i in range(7) if i%2) return? Reply with the integer alone.'
```

The [native sample](reasoning.json) observed 47 nonempty reasoning deltas over 55.1 seconds. Visible text started after 90.25 s and the stream ended at 92.13 s. The service cgroup peak rose to 9,883,910,144 bytes with no OOM events. This includes charged file cache. `minHeadroom` is the smallest observed host MemAvailable or remaining ancestor memory allowance at stream frames. It is a sample, not a reservation. The probe records no reasoning text.

A release should only claim sustained stability after repeated reasoning, growth across multiple KV boundaries, cancellation, restart and unload with measured backing lifetimes, no exhaustion and no unexplained growth in retained state. The browser session reached 190 positions and never crossed the initial 512-cell allocation.
