# Harness contracts and cost model

The [12-facet graph](harness-model.json) is the source of the local admission policy. Prism MCP validated the graph and emitted the WASM program and [receipt](emission.json). The [checkpoint](flow.json) binds its three steps to the model and module addresses. The host checks those addresses before it runs the module. No prompt, model file, or API key is needed by the compiler.

This is a policy developed for this harness. It draws on the distinction between a value and a view in [UOR Reader, chapter 18](https://afflom.github.io/uor-reader/chapters/18/), the idempotent put in [holowhat's OPFS KappaStore](https://github.com/afflom/holowhat/blob/7df10ebb2cb7b7191e845ac1f90a1c30577ccd7a/crates/holospaces-web/src/opfs_store.rs), and [vRAM's separate accounting for backing charge and work](https://github.com/afflom/vRAM/blob/f3a121d091a827fc9e0d6b6cae25d840847ce90d/device/OPTIMIZER.md).

## Computation across restarts

The [continuation contract](restart.md) separates causal history, interchangeable successor state, the physical encoding and the lease authorizing consumption. The [API handoff](handoff.json), [worker comparison](worker-restart.json) and [addressed graph restart](restart.json) exercise different boundaries. Model startup and state recovery are reported separately.

## Decoder transitions

The [Qwen text graph](trunk.md) binds embedding, conditional computation, all main layers and vocabulary readout. It has a separate receipt for greedy selection. The [encoded contraction profile](trunk.md#encoded-activation-contract) derives distinct execution obligations for activation encoding. [Cross-profile observations](trunk-native.json) preserve disagreements with the packaged implementation.

The [Muse text graph](muse/README.md#complete-text-comparison) exercises the same provider with dense BF16 operands, sliding and full attention, persistent KV state and an independent vocabulary projection. The [row placement rules](decoder.md#execution-and-storage) allow the checkpoint to exceed the WASM address range.

The [decoder comparison](decoder.md) records real Qwen and Muse layer operands, a shared row implementation and byte comparisons against independent continuation traces. The [production flow](production-flow.json) binds these artifacts, [representation counters](decoder-residency.json) and the [text adapter](../src/prism/text.mjs) to the application.

## Routed transformations

[One parameterized expression](transform.md) supplies the ordered weight ports and shared input dependencies. The application binds its canonical identity independently of the checkpoint root. `npm run prism:check` checks the signed alphabet and symbolic shape equations. Staging also checks the exact worker string inside the JavaScript chunk. The production flow joins those checks to the matching WASM, Linux executable, numerical evidence and context trial.

## Browser contract

Prism MCP validates a fixed set of twelve top-level facets. The browser is a named interface in `facets.api.browser` with its own UOR URI, operations, limits and named contracts. Each entry assigns observations to one facet. Its `all` checks apply to every operation and its `on` checks apply only to the named operation. An entry with no applicable checks imposes no restriction for that operation. Adding a required observation without an adapter blocks that operation.

| Facet | Evidence used by this harness |
| --- | --- |
| Human stakeholder | A connected status region and an explicit request for downloads and imports |
| Machine stakeholder | WASM support, the vTensor bridge ABI, async weight reads and content-addressed weights |
| Concerns | Ring bounds, worker plan, optional payload and staging ceiling, context size |
| Threats | Remote source policy, local blob, cached source identity, idle ring and ingest policy |
| OPL | Closed object and process links, including the admission link to the browser |
| UML | Every state and event pair compared with the guest, including illegal transitions |
| Authorization | Same-lane subject and operation grant, CPU-only loading, local inference and opt-in telemetry export |
| Aesthetics | Supported canvas colors and live status announcements |
| Desired state | OpenTelemetry signals, thread support and benchmark index availability |
| Health | Verified flow dependencies, staging credit and completed weight delivery |
| API | Secure context, a dedicated worker, OPFS access and operation-specific browser capabilities |
| Standards profile | MCP catalog closure, referenced standards and portable WASM emission |

The [binding](../src/prism/admission.mjs) verifies the model and guest, checks the flow and replays the MCP vectors. The [browser adapter](../src/prism/browser.mjs) measures capabilities and checks the proposed operation. A short-lived worker opens the storage root and checks sync access support without writing model data. The Pages build extracts feature probes from the pinned wllama source and checks its RPC limit against the graph.

The [facet evaluator](../src/prism/facets.mjs) uses the facet bits from the MCP SIMD manifest. Missing evidence and non-boolean values fail the check. The guest reserves the negative selector in `health.facetAdmission` for these decisions. It accepts only the complete mask. Normal cost calls use nonnegative credits. OTel records the mask, outcome and unmet check names. The mask records this adapter's observations. It cannot certify a browser implementation, WCAG conformance or future allocations.

Run `npm run prism:check` before publishing. It tests every mask, removes each required observation in turn and checks deliberately damaged receipts. The [Pages overlay](../pages/overlay.sh) runs it before bundling. Use `npm test` after staging to check the published guest and checkpoint against the source artifacts.

### SIMD128 binding

[Prism MCP](https://prism.uor.foundation/mcp) publishes `simdLoweringContract` in `get_specification`. [The snapshot](simd.json) preserves the manifest, its publisher-supplied SHA-256 field, the data-driven admission pattern, the named prism masks and the completeness observation. The harness computes its own BLAKE3 κ over this canonical projection. The [UORC v6 package](substrate.json) contains two ordered objects, that projection and the [locally built SIMD128 module](../src/substrate.rs). The graph pins their individual addresses, the package and the vTensor bridge. Only the separate portable policy guest in [emission.json](emission.json) is emitted by MCP.

The [binding](../src/prism/simd.mjs) verifies the seal and addresses before instantiating the module. Each worker owns its scratch space. The predicates operate on the following evidence.

| Manifest export | Runtime check |
| --- | --- |
| `query_substrate_lanes` | The vector geometry agrees with the manifest. Four 32-bit lanes describe one SIMD128 instruction. They impose no limit on context length, transfers or worker count. |
| `evaluate_completeness_simd` | Compute the missing facets over the reflexive transitive closure of each root. Replay the MCP control plane graph at startup. Evaluate the application separately as one prism containing its browser API. Check the resulting mask against the portable guest on each operation. |
| `evaluate_xacml_policy_simd` | Match subject and resource in the same lane of the graph's grant table. Explicit requests identify the human role for downloads and imports. The runtime uses the machine role for local operations. This check models application permissions, with no identity provider. |
| `verify_graph_delta_simd` | Require matching parent graph, positive admission, guest provenance and artifact closure together. Replay the emitted transitions and decision vectors before use. |
| `verify_kappa_simd` | Check the complete 32-byte contents of canonical BLAKE3 labels across two vector loads per address. Apply this to storage reads, worker payloads, request views and receipt identities. The underlying digest algorithms remain unchanged. |

A missing SIMD feature, corrupt package or divergent decision stops execution. Browser spans carry `prism.simd.lanes`, `prism.simd.kappa`, `prism.facet.mask` and `prism.facet.missing`. No request content is needed for these fields.

To refresh the snapshot, use one MCP specification response. Copy its version, `patterns["pat.data-driven-simd-admission"]`, `simdLoweringContract`, the prism names and facet masks from `prismSummaries`, and `dualStakeholderCompleteness` into the corresponding fields of `simd.json`. Run `npm run build:wasm`. The builder writes the UORC package and prints the `desiredState.execution.simd` binding. If its addresses change, update the model and follow the guest emission steps below. Run `npm run sweep` to refresh the local receipt.

### Context evidence

`desiredState.execution.context` binds the model-defined context, one chat sequence, no shifting, the JSPI runtime and refusal on failure. A zero context argument asks llama.cpp for the model window. The planner obtains an independent reference from the architecture-specific GGUF field. The `activate` contract requires loaded weights, a matching slot, a matching trained context, actual batch sizes and the load observations. Generation rechecks the live slot. Overflows stay visible and there is no implicit history compaction. On Linux the full virtual mapping has demand-backed pages. The browser reserves individually aligned tensor allocations before committing the new attention and index extent. The sequence’s recurrent state survives growth. The platform allocator may move a tensor, and transposed value channels require a stride adjustment.

The [live sequence contract](frontier.patch) binds the latest output row to the provider’s sole text slot. The pinned provider owns the weights, KV, recurrent state and logits. A hit requires cache consent, exact agreement through the entire token sequence and the corresponding final memory position. The slot never serializes this row or a prior answer. Before another decode, clear or reload the provider invalidates the row. A divergent prefix cannot use it.

The host reinitializes the request sampler, including history and biases, for each hit. It can generate a different token while reporting zero prefill. A strict extension retains the existing state and adds the suffix. The release check compares the result with ordinary generation from the original prompt with caching disabled. A multi-token generation advances the live state past the original prompt. This contract gives no replay credit for an older state.

## Host activation

The [JS planner](../src/prism/provider.mjs) and the [portable host interface](products/provider.rs) encode the same fields. The first three fields are the raw BLAKE3 bytes of the admitted Prism graph, ordered checkpoint and host surface. The final two fields are available workers and granted workers, each a little-endian unsigned 32-bit integer within the positive GGML thread range. Hashing that byte string gives the activation κ. The surface commits to the relevant API URI and resource plan. The graph binds program and runtime identities.

Native and browser execution grants include the activation κ in the request address and terminal receipt. The portable fixture checks the JS digest against the Rust wire format using the same Prism BLAKE3 library. It verifies payload identity before dispatch, checks the live capabilities against the activation and reports rejected operations to the host. A board must supply the address map and enforce membership for each requested view. The fixture exercises that interface on Linux.

## Row provenance and reuse

The graph binds the row source and [Atlas reference](atlas.json) separately in `execution.rowProgram`. The Atlas manifest points to a specific [LexLean source tree](https://github.com/UOR-Foundation/LexLean/tree/1a96a19cc5de88d6edaeba05fcd74376678abc74/examples/uor-atlas). The model root comes from the ordered shard identities. The program identity comes from the [shared row operations](products/rows.rs). These are distinct pieces of provenance. The numerical evidence is a comparison against independent Verdant operations and the previous provider on the same Qwen rows.

The verified grid, sign choices and odd factors define a finite set of coefficient vectors. The [shared row program](products/rows.rs) projects those vectors and the binary16 scale domain at build time. The [exhaustive check](../tools/check-basis.rs) recomputes all entries independently. The tables occupy 1.75 MiB of read-only storage, including on firmware targets. They are shared across tokens, prompts and rows. A prepared block contains only the signed coefficients, minima and scales of a validated encoded view. Its lifetime is the current set of visits to that view. Each new activation contributes to its own accumulator. Eight independent sums and their ordered fold are part of the pinned grouped affine program. They do not set a batch size. The native planner forwards row-addressable binary32 inputs to vTensor and preserves the C3 conversion instructions for BF16 and strided matrices. The [reference checks](products/reference.rs) run during the provider build and include every binary16 scale pattern.

## Addresses and costs

For an immutable byte string the address is the Prism BLAKE3 κ. For a structured record the input is the UTF-8 encoding of Prism canonical JSON. The same bytes can have several placements. Each placement is a way to resolve the address.

| Dimension | Charged quantity | Reuse and bounds |
| --- | --- | --- |
| Storage | Ring payload capacity at admission. The OPFS benchmark counts newly appended payload bytes, including KV pages. | An already indexed κ avoids a second write. Chat retains locations in the existing GGUF cache, with one live index per load. |
| Transport | Actual frame byte length. The benchmark measures worker payloads, including coalesced gaps and excluding control messages. | For an existing κ the client sends a lookup and skips the ingest payload. The inference worker validates the payload and a separate view address bound to name, offset and request length. |
| Computation | One sampled row per projection step. Both clients reserve output tokens and require usage on success. A provider-reported cached count determines uncached prefill. Missing cache observations stay unknown. | The deterministic projection key includes the graph, kernel, input κ and extent. Cached results cost zero additional projection steps within the run. Chat rejects a duplicate concurrent request, and keeps the request identity local. |

The vTensor bridge quotes each pinned projection via `vtensor_projection_work` before the debit. SIMD128 uses signed alternating coefficients on zero-extended bytes. Only the final partial vector is zero-filled in scratch memory. A projection cache hit skips computation and its debit. The benchmark checks the total against `vtensor_matrix_q8` ticks.

The graph's κ program returns the unspent balance for one dimension or a refusal when the request exceeds available credit. Dimensions are independent. Bytes, projection work, and output tokens have different units. The host rejects fractional, negative or out-of-range values before the signed 32-bit guest call. Individual admissions are bounded, while the total model can exceed 4 GiB.

The verified checkpoint supplies an additional ceiling on the AIMD window. The guest's UML transition table enforces admission, transfer, computation, and release order. The stored checkpoint is the initial dependency graph. It does not attest that any given user session completed.

## Reproduce the guest through Prism MCP

Use [Prism MCP](https://prism.uor.foundation/mcp) for model edits and emission. The checked-in guest lets the browser work offline.

1. Read `uor://uor/context/agent-operating-context` and `uor://uor/adrs`. Use `prism_model_graph` with `validate_completeness` on the edited model, omitting its old `modelKappa`. Require a complete, semantically valid result without contradictions. Save the returned `prismModel` as `harness-model.json`.
2. Pass that returned model, including its freshly derived κ, to `prism_compile` with `compile_wasm`. Check the receipt's source and output addresses. Run `prism_run_app` with the same model for both credit cases, the full facet mask and every single-bit omission. Use the state, event name and inputs from the existing vectors in `emission.json`. The event name is the key of `umlEventIndex` for the recorded event number. Keep the validation, compilation and sandbox results. Omit the duplicated model and the redundant `bodyBase64` copy.
3. Use `prism_flow_run` with `create`, initial credits from the graph, and the ordered step IDs, payload addresses and dependencies in `flow.json`. Bind admission to the new graph κ and transfer and computation to the new executable κ. Use `prism_flow_verify` on the returned flow run. Save the checkpoint and verification together.
4. Run `npm run prism:check`, rebuild Pages, and run `npm test`. The runtime [binding](../src/prism/admission.mjs) checks identity and replays the cost and mask decisions. Change the source graph and re-emit if a decision needs to change.

## Execution boundary

The graph declares the indexed CPU profile, admitted GGML operations, tensor name patterns, buffer identity, runtime capabilities and the routing-width workspace and worker residency rules in `desiredState.execution.paging`. The [header planner](../src/prism/paging.mjs) measures extents from the actual files. Before switching models, the browser checks the plan against the runtime, ring and optional resident budget. Each on-demand read has storage and transfer bounds and a role-specific view address. The worker recomputes both addresses for each incoming frame. Immutable worker hits skip the transfer and preserve the original verified view. A catalog bound by the graph identifies the expert leaves. Untyped reads across excluded ranges are refused. The graph's local compute grant remains denominated in output tokens.

The [CPU runtime](../pages/paging.patch) keeps dense weights resident. The vRAM ring delivers embedding rows. The worker resolves cataloged expert views against a single immutable tensor handle, reading missing leaves concurrently within the declared routing width. It verifies every leaf before writing the ordered gather. The [routing bridge](../pages/gather.patch) exposes GGML's actual counts. A pending matrix hit takes precedence over a consumed view, then visit counts and recency decide which verified buffers to retain. The worker reports independent leaf reads, routing batches, verification duration, materialized bytes and workspace bytes. The [Linux diagnostic](../tools/measure-fresh.mjs) separately measures OS reads and CPU usage and derives routed multiply-accumulates from the active checkpoint shapes. GGML executes the graph. The [browser activation library](../pages/activations/src/lib.rs) imports the pinned vTensor vector interpreter and calls the same Verdant binary32 evaluators used by the native provider. Both dependency locks must agree on the Verdant source. The patch set includes the activation manifest, dependency lock, source and build script. See [verification](verification.md) for the scope of the numerical checks. The JSPI build has no WebGPU backend. The browser has one CPU runtime. A missing capability, invalid graph, slot mismatch or failed allocation ends admission or execution. The native Linux launcher uses the vTensor GGML backend. Neither the model receipt nor the mask certifies memory availability or model quality.
