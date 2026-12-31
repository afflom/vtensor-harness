# Sharing an active Linux predecessor

Three independent HTTP requests disclose one numerical dependency. The producer has already acquired a team when two different conversations arrive. The [trial](../../tools/dependencies/trial.mjs) submits the fixed public branch inputs before the producer returns. It observes all three requests in the provider at once. Each branch has its own output, sampling and cancellation.

## Admission and preparation

[Admission](../../src/prism/input-dependency.mjs) considers a running producer only when its output grant cannot advance past the input row. Both requests must permit reuse and agree on authority, template and ordered message ancestry. The [compiler](../../tools/dependencies/prepare.mjs) uses the existing worker's template and tokenizer while the producer computes. It resolves each input once per live request when a potential relationship appears. The active row's entire coordinate must match a strict prefix of the consumer. A common initial segment followed by two divergent tokens cannot authorize this ordering.

A waiting consumer holds no execution team. Unrelated requests remain admissible. Withdrawal and errors cannot publish a numerical result. The comparison supplies scheduling evidence only. The owner still has to publish an immutable snapshot and release the physical lane. The receiving worker checks the current template, actual tokens, authenticated state and position at use. A consumer can advance the live state while a sibling restores the shared predecessor under its independent lease. The [checks](../../tools/dependencies/check.mjs) cover a changed token, multiple owners, altered tools, missing consent, a writer, invalid coordinates and withdrawal on each side of the proof.

The OpenTelemetry spans `prism.input.coordinates` and `prism.input.dependency` record elapsed time, the relation and position count. They carry no message text, token arrays or tool arguments.

## Observations

| Measurement | [RC 18](before.json) | [RC 19](after.json) |
| --- | ---: | ---: |
| Requests observed together | 3 | 3 |
| Peak simultaneous numerical teams | 3 | 2 |
| Producer fresh positions | 77 | 77 |
| Branch fresh positions | 102 and 102 | 25 and 25 |
| Total fresh positions | 281 | 127 |
| Producer after submission | 135.46 s | 65.05 s |
| All answers after submission | 135.47 s | 111.78 s |
| Separate time to readiness | 44.19 s | 34.65 s |

All three visible answers and score digests match the pre-existing isolated controls. The provider avoided 154 repeated positions. The two branches advanced independently from the same verified row. This single comparison ran on a contended machine with a separate active Prism conversation and other workloads. Time to readiness varies with host state. The measurements do not establish a general latency ratio, throughput for a long generation, or joint matrix execution on unrelated inputs.

[Branch controls](branches.json) · [Independent samplers](reads.json) · [Restart](upgrade.json) · [Console receipt](equivalence.json)

## Reproduce

Use the [RC 18 Linux executable](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.18), the verified checkpoint and a clean staging directory. The qualification uses systemd scopes for physical memory tests and requests fresh receipts from Prism Console.

```sh
bash tools/dependencies/build.sh "$work/app" "$previous"
bash tools/dependencies/qualify.sh "$work/app" "$work/results" "$previous"
node tools/dependencies/verify.mjs prism/dependencies
```
