# When an expert proof is already in progress

The browser can start reading an addressed expert before it can publish the corresponding numerical view. There are three independent questions.

1. Has the current immutable grant already verified this payload?
2. Who, if anyone, owns an outstanding read or proof?
3. Can the consumer acquire the completed view now?

Only the last condition permits a numerical dispatch. All experiments retain the [compiled operand program](../../tools/pins/program.mjs), pinned destinations, checkpoint, arithmetic image, activation order and ordered reductions.

## Finding

In the [deployed computation](../../tools/ready/lower.mjs), the size of a verification batch counts every span without a prior proof. Some such spans already have an outstanding read and proof on a helper. They return their own evidence and skip the batch verifier. The original counter therefore overstates remaining verification assignments, and can send the final local check through a shared-memory round trip. It does not mean a second digest was actually computed.

The [first experiment](residual/selection.json) counts pending proofs independently. The worker validates the source instance and each coordinate before subtracting assignments. It verifies the identity, length and outstanding message before using a returned buffer. The batch can reach zero before the final arrival, so every scheduled read must still settle. Across two pairs the number of shared-memory proof messages on fresh prompts fell from 2,049 and 2,047 to 840 and 840. Inference rose from 20.685 to 21.489 seconds. A less busy messaging channel alone did not ensure an earlier numerical dispatch.

## Composition at first use

The [second compiler pass](../../tools/arrival/first/lower.mjs) composes the browser's admitted immutable read and SIMD128 verification on a free helper. It keeps previously started reads, reserves capacity for outstanding reads that still need proof, excludes witnessed operands and uses the remaining verification grant. The owner participates even when no helpers are available. No additional readers, permits or input positions are assumed. A first-use helper transfers its private buffer once. Placement still requires a copy into an independently leased WASM destination. An already placed span can be verified in shared memory.

The dispatcher separately tracks unfinished assignments and outstanding arrivals. An idle lane may accept another proof while the owner still needs to serve returning payloads. Failed, conflicting or late evidence cannot publish a numerical pointer. The [worker tests](../../test/browser-arrival.test.mjs) cover reordered completion, failure, source replacement, insufficient capacity and damaged receipts.

On completed requests the [audit](../../tools/arrival/observe.mjs) checks that the proof total equals the sum of proofs delegated ahead, proofs assigned to a first-use reader and residual verifications. A shared-memory check is a residual verification. An identity with several consumers needs only one such obligation in its placement transaction.

## Timing method

The first experiment used the candidate, control, control, candidate sequence. In the second experiment the two initial candidate prompt trials diverged by 7.95 seconds. After seeing that spread we added the complementary control, candidate, candidate, control block for **both** workloads. Each worker then occupied each ordinal once. All samples are included. The additional block was exploratory and the limited observations do not establish performance on another provider.

[Generation](generation.json) and [its reverse](mirror-generation.json) evaluate one fresh position and generate eight tokens. [Prompt processing](prefill.json) and [its reverse](mirror-prefill.json) evaluate 48 fresh positions and generate one token. Each trial starts a fresh Chromium worker with local authenticated model files. The wall clock includes browser launch, activation, inference and teardown. The inference clock excludes launch and activation. The [decision](selection.json) uses the pre-existing [non-regression rule](../../tools/joins/promote.mjs) on both clocks for each workload.

## Result

Keep the [deployed worker](../joins/). The first-use composition reduced shared proof messages by 64.8% during generation and 90.8% during the fresh prompt, but all four mean request clocks increased.

| Workload | Deployed inference | Candidate inference | Deployed wall | Candidate wall |
| --- | ---: | ---: | ---: | ---: |
| Generation | 9.922 s | 9.965 s | 16.927 s | 17.089 s |
| Fresh prompt | 21.272 s | 21.712 s | 28.484 s | 29.036 s |

Each fresh prompt consumed 4,743,311,484 checkpoint bytes and 47,135,588,352 logical routed multiply-accumulates. Peak transport stayed at 3,604,480 bytes. Maximum reported runtime occupancy was 2,921,600,448 bytes for the control and 2,921,600,336 bytes for the candidate. The 112-byte difference is too small to infer an occupancy advantage. In all four candidate prompts, 8,898 proof jobs arrived from ahead of execution, 840 were composed at first use and 1,329 remained. The 11,067 proof obligations are unchanged.

For generation, mean reader traffic changed from 1,559,774,470 to 1,549,020,422 bytes. The measured materialization interval fell from 3.063 to 2.788 seconds. The corresponding fresh prompt interval fell from 4.876 to 4.591 seconds. These reductions did not survive at the request boundary. Both workers returned the same token IDs and reported probabilities for each input.

## What the clocks mean

An advance begins when a granted read is issued. It ends after the next matching gather acquires its verified descriptor. Those advances are serial on this owner. The measured interval from issue to matching the next gather includes preceding numerical work. The remainder includes delivery, placement, proof and descriptor acquisition. The [selection record](selection.json) partitions each candidate inference into these two intervals and time outside such advances. Counts are independently rounded to microseconds.

For fresh prompts the candidate averaged 9.177 seconds from issue to matching the gather, 3.003 seconds from match to dispatch and 9.532 seconds outside these prepared edges. The original worker records the first interval too. Its mean was 8.302 seconds. The 0.876-second difference exceeds the 0.440-second increase in inference time. This identifies where to measure contention next, without attributing that entire difference to storage or verification. A useful next measurement would separate completion of the preceding numerical consumer from delivery of browser callbacks within the issue-to-match interval.

The separate gather trace measures time through the last returned payload and the remaining time through completion of materialization. Those clocks overlap the dispatch intervals. Hash service, storage wait, placement and numerical work cannot be added to either clock. Runtime and transport peaks measure provider accounting, excluding browser process overhead. Checkpoint bytes measure reader traffic, independent of disk caching.

The [first-use stream](stream.json) and [the initial stream](residual/stream.json) produced the same function. The first-use stream took 29.43 seconds to first content and 42.59 seconds to finish. The function’s arithmetic is correct. The Markdown fences violate the bare-expression request. The streaming checks establish delivery and equivalence only. Neither checks first-time remote discovery or model download.

## Reproduce

The build requires the prepared release Wllama tree, its local checkpoint shards, Chromium, the repository dependencies and the release history.

```sh
node --test test/browser-arrival*.test.mjs
node tools/arrival/verify.mjs prism/arrival
work=$(mktemp -d)
bash tools/arrival/qualify.sh "$WLLAMA_ROOT" "$work"
```

The qualification script leaves all measurements under the scratch tree and refuses packaging if the paired clocks reject the candidate. The [Console receipt](equivalence.json) binds source and evidence addresses. Timing and numerical claims come from the worker tests and actual Chromium runs.
