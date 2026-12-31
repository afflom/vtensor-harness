# When two consumers need the same coefficient

The [diagnostic provider](../../native/arrivals/lower.mjs) is lowered from the verified Linux RC 18 backend. It records a public trial's routed projection windows. It has no runtime switch in the distribution. The installed provider emits no such trace. This experiment tests a necessary condition for sharing. It does not authorize crossing process boundaries.

| Concurrent public inputs | Unrelated | Adjacent |
| --- | ---: | ---: |
| Prompt positions per reader | 48 and 1 | 48 and 49 |
| Overlap of request execution spans | 9.71 s | 57.47 s |
| Routed coordinate requests | 16,827 | 22,257 |
| Distinct coordinates in both histories | 1,254 | 11,046 |
| Matching visits ready before either team issued work | 0 | 6,123 |
| Matching visits ready before either team started the group | 0 | 7,702 |
| Matching visits with both teams issued and neither started | 0 | 7,373 to 7,374 |
| Overlapping group execution spans | 0 | 7,359 |

The adjacent case extends the coding prompt by its first sampled token. Both tasks request independent, uncached evaluations. The released pair ran in isolation first. The adjacent pair ran concurrently first. Both isolated controls had zero matching temporal opportunities. The caller's text and full reported probability objects matched their isolated digests. The adjacent observations also matched the highest five log probabilities for each corresponding [browser input](../chain/trials.json).

The rows of this table overlap. They cannot be added together. The trial with matching activations and exact prefixes is especially favorable to shared work. The two original processes still performed separate arithmetic. No latency benefit, physical sharing or disk savings can be inferred. A live shared traversal also requires common authorization, a pinned executable view, disjoint private state, a measured joint quote and a cancellation barrier. The [physical planner](../frontier/README.md) checks those obligations for one lane.

## Measurement

Each projection brackets its clock anchor with two Linux CLOCK_MONOTONIC readings. Relative offsets cover binding, pricing, issuance and the earliest and latest execution of the group's individual tickets. A calibration that already produced the result cannot join. The [interval solver](../../src/prism/coincidence.mjs) uses half-open intervals. For a given coordinate the earliest finishing interval constrains every solution. Taking all available visits immediately before that deadline cannot worsen a subsequent join. Repetition on one serial lane cannot count as independent demand. Intersecting the guaranteed interiors gives a lower bound on temporal opportunities and widening each window by the measured clock error gives an upper bound.

The [reducer](../../tools/arrivals/report.mjs) binds every payload digest and byte extent to the admitted catalog and preserves block geometry. It checks the original OpenTelemetry projection, reference, worker, preparation, resident and byte counters. An earlier publication means only that a different request already produced a representation. It does not imply that the provider retained it. Instrumentation affects scheduling. Future trials require their own timing evidence.

[Console application](emission.json) · [Application flow](flow.json) · [Measurements](trials.json) · [Comparison receipt](equivalence.json)

## Reproduce

Use the published Linux RC 18 executable, pinned vTensor source, existing model and a new private working directory. Never run this diagnostic on private prompts. Keep the raw traces local. The reducer publishes only numerical summaries and commitments.

```sh
umask 077
mkdir "$work/results"
bash tools/arrivals/build.sh "$work/base" "$executable"
bash tools/arrivals/observe.sh "$work/base" released isolated overlap > "$work/released.json"
bash tools/arrivals/observe.sh "$work/base" adjacent overlap isolated > "$work/adjacent.json"
node tools/arrivals/verify.mjs "$work/results" "$work/base" "$work/released.json" "$work/adjacent.json"
node tools/arrivals/verify.mjs prism/arrivals
```
