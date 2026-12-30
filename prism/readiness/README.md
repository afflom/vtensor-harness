# Model-derived readiness in the Linux provider

[RC 8](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.8) changes the host scheduler and keeps the verified [RC 7](../ordering/) vTensor binary. The [build](../../tools/readiness/operand.mjs) verifies the parent executable, sealed bundle, manifest and numerical library before extraction. The storage equivalence measurements are inherited with that identical library. The delivery, allocation and restart checks run against the new package.

## What can be established before input

The admitted model, graph configuration and ordered backend types determine a minimum causal execution layout. The [host](../../native/readiness/host.diff) asks the actual model graph builder and GGML allocator for that layout during context initialization. No synthetic tokens, tool lists, generated content or persistent sequence state are involved. The host drops measurement hash keys and retains allocation descriptors and buffer geometry. Changing the graph configuration invalidates this plan.

The provider binds the measured layout to a workspace grant. The [launcher](../../native/readiness/provider.diff) requires a matching layout receipt before readiness. A new worker prepares its own context. No physical pointer or scratch contents are shared across processes.

| Dependency | Resolution |
|---|---|
| Minimum causal graph | Established during activation and reusable across changes of input width |
| Wider input | Measured from the actual positions and output geometry. The selected plan transfers its offsets to the allocator |
| Available physical workspace | Priced again for every new lease, including return to the minimum graph |
| Changed topology or views at execution | The executing allocator owns mutable descriptors independently of the retained template |
| Tokens, activation values, selected experts, KV and recurrent state | Resolved through the causal request and authorized prefix contracts |

The model gives the structure of valid inputs. It cannot supply the user's particular token sequence. The measured layout is a reservation plan. Actual inference still constructs graphs for concrete views and computes fresh activations. Prompt-dependent plans are scoped to the admission transaction. Repeated positions at an unchanged width retain the existing scheduler.

## Observation

OpenTelemetry records `vtensor.layout.count` by compilation and reuse, `vtensor.layout.duration` in seconds, `vtensor.layout.width` in positions and `layout.descriptors` under the provider memory gauge. Descriptor payload excludes allocator metadata and scratch mappings. Planning duration includes the grant handshake and physical binding. It overlaps request latency and should not be added to it.

The [independent check](../../tools/readiness/check.cpp) destroys the measurement context and scheduler before binding to fresh schedulers. It checks the output and the actual buffer size for repeated template use and ownership transfer. [Measured widths](layouts.json) come from the admitted architecture and prior requests.

## Full-model qualification

The [production trace](result.json) recorded two workers. Each measured the minimum layout once at activation. Each retained 1,861,344 bytes of node and leaf descriptors. Activation planning took 34.72 and 45.52 ms. Both wider prompt transitions reused the minimum and built one actual 48-position plan apiece. Both returns to generation recorded zero layout compilations. Those returns still took 108.74 and 115.72 ms including synchronization with the parent and binding. No claim is made that those costs have been eliminated.

| Request after readiness | RC 7 | RC 8 |
|---|---:|---:|
| Structured answer under the 2,663,305,216-byte limit | 28.40 s | 27.13 s |
| Isolated 48-position request | 12.70 s | 21.65 s |
| Concurrent 48-position request | 19.19 s | 21.37 s |
| Isolated one-position request | 1.49 s | 3.04 s |
| Concurrent one-position request | 4.56 s | 5.49 s |

The two releases were measured at different times under changing system load. These trials show mixed end-to-end performance. The trace establishes avoided layout construction, not a general improvement in generation throughput. The [continuation test](probe.json) reused nine positions and evaluated one after reopening in 0.75 s. Numerical outcomes matched independent evaluation of all ten positions in 3.74 s. [Console evidence](equivalence.json) links the prior release, activation, fresh leases, independent bindings, delivery and continuation.

## Reproduction

Use the Linux release build prerequisites and a verified RC 7 executable. The build and qualification contact Prism Console to issue new receipts. Use empty destination paths.

```sh
bash tools/readiness/build.sh "$tree" "$rc7"
bash tools/readiness/qualify.sh "$tree" "$evidence"
```

The following commands check the published records and reconstruct the admitted sources without contacting Console.

```sh
node tools/readiness/verify.mjs prism/readiness
node tools/readiness/materialize.mjs "$destination"
```
