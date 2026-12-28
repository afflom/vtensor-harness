# Numerical state across provider lifetimes

## Which state can be shared?

The [graph executor](../src/prism/transition.mjs) derives a causal address from the admitted binding, the absolute position, the ordered inputs and the parent at each stage. The binding includes the numerical contract and the addressed weights. A caller cannot turn an old handle into a new one by copying its fields.

A separate equivalence address covers the binding, position and **all** successor slots declared by the graph. For example, two paths through sliding attention can eventually have identical visible keys and values while carrying different parent addresses. Only after matching the complete state may the next identical input share numerical work. The executor derives new provenance for that path, including the ordered expert routes. A matching generated token alone carries no such permission.

The [state encoder](../src/prism/continuation.mjs) stores typed little-endian payloads and ordered, content-addressed records. KV tree nodes, recurrent buffers, pooled indices and token histories are ordinary graph dependencies. Shared immutable branches retain their addresses. The output is bound separately so callers can retrieve a prediction without treating it as sufficient future state. Iterative traversal supports linked histories without recursion proportional to context.

The application supplies an independently trusted root, a private store lease, revocation signal, authorization checks and a numerical payload grant. A graph probe cannot authorize a verified session. `retain` publishes the root after its dependencies. `restore` checks exact bytes on ingress, reconstructs the successor slots, verifies causal keys and rechecks authority. A live repeat under the same grant can return the previous handle. `resolve` compares submitted schedules for an addressed result using actual dependency joins, resource queues and peak reservations. It rejects ineligible choices before selection and does not try another implementation after a failed winner. The host supplies these measurements. This does not yet infer every placement across all providers.

The cross-process [trial](restart.json) uses a private temporary [directory](../tools/checkpoint-directory.mjs). The first process exits after the prompt. The second independently authenticates the model, opens the compiled arithmetic provider and receives the approved address from the parent. It must reproduce both greedy continuations, their full vocabulary score digests and their causal keys without evaluating any prefix position. Restoring a root reads stored state even when weight-read and projection counts are zero.

## Native service

The [service](../src/native/handoff.mjs) uses the same authority and dependency principles at the granularity supported by its backend. A graceful systemd reload drains accepted work. A completed chat may transfer its active sequence through the private runtime directory. The receipt binds the admitted checkpoint, worker and library files, context, normalized message history, payload digest, byte length and saved position count. Application packaging alone does not change the native encoding. Different worker binaries currently require new compatibility evidence.

The replacement verifies the private scope, request prefix and payload before restoration through the private worker socket. The worker validates exact token correspondence. Restore and retention emit separate OpenTelemetry spans with positions and bytes. The service never accepts file paths or slot-management requests through its public API. See the [operational and privacy details](../README.md#continue-a-conversation-across-updates).

The [worker comparison](worker-restart.json) repeats a follow-up with and without restarting the worker. The [API trial](handoff.json) launches the packaged binary twice on the same isolated loopback port, sends SIGUSR2 to the first instance and removes the original unit directory before starting the replacement. The second instance must consume the independently stored handoff. The checks compare returned text, top score digests and counts of cached, fresh and generated positions.

## Reproduce

With the prepared wllama checkout, the compatible Node header directory, native libraries, authenticated local Qwen weights and packaged executable, run

```sh
npm run restart:check -- "$WLLAMA" "$NODE_INCLUDE"
npm run worker:check
npm run handoff:check
```

## Scope

Native slot files contain sensitive conversation data. They are a whole-sequence representation, separate from the graph's independently addressed extents. The service transfers an active sequence between compatible workers. It does not retain an archive of conversations. Abrupt termination cannot perform a graceful handoff. Browser refresh persistence, migration between numerical contracts, whole-process memory bounds, sustained full-context generation and restoration of a complete Muse checkpoint remain unverified.

## Prism evidence

The [earlier checkpoint](https://github.com/afflom/vtensor-harness/blob/v0.7.24/prism/continuity-flow.json) matched its own local address, but the Console returned `FLOW_CHECKPOINT_SEAL_MISMATCH`. Reissuing the same 19 steps through Prism [produced a verified receipt](continuity-flow.json). Only the specification version (1.55.1 to 1.55.3), checkpoint address and emission receipt changed. The admission kernel stayed at 7.9.0. This isolates the discrepancy to versioned evidence. It does not establish the server's internal reason for refusing the old seal. The flow verifies dependencies. Separate numerical checks verify restoration.
