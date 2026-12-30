# Qualifying a prepared Prism release

Use an isolated candidate checkout with the admitted native executable, extracted build inputs and matching manifest. Keep the control checkout at the public release that produced the deployed browser observations. The two checkouts can share immutable model shards.

The prepared wllama tree must have the pinned browser dependencies and Playwright browser installed. The Linux runner uses a user systemd manager, OpenCode, the Emscripten toolchain, Binaryen and the native build tools.

```sh
bash tools/qualify-pages.sh "$WLLAMA"
bash tools/qualify-linux.sh "$WLLAMA" "$CONTROL" "$PAGES_RESULT" "$PAGES_LOG"
node tools/qualify-release.mjs seal
```

The Pages result is the JSON emitted by the deployed `tools/check-chat.mjs` trial. The log must contain a matching download observation and the same individual turn records. The runner checks the control version, client digest, full turns and model identity before running the comparison.

## What each stage establishes

1. Pages rebuilds the browser bundle in the candidate checkout. The worker extracted from the staged assets must match the worker in the prepared browser module.
2. Linux measures the package, activations, ordered reductions, expert replacement, browser and native predictions, workspace lifetimes, context transitions, concurrent execution and tool proposals. A private service listens on a system-assigned loopback port. Only this test service is stopped. A separate protocol fixture runs the installed OpenCode client twice with the complete tool configuration and a simulated numerical worker. Its result establishes message continuity and cancellation ordering. Only a real client session with model inference establishes end-to-end latency.
3. The seal stage derives the computation, continuity, extent and production graphs from the declared contracts. It assembles the portable decoder against the verified service checkpoint and derives the decoder graph from the assembled files. Console receives operation IDs, dependency edges, content addresses, credit settings and the resulting flow checkpoints. The issuer's capacity refusal determines partition sizes. Each boundary carries the actual incoming edges. A changed edition, rejected flow or invalid seal blocks completion. The full test suite runs after issuance.

## Resuming

Rerun the Linux command in the same candidate checkout after a failed measurement. Receipts in `.local/qualification` bind producer code, declared inputs, compiled imports, dependency results, provider identity and output digests. The runner checks that the inputs stayed unchanged during the operation. The OpenCode client ordering test runs on every pass. Discarding the private qualification directory requires remeasurement.

A recorded result from a different build remains control evidence. Never change the identity on a measurement to make it apply to another build. Review the resulting files and test results before publishing. Qualification leaves the installed service and GitHub releases unchanged.

## Independent decoder releases

The decoder's portable program imports its own application model, flow and emission from `decoder/prism/`. These three inputs are selected by `decoder/distribution.json`. They remain bound to the measured browser program until a newly measured decoder replaces it. The assembly checks the executable digest. The native restart and logit tests derive the current service identity from the unique application root in its production receipts and check it against the numerical trial. The package commits to both identities.

## Workspace admission

The teams stage checks that the primary grant leaves room for the independently required peer before evaluating either fixture. It records the provider sample, allocator plan, actual thread assignments, graph counts and per-lease I/O. Qualification recomputes the admission decision when reusing a result and checks the independent outputs against isolated execution. A missing grant or a failed activation stops qualification.

The [allocator comparison](workspace-trial/README.md) records an example where correct numerical output and shorter elapsed times concealed lost concurrency. Replay its Console receipts with `node tools/workspace/report.mjs`. The comparison uses an experimental library in an isolated directory. The teams stage always tests the actual prepared runtime.

The [demand-sized native build](workspace-demand/README.md) stages the launcher and worker as a single change against the measured service. Its cold-start and concurrent checks use the actual packaged runtime. Keep the resulting observations separate from the released service until the full release workflow completes.
