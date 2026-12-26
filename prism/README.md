# Harness contracts and cost model

The [12-facet graph](harness-model.json) is the source of the local admission policy. Prism MCP validated the graph and emitted the WASM program and [receipt](emission.json). The [checkpoint](flow.json) binds its three steps to the model and module addresses. The host checks those addresses before it runs the module. No prompt, model file, or API key is needed by the compiler.

This is a policy developed for this harness. It draws on the distinction between a value and a view in [UOR Reader, chapter 18](https://afflom.github.io/uor-reader/chapters/18/), the idempotent put in [holowhat's OPFS KappaStore](https://github.com/afflom/holowhat/blob/7df10ebb2cb7b7191e845ac1f90a1c30577ccd7a/crates/holospaces-web/src/opfs_store.rs), and [vRAM's separate accounting for backing charge and work](https://github.com/afflom/vRAM/blob/f3a121d091a827fc9e0d6b6cae25d840847ce90d/device/OPTIMIZER.md).

## Browser contract

Prism MCP validates a fixed set of twelve top-level facets. The browser is a named interface in `facets.api.browser` with its own UOR URI, operations, limits and ordered contract list. Each entry assigns observations to one facet. Its `all` checks apply to every operation and its `on` checks apply only to the named operation. An entry with no applicable checks imposes no restriction for that operation. Adding a required observation without an adapter blocks that operation.

| Facet | Evidence used by this harness |
| --- | --- |
| Human stakeholder | A connected status region and an explicit request for downloads and imports |
| Machine stakeholder | WASM support, the vTensor bridge ABI, async weight reads and content-addressed weights |
| Concerns | Ring bounds, worker plan, optional payload and staging ceiling, context size |
| Threats | Remote source policy, local blob, cached source identity, idle ring and ingest policy |
| OPL | Closed object and process links, including the admission link to the browser |
| UML | Every state and event pair compared with the guest, including illegal transitions |
| Authorization | CPU-only loading, local inference and opt-in telemetry export |
| Aesthetics | Supported canvas colors and live status announcements |
| Desired state | OpenTelemetry signals, thread support and benchmark index availability |
| Health | Verified flow dependencies, staging credit and completed weight delivery |
| API | Secure context, a dedicated worker, OPFS access and operation-specific browser capabilities |
| Standards profile | MCP catalog closure, referenced standards and portable WASM emission |

The [binding](../src/prism/admission.mjs) verifies the model and guest, checks the flow and replays the MCP vectors. The [browser adapter](../src/prism/browser.mjs) measures capabilities and checks the proposed operation. A short-lived worker opens the storage root and checks sync access support without writing model data. The Pages build extracts feature probes from the pinned wllama source and checks its RPC limit against the graph.

The [facet evaluator](../src/prism/facets.mjs) sets a bit for each satisfied contract in list order. Missing evidence and non-boolean values fail the check. The guest reserves the negative selector in `health.facetAdmission` for these decisions. It accepts only the complete mask. Normal cost calls use nonnegative credits. OTel records the mask, outcome and unmet check names. The mask records this adapter's observations. It cannot certify a browser implementation, WCAG conformance or future allocations.

Run `npm run prism:check` before publishing. It tests every mask, removes each required observation in turn and checks deliberately damaged receipts. The [Pages overlay](../pages/overlay.sh) runs it before bundling. Use `npm test` after staging to check the published guest and checkpoint against the source artifacts.

### Context evidence

`desiredState.execution.context` binds the model-defined context, one chat sequence, no shifting, the JSPI runtime and refusal on failure. A zero context argument asks llama.cpp for the model window. The planner obtains an independent reference from the architecture-specific GGUF field. The `activate` contract requires loaded weights, a matching slot, a matching trained context, actual batch sizes and the load observations. Generation rechecks the live slot. Overflows stay visible and there is no implicit history compaction. The browser reports model capacity separately from the live KV allocation.

## Addresses and costs

For an immutable byte string the address is the Prism BLAKE3 κ. For a structured record the input is the UTF-8 encoding of Prism canonical JSON. The same bytes can have several placements. Each placement is a way to resolve the address.

| Dimension | Charged quantity | Reuse and bounds |
| --- | --- | --- |
| Storage | Ring payload capacity at admission. The OPFS benchmark counts newly appended payload bytes, including KV pages. | An already indexed κ avoids a second write. Chat retains locations in the existing GGUF cache, with one live index per load. |
| Transport | Actual frame byte length. The benchmark measures worker payloads, including coalesced gaps and excluding control messages. | For an existing κ the client sends a lookup and skips the ingest payload. The inference worker validates the payload and a separate view address bound to name, offset and request length. |
| Computation | One sampled row per projection step. Browser generation reserves output tokens, with observed usage recorded when available. | The deterministic projection key includes the graph, kernel, input κ and extent. Cached results cost zero additional projection steps within the run. Chat rejects a duplicate concurrent request, and keeps the request identity local. |

The graph's κ program returns the unspent balance for one dimension or a refusal when the request exceeds available credit. Dimensions are independent. Bytes, projection work, and output tokens have different units. The host rejects fractional, negative or out-of-range values before the signed 32-bit guest call. Individual admissions are bounded, while the total model can exceed 4 GiB.

The verified checkpoint supplies an additional ceiling on the AIMD window. The guest's UML transition table enforces admission, transfer, computation, and release order. The stored checkpoint is the initial dependency graph. It does not attest that any given user session completed.

## Reproduce the guest through Prism MCP

Use [Prism MCP](https://prism.uor.foundation/mcp) for model edits and emission. The checked-in guest lets the browser work offline.

1. Read `uor://uor/context/agent-operating-context` and `uor://uor/adrs`. Use `prism_model_graph` with `validate_completeness` on the edited model, omitting its old `modelKappa`. Require a complete, semantically valid result without contradictions. Save the returned `prismModel` as `harness-model.json`.
2. Pass that returned model, including its freshly derived κ, to `prism_compile` with `compile_wasm`. Check the receipt's source and output addresses. Run `prism_run_app` with the same model for both credit cases, the full facet mask and every single-bit omission. Use the state, event name and inputs from the existing vectors in `emission.json`. The event name is the key of `umlEventIndex` for the recorded event number. Keep the validation, compilation and sandbox results. Omit the duplicated model and the redundant `bodyBase64` copy.
3. Use `prism_flow_run` with `create`, initial credits from the graph, and the ordered step IDs, payload addresses and dependencies in `flow.json`. Bind admission to the new graph κ and transfer and computation to the new executable κ. Use `prism_flow_verify` on the returned flow run. Save the checkpoint and verification together.
4. Run `npm run prism:check`, rebuild Pages, and run `npm test`. The runtime [binding](../src/prism/admission.mjs) checks identity and replays the cost and mask decisions. Change the source graph and re-emit if a decision needs to change.

## Execution boundary

The graph declares the indexed CPU profile, admitted GGML operations, tensor name patterns, buffer identity, runtime capabilities and the one-page workspace rule in `desiredState.execution.paging`. The [header planner](../src/prism/paging.mjs) measures extents from the actual files. Before switching models, the browser checks the plan against the runtime, ring and optional resident budget. Each on-demand read has storage and transfer bounds and a role-specific view address. The worker recomputes both addresses. The graph's local compute grant remains denominated in output tokens.

The [CPU runtime](../pages/paging.patch) keeps dense weights resident. It reads selected expert matrices and per-layer embedding rows through the vRAM and vTensor ring. Inference math runs in GGML. The JSPI build has no WebGPU backend. The browser has one CPU runtime. A missing capability, invalid graph, slot mismatch or failed allocation ends admission or execution. The native Linux launcher uses the vTensor GGML backend. Neither the model receipt nor the mask certifies memory availability or model quality.
