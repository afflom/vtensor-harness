# When can Prism traverse a coefficient view once?

[Execution planner](../../src/prism/frontier.mjs) · [Paired observations](observations.json) · [Console graph receipt](receipt.json) · [Capability compilation](emission.json) · [Packaged Linux and Chromium qualification](../join/README.md)

The earlier [source experiment](../demand/README.md) found 1,089 payloads requested by both Linux workers. Those observations span whole requests. They do not say which operations could be executed together.

The new planner accepts independent demands on **one physical execution lane**. It runs in Node on Linux and in Chromium. The qualification uses native Rust and WASM SIMD128 respectively. The installed Linux service still uses separate workers and the deployed browser still has its own heap. This experiment does not connect those address spaces or change the released application.

## Admission and execution

1. The host binds an immutable lease for one verified view. It identifies the sharing scope, generation, numerical law, representation, ordered operand signature and fixed input coordinates. A null position in that signature denotes a private input of the reviewed multi-input realization. Scope and lease are capabilities owned by the host. An address alone cannot create either. Remapping or reauthorization replaces the corresponding capability.
2. The planner checks the compiled intent and each consumer's own authority. The [Console program](../capabilities.json) computes the outstanding dependencies from each predecessor and operand set. A missing edge blocks that consumer. Different private histories can satisfy their respective obligations independently.
3. The first ready submission schedules a microtask when the lane is free. Other ready submissions on the identical lease may participate. Later arrivals cannot enter an executing traversal. No queue timer, guessed overlap or target batch size enters the decision.
4. The provider quotes admissible widths in one cost unit and discloses the remaining workspace after other reservations. For exchangeable private slots on a serial lane, the minimum cost for n slots is the minimum of cost(k) plus the optimum for n − k over feasible widths k. A tie selects the smaller peak reservation. The lane rechecks available bytes and liveness after each grant. Unknown prices cannot authorize a placement. When time is the objective, the quote must cover measured costs of that realization, including scheduling and transport.
5. The provider pins the exact lease and scratch grant until the join. The executor owns private activations and disjoint output slots. It can inspect per-consumer liveness at operation boundaries. Losing the final subscriber aborts cooperative work. A synchronous block already executing cannot be preempted. The planner rechecks authority and dependencies before resolving each result and releases the pin on exceptional exits.
6. The [lowering](../../tools/frontier/lower.mjs) authenticates the existing [multi-activation kernel](../products/concurrent.rs). Only the failure destination of the private normalization changes. Preparation failures still reject the shared operand. A non-finite private result only rejects its own slot. Both hosts inject a non-finite last activation block in each consumer order and check the other output against the independent ordered reduction.

Neon High challenged cancellation ownership and the risk of mixing authorization epochs. The [negative tests](../../test/physical-frontier.test.mjs) exercise those cases, including identical bytes in distinct leases. The [101-step Console graph](../../tools/frontier/verify.mjs) binds the public fixture, 3 ready computations, 42 coefficient traversals, 48 ordered private reductions and both host observations. Console checks dependency closure. Numerical agreement comes from executing the controls on each host.

## Results

The [fixture](../concurrent-products.json) uses real routed selections and 18,923,520 bytes of verified checkpoint weights with deterministic private Q8 activations. The control grants a distinct view per demand. The candidate lends one canonical view per operand. Each host ran four paired comparisons in alternating order. Both returned identical bits for all 24,576 output rows.

| Measurement | Independent | Shared |
| --- | ---: | ---: |
| Linux mean elapsed | 69.83 ms | 61.58 ms |
| Chromium mean elapsed | 56.07 ms | 47.90 ms |
| Encoded coefficient traversals | 48 | 42 |
| Encoded bytes traversed | 21,626,880 | 18,923,520 |
| Peak private output grant per traversal | 2,048 B | 6,144 B |

The physical objective here was least encoded traversal volume. The host observations include scheduling, invocation, return transport and private output copies. Setup, fixture authentication and the independent reference occur outside the paired interval. The Linux harness uses a resident child process and Chromium uses local WASM memory. Invocation overhead differs between them. The output grant excludes resident inputs, metadata, test allocations and runtime memory. Encoded byte counters describe algorithmic visits. They do not measure disk, cache or DRAM traffic.

All four pairs favored sharing on each host in this run. Timing varied between runs. This is insufficient to promote a service or Pages release. That decision requires a common live provider, production grants and evidence from simultaneous unmodified requests, including cancellation, restart and first visible output.

## Reproduce

Run from the repository root. The receipt and negative tests need no local model.

```sh
node tools/frontier/verify.mjs prism/frontier
node --test test/physical-frontier.test.mjs test/frontier-evidence.test.mjs
```

For a new measurement set BUILD to the prepared browser build tree used by the release tests. The runner reads the existing local checkpoint. It neither downloads weights nor contacts a running service. The compile and issue commands send the public capability model or graph metadata to Prism Console. Use an empty temporary directory to preserve the published evidence.

```sh
set -eu
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
node tools/frontier/verify.mjs "$work" compile
bash tools/frontier/build.sh "$work"
node tools/frontier/measure.mjs "$work" "$BUILD" "$work/observations.json"
node tools/frontier/verify.mjs "$work" issue
cat "$work/observations.json"
```
