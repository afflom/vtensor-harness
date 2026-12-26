# Harness cost model

The [12-facet graph](harness-model.json) is the source of the local admission policy. Prism MCP validated the graph and emitted the WASM program and [receipt](emission.json). The [checkpoint](flow.json) binds its three steps to the model and module addresses. The host checks those addresses before it runs the module. No prompt, model file, or API key is needed by the compiler.

This is a policy developed for this harness. It draws on the distinction between a value and a view in [UOR Reader, chapter 18](https://afflom.github.io/uor-reader/chapters/18/), the idempotent put in [holowhat's OPFS KappaStore](https://github.com/afflom/holowhat/blob/7df10ebb2cb7b7191e845ac1f90a1c30577ccd7a/crates/holospaces-web/src/opfs_store.rs), and [vRAM's separate accounting for backing charge and work](https://github.com/afflom/vRAM/blob/f3a121d091a827fc9e0d6b6cae25d840847ce90d/device/OPTIMIZER.md).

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
2. Pass that returned model, including its freshly derived κ, to `prism_compile` with `compile_wasm`. Check the receipt's source and output addresses. Run `prism_run_app` with the same model for the accepted and refused vectors in `emission.json`. Keep the validation, compilation and sandbox results. Omit the duplicated model and the redundant `bodyBase64` copy.
3. Use `prism_flow_run` with `create`, initial credits from the graph, and the ordered step IDs, payload addresses and dependencies in `flow.json`. Bind admission to the new graph κ and transfer and computation to the new executable κ. Use `prism_flow_verify` on the returned flow run. Save the checkpoint and verification together.
4. Run `node test/prism.test.mjs`, rebuild Pages, and run `npm test`. The runtime [binding](../src/prism/admission.mjs) checks identity and replays both sandbox decisions. Change the source graph and re-emit if a decision needs to change.

## Execution boundary

The guest controls admission and ordering. The portable bridge performs vTensor region checks and vRAM scheduling. The browser still runs the llama.cpp CPU graph and allocates resident weights. A content address cannot release a buffer still owned by that graph. Loading a larger-than-memory model requires its compute backend to request active tensor views on demand. The native Linux launcher uses the separate vTensor GGML backend. Neither a successful benchmark nor an MCP emission receipt establishes successful 35B inference.
