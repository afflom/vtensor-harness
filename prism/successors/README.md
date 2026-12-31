# Sharing a live browser computation

The [Linux provider](../cohort/README.md) can restore a verified terminal cut on separate workers. The deployed browser worker has one recurrent slot. Advancing that slot changes which input can be sampled again without evaluating its history. The browser now uses a compatible live row before moving past it when multiple requests have disclosed their dependencies.

## Admission and execution

1. The [browser scheduler](../../src/prism/successors.mjs) resolves conversation operands and the requested output contract on submission. Pending requests can borrow the current owner's exact message and tool operands. Preparation does not open a second physical lease or reset the running request's counters.
2. Settlement closes the ready set. A request for the live coordinate can run before an extension in that set. Later arrivals cannot keep passing an older, unrelated request. An idle reader admits immediately. There is no batching timer.
3. A single sample leaves the input row live. The scheduler uses that fact for ordering only. The [worker](../frontier.patch) checks actual token and numerical state before reusing logits. Each consumer samples independently, with its own bias, usage and verification receipt. Multiple generated tokens leave no preferential claim on the starting row.
4. The route checks browser authority at admission and again before dispatch. Cancellation removes pending work. An interrupted producer, owner change or refusal of prompt caching requires a fresh evaluation. Streaming holds its lease until settlement. OpenTelemetry accounts for preparation, waiting and execution separately.

The [checkpoint stages](../../src/prism/checkpoint-stages.mjs) retain a page plan and file-backed shard assembly with the verified snapshot. Planning and assembly share a header read only for the same immutable source object. Physical load admission still runs on every activation. The temporary header index is released after assembly. Rewritten runtime shards have their own offset validation. Each loaded generation gets its own weight reader. A failed stage cannot seed a subsequent placement.

## Measurement scope

The [Chromium trials](trials.json) compared the previous valid serial submission order against three concurrent submissions on the same provider. Both orders start with an uncached prompt, then request a one-position extension and an independent sampling of the original prompt with its winning token excluded. The new provider consumes the original row before advancing. An explicitly ordered serial client could also place the resampling first. This measures what the provider can recover from concurrent disclosure.

Each row gives the mean of two runs in control, candidate, candidate, control order. Execution starts at the first submission and ends after all three settlements. The wall clock includes browser launch, checkpoint verification, activation and teardown.

| Prompt | Scheduling | Evaluated positions | Source bytes | Execution | Wall clock |
| --- | --- | ---: | ---: | ---: | ---: |
| 48 positions | Serial | 97 | 8,682,942,416 | 77.49 s | 101.41 s |
| 48 positions | Shared | 49 | 5,011,058,640 | 49.55 s | 79.75 s |
| One position | Serial | 3 | 680,313,408 | 20.46 s | 49.49 s |
| One position | Shared | 2 | 680,313,408 | 10.82 s | 45.99 s |

On the 48-position fixture the shared sampler spent 26 and 37 ms executing after waiting for the original 48 positions. Both extension calls still evaluated one new position. All reported top scores matched their controls. On the one-position fixture, the previous sampler already had resident weights. Reuse saved arithmetic there without reducing transportation. Host contention varied substantially, especially during the short controls (30.98 and 9.95 seconds). Two pairs cannot establish a general latency distribution. The trials used the same preparation path for both scheduling variants.

The [numerical suite](browser.json) uses the same checkpoint, worker and WASM as the production site. All nine scenarios matched. The two checkpoint sources required four header parses in the control and two in the new preparation, with zero additional source parses on reuse. Both produced the same page plan and an 18,543,225,984-byte file-backed view. Runtime shard validation remains separate. The independent uncached 48-position suite case took 60.10 seconds. The probes pass local checkpoint files into Chromium. They do not test a first-time network download, an existing browser profile, or a full interactive chat. Source bytes count checkpoint-reader traffic. They cannot establish physical disk reads. The measured top scores do not cover the entire vocabulary.

## Reproduction

Use a clean checkout with dependencies installed, the [prepared predecessor UI](../activation/README.md), its Playwright Chromium installation and the verified checkpoint. The [release driver](../../tools/successors/reproduce.sh) stages new Pages assets in the checkout and emits measurements and a Console receipt in a new directory.

```sh
bash tools/successors/reproduce.sh "$PREPARED_WLLAMA" "$NEW_OUTPUT"
node tools/successors/verify.mjs "$NEW_OUTPUT/results"
```

For the checked-in publication, run `node tools/successors/verify.mjs prism/successors`. The [Console receipt](equivalence.json) binds the preceding release, compiled sources, generated assets and observations. The Console receives operation names, dependencies and content addresses. The numerical comparisons run locally.
