# Prism computational runtime

The [application graph](harness-model.json) supplies the application contract. The runtime computes identities and admits work without deciding eligibility from a model name, architecture or host label.

## What runs today

| Component | Evidence and scope |
| --- | --- |
| [Intent](../src/prism/intent.mjs) | Walk reachable dependencies from the requested outputs. Order operands, merge equivalent nodes and reject missing or cyclic dependencies. |
| [Capability guest](capabilities.json) | Evaluate required operations absent from the intersection of executable and authorized operations. One Console word is a transport unit. The graph may span as many words as needed. |
| [Placement pricing](../src/prism/schedule.mjs) | Calculate readiness from dependencies, resource lanes and their observed availability. Include verification and reclamation in the disclosed schedule. |
| [Numerical settlement](../src/prism/numerical.mjs) | Check capacity, execution provenance, numerical evidence and predecessor state. Retain verified results under provider-local leases. |
| [Answer settlement](../src/prism/fulfillment.mjs) | Keep a candidate provisional until generation ends and the declared verifier succeeds. |
| [Checkpoint binding](../src/prism/qwen.mjs) | Supply the application identity, checkpoint, chat policy and tensor layout. Linux and Chromium execute Qwen through vTensor. |

The [generation graph](harness-model.json) is a projection of the computation onto capability requirements. It describes the families of operations needed by Qwen. It does not flatten the full sequence of layers into thirteen numerical calls. Gate and up consume the same route and different weight coordinates. Down depends on their activation. The resolver checks the graph for each authorized generation binding and reuses the decision across requests. Real operator dispatch, dynamic shapes, recurrence and numerical execution remain in the admitted vTensor backend. Both hosts reject a missing requirement. Embedded arithmetic evidence and Console component evidence do not authorize a chat endpoint.

The [checkpoint importer](../tools/import-layout.mjs) interprets GGUF tensor conventions. Run `node tools/import-layout.mjs BUILD | cmp - prism/tensor-layout.json` against the admitted shards to reproduce the layout. The [layout](tensor-layout.json) records each indexed tensor, rank and projection position. Runtime page planning resolves names by exact lookup, checks physical extents and derives concurrency from declared live widths. Checkpoint identity and capacity checks still apply. Changing a model requires a new application binding, validated implementation and evidence.

## Identity and authority

A computational node is keyed by operation, numerical semantics, ordered input addresses and causal predecessor. Local graph names and provider names do not enter that key. A change in scale, sign convention, ordering or arithmetic must be represented in the operands or semantics. Similar prose answers and successful test results confer no right to substitute model states. Placement separately binds the provider, representation, physical grant and plan. A numerical receipt binds the observed result, predecessor, successor and measured costs. The request stream still uses provider-specific replay protection.

[Capability tests](../test/intent.test.mjs) exercise 16,384 combinations, a 97-operation chain, dense and routed closures, removal of each generation capability, duplicate dependencies and an additional local numerical codec. The guest was validated and executed with Prism Console. The larger combinatorial sweep runs that emitted guest locally. No tensor or prompt is sent to Console by inference.

## Console evidence

The repository contains independently compiled models. The capability guest (`1c5eca90…`, 592 bytes) and the combined join and settlement guest (`fcc83892…`, 740 bytes) each carry their own source, validation and execution records. The latter implements both the maximum operation and the lifecycle relation. The tests replay 20 Console witnesses and check all 90 local state and event combinations. Of these, 19 permit a transition and 71 refuse one. This verifies the declared relation. Establishing that a particular answer satisfies a user's request also requires evidence from the applicable verifier.

## What can survive a new activation

| Dependency | What can be reused | What invalidates the use |
| --- | --- | --- |
| Model | Verified checkpoint coordinates and immutable slice proofs | Changed source generation or failed identity check |
| Executable | Exact signed ranks, group factors, scales and ordered row boundaries | Missing physical grant, revoked authorization or changed content, geometry, basis or program |
| Activation | Integer products for exactly the same operand and signed basis | Changed operand or position mapping. The scale also participates in the ordered floating-point result. |
| Sequence | Verified causal predecessor and its reachable state | Divergent predecessor, cancellation before commit or loss of required state |
| Task | Settled result under the original request and verifier contract | Changed inputs, authority, contract or failed receipt verification |

Retiring a physical view can leave its mathematical identity valid. A new use still needs an admitted backing representation. A different input can consume the same weight view while requiring fresh products and its own causal successor.

The [portable executable view](products/continuity.rs) publishes signed coordinates during the first ordered contraction. It borrows only the provider's rank storage after publication. Each subsequent activation must present the exact view and current authority. The [measured experiment](acceptance.md#executable-weight-lifetimes) exercises that path in native AVX2 and Chromium SIMD128, with a no_std cross-build for Thumb. The [routed transformation](transform.md) now binds GGUF operands in the browser release. Its worker can publish a signed representation during evaluation and consume it under a later selection. The release records the actual dispatch counters separately from this experiment.

## Pricing an outcome

A quote provides resource availability in microseconds relative to a common origin, tasks in the proposed resource order, durations, required lanes, predecessor IDs, transported bytes and reservation lifetimes. Bind each computation to exactly one task by its address. Include a verification node when the requested outcome requires verification. Disclose alternative orderings as separate plans. Content equivalence alone says nothing about execution duration.

For each task, the [join guest](fulfillment.json) takes the maximum of every predecessor finish and every required lane's availability. The finish is that time plus its measured duration. Independent tasks may overlap. Tasks using the same lane serialize. Occupancy spans run from the start of the acquiring task to the end of the releasing task. The runtime measures peak live bytes independently of total bytes transported. Equal elapsed times prefer the smaller live footprint.

| Test schedule | Work (µs) | Finish (µs) |
| --- | ---: | ---: |
| Independent read and compute | 19 | 11 |
| Shorter work on a shared lane | 14 | 14 |
| Original work on a shared lane | 19 | 19 |

These are deterministic scheduling tests. The resolver compares disclosed plans. Predicting contention, selecting undisclosed lane orders and learning bandwidth require additional host observations. Native and browser kernels still use their local measured dispatch and residency decisions. The resolver does not extrapolate these example costs into device timings.

## Answer evidence

An explicit `response_format` of `{"type":"json_object"}` is carried through agent, API, and backend. The verifier tracks object boundaries across frames, including escaped quotes and nested objects. It checks complete JSON syntax and requires a normal stop. A candidate followed by additional content returns to streaming. A valid prefix never shortens the output budget. Malformed or truncated objects cannot settle or enter agent replay. Consumers should regard streamed deltas as provisional.

For ordinary text, tool calls and formats without a registered verifier, completion establishes delivery only. Neither an answer's factual correctness nor conformance to an arbitrary JSON schema follows from a completed stream. Code correctness needs an independently authorized test. No generated code is executed by the output verifier.

The [lifecycle suite](../test/fulfillment.test.mjs) checks every state/event pair, split boundaries, invalidation, refusal and reacquisition. OpenTelemetry records the obligation scope, terminal state, candidate reopen count and verification duration. It omits prompts and generated text. Durations stay out of deterministic replay identities. Existing telemetry records computation avoided on verified replay. Model selection by task outcomes, learned repair, collaboration and full inference in Console are not demonstrated by these tests.
