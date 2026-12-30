# Causal predecessors across consumers

A tool result, edited response or alternate continuation can return with an exact prefix of the previous sequence. For a recurrent model, the prefix tokens alone cannot restore a state that generation has already overwritten. The provider needs a verified predecessor at or before the divergence. A complete live extension continues to use the current state.

## Scheduling

The [native worker](../../native/continuity/causal.diff) treats disclosed message spans, the transition from input to generation and control symbols declared by the vocabulary or sampler as possible changes of producer. It requires no client, command, tool or role names. It does not split fresh work to align with message spans.

Before decoding the next token, the worker can retain the state that produced it. The sampled token is still an unresolved successor and is excluded from this state. In the single-sequence path, the worker checks cache consent, eligibility, the synchronized position and increasing cut order. Stateless requests and incompatible modes cannot publish this representation.

The value estimate is the number of positions since the previous recoverable cut multiplied by observed prompt time per position. The worker compares that estimate with observed capture and restoration time. The first eligible observation establishes capture cost. The allocator checks the actual serialized size against live headroom before allocating. Existing pressure-based retirement and OpenTelemetry materialization and restoration accounting still apply. This estimate describes potential avoided work. It does not predict how likely a particular branch is.

A potential boundary never authorizes reuse. The serving layer still checks scope, template, complete token prefix, positions, available causal state and compatibility. A saved slot can be restored by a compatible worker. A forced shutdown before saving, or a change to the runtime identity, can still require fresh evaluation.

## Evidence

The [numerical probe](../../tools/continuity/probe.mjs) submits a prompt, generates three tokens and branches at the first generated token. Its independent request changes that token, so replaying the original text cannot satisfy the test. The probe checks full answer and top-five probability digests under live, restored and uncached execution. Its generation lengths are test inputs only.

| Trial | Reused positions | New positions | Request time |
| --- | ---: | ---: | ---: |
| [RC 3 live](control.json) | 0 | 10 | 8.37 s |
| RC 4 live | 9 | 1 | 2.46 s |
| Reopened after slot restore | 9 | 1 | 2.15 s |
| Independent uncached | 0 | 10 | 11.37 s |

A [second trial](repeat/probe.json) reproduced the same token counts, answer and score digests. Live continuation took 2.81 seconds, restored continuation 1.84 seconds and uncached execution 6.71 seconds. The control and repeat overlapped in time. Their elapsed times reflect that contention.

The [probe](probe.json) recorded one 66,159,400-byte branch appendix. Request time excludes saving and reopening the worker. These are single observations with competing host demand. They do not measure a full coding session. The [Console receipt](continuation.json) binds these comparisons to the [application](emission.json), [delivery results](result.json) and exact runtime. The unchanged vTensor library retains its verified [word conversion evidence](../span-relations/contractions.json). Numerical tests run locally.

The short packaged trial completed a 49-position prompt and seven generated tokens in 42.25 seconds after readiness. Replaying it took 54.44 ms. The 48-position request took 36.11 seconds alone and 51.46 seconds with a competing consumer. The one-position request took 5.50 and 13.68 seconds respectively. Both matched the reference scores and content. Several of these times exceed the [RC 3 measurements](../span-relations/README.md), including its 31.07-second fresh trial. Load varied between runs. No general acceleration of fresh or simultaneous requests is established.

## Reproduction

With the native build prerequisites, pinned vTensor checkout in `VTENSOR_SRC`, installed dependencies and verified local model shards, use new directories for the build and qualification.

```sh
bash tools/words/build.sh .local/native
bash tools/words/qualify.sh .local/native .local/qualification
node tools/continuity/verify.mjs .local/qualification
```

Reconstruct the matching native sources and pipeline client from the committed evidence with `node tools/continuity/materialize.mjs .local/continuity-client`.
