# Numerical state across provider lifetimes

## Which state can be shared?

The [graph executor](../src/prism/transition.mjs) derives a causal address from the admitted binding, the absolute position, the ordered inputs and the parent at each stage. The binding includes the numerical contract and the addressed weights. A caller cannot turn an old handle into a new one by copying its fields.

A separate equivalence address covers the binding, position and **all** successor slots declared by the graph. For example, two paths through sliding attention can eventually have identical visible keys and values while carrying different parent addresses. Only after matching the complete state may the next identical input share numerical work. The executor derives new provenance for that path, including the ordered expert routes. A matching generated token alone carries no such permission.

The [state encoder](../src/prism/continuation.mjs) stores typed little-endian payloads and ordered, content-addressed records. KV tree nodes, recurrent buffers, pooled indices and token histories are ordinary graph dependencies. Shared immutable branches retain their addresses. The output is bound separately so callers can retrieve a prediction without treating it as sufficient future state. Iterative traversal supports linked histories without recursion proportional to context.

The application supplies an independently trusted root, a private store lease, revocation signal, authorization checks and a numerical payload grant. A graph probe cannot authorize a verified session. `retain` publishes the root after its dependencies. `restore` checks exact bytes on ingress, reconstructs the successor slots, verifies causal keys and rechecks authority. A live repeat under the same grant can return the previous handle. Distinct roots admitted by the same store lease can [borrow verified typed extents](state-payloads.md) while a live owner retains the bytes. `resolve` compares submitted schedules for an addressed result using actual dependency joins, resource queues and peak reservations. It rejects ineligible choices before selection and does not try another implementation after a failed winner. The host supplies these measurements. This does not yet infer every placement across all providers.

The cross-process [trial](restart.json) uses a private temporary [directory](../tools/checkpoint-directory.mjs). A supervisor authenticates the model and checks the architecture report once. The first worker exits after the prompt. Each new worker receives duplicate read-only descriptors, the approved root and the model layout. It checks the layout against the admitted operand digest and parameters before opening the executable. It must reproduce both greedy continuations, their full vocabulary score digests and their causal keys without evaluating any prefix position. Restoring a root reads stored state even when weight-read and projection counts are zero.

### Checkpoint authority across worker exits

The [supervisor](../tools/trunk-reader.mjs) retains the original read-only file descriptions and compares device, inode, size, change time and modification time against the authenticated snapshots. The worker checks the inherited descriptors and the supervisor checks the source again before accepting any result. A changed file, omitted descriptor, wrong slot, unknown source or changed layout prevents admission. The [grant test](../test/checkpoint-lease.test.mjs) exercises those refusals.

This is a same-host process experiment under a trusted parent. Metadata alone cannot authenticate arbitrary files. The parent must retain its original open descriptions, and the host must enforce the expected file and metadata semantics. Losing the parent requires fresh source authentication. Neither filenames nor serialized descriptor numbers grant access to production state.

### Incremental publication

A successful restore seeds the writer's weak index with verified references under the same immutable store grant. Reconfirming that root checks authority and returns its existing receipt without walking the payload again. A changed successor can link unchanged branches directly. Publication to another backing store still requires establishing those extents there. Revoked offers are excluded before comparing schedules. A failed flush cannot publish new entries into the live index.

The trial creates a new process for each continuation input. Each process compares its complete vocabulary score digest and successor address to the uninterrupted execution. Source authentication, restoration and the new input are timed separately. Changed recurrent matrices still require new storage. Persisting every token can be expensive.

### Browser file contract

The [exclusive file adapter](../src/prism/extent-file.mjs) accepts a synchronous handle from a dedicated worker. Each record stores a UOR address, a little-endian unsigned length and its payload. Opening the file reads headers. Resolving a root checks each requested payload. The caller owns the root and authority separately. Closing the file revokes the corresponding live grant. Corrupt or truncated records fail admission. The file is append-only and has no compaction policy.

[The native file trial](extent-restart.json) reopens the same file format and [evaluator](../tools/extent-evaluation.mjs) at every position. Run `node tools/extent-native.mjs "$LAYER_WEIGHTS"`. It checks all observed Qwen recurrent layer activations. It verifies numerical restoration before loading weights. Each new layer evaluation still loads its authenticated fixture.

Run `npm run restart:browser -- "$WLLAMA" "$LAYER_WEIGHTS"` with the authenticated decoder fixture to exercise [the worker](../tools/extent-worker.mjs) in an isolated Chromium profile. It reloads the page between positions, opens the origin-private file, restores before loading the next set of weights and checks individual activations. This is a recurrent-layer probe, separate from Pages chat storage and model discovery.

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
