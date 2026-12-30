# Demand-sized native workspace

The v0.7.49 Linux candidate uses the ordinary Prism API. The native launcher and the GGML allocator change together. There is no user setting, startup probe process, prompt limit or secondary allocator.

## Contract

1. The worker prices the minimum causal graph with the GGML allocation planner. Each backend extent rounds up to the host page size. The worker sends the minimum, requested bytes and physical width over the private diagnostic channel. The parent returns a byte grant through the child's private input pipe.
2. One [reservation ledger](../../src/host/workspace.mjs) covers the primary, starting workers and running peers. Admission runs synchronously before returning credit. The host intersects available memory with every applicable cgroup limit, allowing only the existing estimate of clean inactive file pages to be displaced. Anonymous memory, shared memory, dirty pages and writeback remain charged.
3. For a starting peer the provider reserves the observed fixed footprint and minimum graph before spawning. For a live peer it prices the larger of its mapping and promised graph plus fixed and swapped obligations, subtracting pages already resident. The operating system already accounts for shared file mappings. The provider never adds reclaimable pages to host MemAvailable.
4. The next disclosed batch determines physical demand. The worker measures a graph at that width within the existing logical batch and context. If necessary the allocator searches smaller physical widths before executing. The batch iterator processes the complete sequence in order. An inadmissible minimum or an inconsistent grant fails explicitly.
5. At a shape transition the worker synchronizes the prior graph and disconnects its temporary views before releasing scratch. Model, KV and recurrent memory have separate owners. Identical admitted widths reuse the current scheduler. An idle queue barrier returns an enlarged reservation to the minimum. The host releases the worker's remaining reservation on exit. OpenTelemetry records requested, available, granted, mapped and resident bytes.

## Native activation

The [current run](active/result.json) and [Console receipt](active/receipt.json) cover cold readiness, a second worker and graph replacement. Separate regression tests exercise partially resident startup. The launcher binds each child at spawn. The ledger samples each worker before reading host headroom. For a peer with a protected minimum, its outstanding charge in bytes is

```text
extent = max(mapped, granted, minimum)
outstanding = max(startup, fixed + extent) - live
```

Before the first grant, startup covers the measured fixed footprint of a compatible worker plus its minimum graph. At the first grant the worker's actual observations replace that estimate. Resident private pages reduce the outstanding charge. Swapped obligations stay covered. The requesting worker must first unmap its prior scratch. Its own swap remains charged. Reductions notify the queue independently of completed graph events.

The new cold process observed zero bytes of raw headroom in a 2,663,305,216-byte scope near first allocation. Its estimate of available capacity was 2,341,486,592 bytes after accounting for clean inactive file pages. The 708,435,968-byte minimum was admitted. The API produced the requested structured answer in 28.08 seconds after readiness. A repeat took 31.25 milliseconds with no further model positions. The 48-position graph grew to 738,729,984 bytes and returned to its minimum. The short and long concurrent responses took 7.56 and 33.11 seconds. Both matched the isolated content and probability digests and the release reference. The concurrent samples took longer than the earlier run below. These trials establish correctness under the measured conditions. They do not establish a throughput gain.

With dependencies installed, reconstruct the verified native sources and matching pipeline client in a new directory. This checks the source identity, service guest, delivery evidence, queue notification and release promotion before use.

```sh
node tools/workspace/materialize.mjs .local/workspace-active
node .local/workspace-active/tools/agent.mjs --pipeline
```

This Linux candidate uses the same public Prism model. The existing distribution retains its own sealed inputs. Its agent checks a different application identity. Use the matching generated client when testing the candidate. A locally activated candidate can converge to a published package of the same version only when its installation digest matches the candidate marker. The normal updater still verifies all downloaded assets and refuses downgrades.

## Earlier candidate measurements

The [measurements](result.json) came from the packaged candidate. The [Prism Console receipt](receipt.json) binds the dependency graph and observations. Numerical checks run locally.

| Measurement | Result |
| --- | ---: |
| Cold trial cgroup maximum | 2,663,305,216 B |
| Simple maximum minus usage near allocation | 364,544 B |
| Host capacity sample at that boundary | 2,256,871,424 B |
| Minimum graph | 708,435,968 B |
| Graph for 48 input positions | 738,729,984 B |
| Graph after returning to generation | 708,435,968 B |
| First structured API answer | 48.68 s |
| Identical verified task reused | 61.69 ms |
| Concurrent 1-position input and 2 output tokens | 4.74 s |
| Concurrent 48-position input and 5 output tokens | 19.94 s |

The API returned the requested JSON value on the first call. Replay used zero additional positions. Both concurrent deliveries matched the complete isolated score and content digests and the earlier release's recorded outputs. The memory observations are samples near allocation. Timing excludes checkpoint verification and service startup. Host load and file cache state differ between trials. These measurements establish admission and correctness for the tested demands. They do not establish full-context performance, sustained throughput, or browser and embedded behavior.

## Reproduction

Run the read-only evidence replay from the repository root.

```sh
node tools/workspace/verify.mjs
node --test test/workspace-demand.test.mjs
```

From a prepared Linux checkout with the pinned source archive, vTensor provider, Node license, installed dependencies and local model, build and check the next native package in new directories.

```sh
bash tools/workspace/build.sh .local/workspace-build
bash tools/workspace/verify.sh .local/workspace-build .local/workspace-check
```

The staging step applies the [native changes](../../native/workspace/demand.diff) and [launcher changes](../../native/workspace/launcher.diff) to a copy of the measured service tree. It binds those inputs to a fresh model and obtains Console validation, compiled WASM, replay vectors and the flow receipt. Compilation uses the existing host and package scripts. The tests run private services under previously measured worker envelopes. Check the reported `underPressure` result. A host with enough uncharged space can pass numerical checks without reproducing the cold-start condition.

The browser, decoder and ordinary release channel remain on the published v0.7.48 contract pending cross-target qualification.
