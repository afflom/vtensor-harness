# Restoring three computations on a different provider

The [restart experiment](coverage-restart.json) held three independent causal histories in one provider. They used a Qwen recurrent layer, the Qwen main text decoder and a Muse attention layer. Each ran to the boundary defined by the public prompt length. The process saved the three numerical states and exited. A second checkout with a new decoder runtime, a different projection executable and a [phase provider](planes.md) opened a new process, acquired fresh comparison grants and resumed each history for the remaining two positions.

| Computation | Prefix projection products avoided | Saved bytes read | Restore time |
| --- | ---: | ---: | ---: |
| Qwen recurrent layer | 108 | 2,229,383 | 28.127 ms |
| Qwen main text decoder | 4,425 | 66,260,950 | 785.728 ms |
| Muse attention layer | 24 | 35,211 | 0.897 ms |

Restoration performed zero weight reads and zero projection products. These counters cover the three restore operations only. The new process reopened and checked its checkpoint sources separately, including reading the Muse layer for authentication. Weight representations did not remain resident across processes. Restoring the states verified 68,525,544 bytes of serialized data. New evaluations performed 3,038 projection products. The six resumed steps matched uninterrupted execution for every recorded activation or full score digest, product count and causal successor. The text continuation used the prediction recovered from the saved output. The layer comparisons used their original deterministic activation inputs. The [other restart trial](resume.md) checks a fresh user suffix against a native reference.

## What grants a computation

The [binding relation](../src/prism/coverage.mjs) maps every numerical requirement to its full set of consumers. The original shared-provider experiment kept whichever receipt it encountered first. Now each shared receipt commits to its operation, scope, provider and ordered pairs of binding and issuer evidence. Duplicate consumers add no new grants. An authorized issuer must independently cover the digest of each binding's requirements. The generic GGUF profile and encoded Qwen text graph have different specializations. The [encoded profile](coverage-profile.json) can be independently regenerated from the authenticated operands. Tests reconstruct its requirement digest using the older three-graph comparison and reconstruct both layer graphs without accessing any payload.

A live realization covers the whole declared family. Withdrawal of any required grant closes that realization. Independently retained state still requires a valid store grant and compatible graph on restoration. Revoking a provider does not grant access to a saved result. The private directory uses content-addressed extents. The parent supplies approved roots separately from the extent store. The tests check both the causal successor and complete state-equivalence address. A matching output token alone cannot establish interchangeability.

## Costed execution

In the [measurement](coverage.json), 4,497 occurrences reduced to 201 distinct numerical requirements and three binding requirements. Of those, 97 were shared. The provider checked 322 binding-to-requirement relationships. It used one activation guest and one projection guest per process. Four separate processes calibrated the direct control, compiled projection, compiled row functions and phase sharing. The fifth process filtered the offers by binding grants, provider identity, exact workload, measured schedule and available capacity. It rechecked the selected bytes before instantiation.

| Run | Scheduled work on the serial provider | Model bytes delivered during steps |
| --- | ---: | ---: |
| Direct calibration | 24.315292 s | 4,036,981,248 |
| Compiled projection calibration | 24.062759 s | 4,036,981,248 |
| Compiled projection and row functions | 21.427967 s | 4,036,981,248 |
| Shared phase calibration | 22.116455 s | 4,036,981,248 |
| Fresh selection with compiled row functions | 21.973106 s | 4,036,981,248 |

Durations include admission, observed numerical calls with their comparison checks and release. They exclude fixture validation, common preparation, loading and validating the comparison records, logging and process startup. Transfer counts include checkpoint transport and layer reads during the steps. They measure bytes delivered by readers, not disk traffic. The reservation includes the peak charged pool and the separately withheld provider workspace. It excludes untracked process overhead. The difference between the fastest two calibrations was smaller than run-to-run variation. The [row function report](row-functions.md) separates local timings from this workload. Other decoder checks overlapped these calibrations. A single calibration per guest establishes no durable ranking or throughput improvement. The separate restart trial deliberately changes executables to test compatibility. It does not apply full-workload prices to a partial workload.

## Reproduction

From a candidate checkout with the prepared checkpoint, decoder layer files and pinned dependencies, run the following commands. The restart comparison reads the committed calibration records. PREVIOUS must point to the prior trusted source checkout at 3855f8ba132593e927163286e40904fd81b17e74 with the pinned Node dependencies installed. The parent checks its decoder runtime manifest before starting it.

```sh
node tools/coverage-profile.mjs "$WLLAMA_BUILD" > profile-observed.json
cmp profile-observed.json prism/coverage-profile.json
node tools/coverage-trial.mjs "$WLLAMA_BUILD" "$LAYER_WEIGHTS" > coverage-observed.json
node tools/coverage-restart.mjs "$WLLAMA_BUILD" "$LAYER_WEIGHTS" "$PREVIOUS" > restart-observed.json
node test/decoder-admission.test.mjs
node test/coverage.test.mjs
```

These are local WebAssembly comparison grants for public fixtures. The tests also exercise execution scope with synthetic grants. The measurements do not authorize serving private requests. They exclude full Muse generation, browser persistence, bare-metal execution and the installed chat service. The [seal investigation](restart.md#prism-evidence) describes the historical 19-step receipt separately from these numerical results.
