# Resuming generation after a rejected proposal

The [decision stream](../src/prism/verification.mjs) derives each committed token from the target decoder. A draft consumes the preceding target residual and the actual next input, even when its last proposal was incorrect. Its history remains independent. The target address commits to the target binding and the hidden and readout successor keys. This composed address is shared by both schedules. No equivalence with a differently composed graph is assumed.

The [recorded comparison](decisions.json) uses the complete Qwen target and its [whole-residual prediction equations](prediction.md) on a local WASM provider. A separate [native reference](../tools/verification-reference.cpp) supplied prompt tokenization and independently computed all target and draft vocabulary scores. The comparison driver opened the expected decisions and scores after generation. It generated through the token containing the first newline or an end-of-generation token, preserving the whole piece. That boundary belongs to these single-line completion tasks only.

## Two causal roots under a single grant

After the six-token Python prompt, the first target token was ` a`. The draft proposed ` =` next. The target chose a comma. The process saved both histories at that disagreement and exited. A different process restored the target at position 6 and the draft at position 5. It advanced both with the committed comma. All eight remaining proposals matched. Concatenating both runs gave ` a, b = 0, 1` and a newline. Every target and draft score, token and target address agreed with the uninterrupted evaluation.

| Measurement | Observation |
| --- | ---: |
| Target state written | 66,398,981 bytes |
| Draft state written | 50,310 bytes |
| Combined state read | 66,449,291 bytes |
| Combined restore | 0.666 s |
| Model reads and projection products during restore | 0 bytes and 0 products |
| Products before restart | 10,431 |
| Products after restart | 12,168 |
| Uninterrupted products | 22,599 |

The root binds the grant scope, target binding, committed decision and pending token to separately verified decoder manifests. The application keeps that trusted root outside the extent store. The iterator returns a checkpoint when the holder sends a retention lease to a suspended yield. A caller resuming that checkpoint supplies an independent grant to continue, restore and consume the relevant manifests. A changed token, spliced draft, wrong binding or revoked grant refuses execution. A checkpoint at the first decision also requests the pending proposal so it can be restored without another readout. Ordinary termination there does no draft readout.

The test uses private temporary storage and an isolated supervisor for a public fixture. Restoring the numerical state excludes opening the checkpoint, admitting the model, instantiating the provider and computing new tokens. The earlier [new-turn comparison](frontier.md) covers a user suffix. This trial resumes the same answer across a proposal disagreement.

## Costs of obtaining the same answer

| Prompt and execution | Total seconds | Projection products | Transport bytes |
| --- | ---: | ---: | ---: |
| Python, direct | 42.274 | 21,970 | 4,068,432,018 |
| Python, verified proposals | 48.648 | 22,599 | 4,194,841,746 |
| Python, eager draft prompt | 54.055 | 22,754 | 4,221,383,826 |
| JavaScript, direct | 33.933 | 18,927 | 3,710,160,768 |
| JavaScript, verified proposals | 41.788 | 19,455 | 3,813,493,632 |

The JavaScript prompt produced ` x + y;` and a newline. All four proposals matched. The paired schedule skipped 95 draft operations during Python prefill and 152 during JavaScript prefill by following only causal dependencies before the prompt boundary. The Python run eliminated 155 projection products relative to the eager draft control. The shadow verifier still evaluates every target decision. It adds work compared with direct execution.

The [planner](../src/prism/generation.mjs) filters by target, demand, authorized measurement, required proposal evidence, capacity and provider availability. It prices the remaining dependency schedules and checks the winner's grant again before dispatch. For Python, the direct observation and a second verified run (48.838 s) were the private supervisor's calibration set. The answer-only request chose direct. Its fresh process took 39.474 s. A request requiring the proposal trace admitted only the verified program. These prices apply to this workload. They do not establish a default strategy on other providers.

These are individual observations including score collection and diagnostic overhead between decisions. Transportation counts bytes at the checkpoint reader. It does not measure disk traffic. The schedule reserves the observed row pool high-water mark and non-pool provider allowance across the run. This does not bound process RSS or observer allocations. No serving or browser speedup is established.

## Reproduction

With the prerequisites in [prediction.md](prediction.md), run the following from the project root.

```sh
bash tools/check-verification.sh "$WLLAMA_BUILD" "$EMPTY_PRIVATE_DIRECTORY"
node test/verification.test.mjs
```

The script builds a private native control and vocabulary reader, checks both prompts, repeats the paired run, restarts on disagreement and launches the selected program. The records preserve numerical digests and cost measurements. They grant no access to saved conversations.
