# One execution provider for several graphs

The [comparison](shared-provider.json) admitted a Qwen recurrent decoder, the Qwen main text graph and a Muse dense decoder on one pair of WASM instances. Each sequence advanced through five positions. The [driver](../tools/shared-provider.mjs) checked the same successor identities, intermediate observations and vocabulary digests as the independent [layer](nonlinear-layers.json) and [text](semantic-trunk.json) comparisons.

## What the provider verified

The [binder](../src/prism/transform.mjs) derives an obligation from the operation, ordered indices, representation and numerical requirements. [Composition](../src/prism/transition.mjs) preserves the incidence of those obligations across repeated layers. The [admission code](../src/prism/decoder-admission.mjs) forms a set by canonical key and checks it with the [Prism capability guest](capabilities.json). Each graph binding needs independent authorization even when its arithmetic is entirely shared.

| Requirement | Distinct checks |
| --- | ---: |
| Mathematics | 57 |
| Index relationships | 38 |
| Representation | 14 |
| Execution and successor semantics | 92 |
| Authorized graph binding | 3 |
| **Total** | **204** |

The three graphs contained 4,497 occurrences of the first four kinds of requirement across their stages. Those resolved to 201 unique obligations. The three binding checks brought the total to 204. These counts describe verification work. They say nothing about how many model projections or tokens can be skipped.

The timed admission took 28.36 ms on this host. The previous local run recorded 30.38 ms. These are single observations under different host loads. The current path also resolves each graph's projection demand for the admitted provider. It included executable checks, local evidence lookup, the capability guest, opening both WASM instances and starting all three clients. The driver recorded the result with OpenTelemetry. Input authentication, graph lowering, witness preparation, source inspection and numerical execution were outside that interval. One measurement does not establish a latency improvement.

The [checkpoint trial](checkpoint-demand.md) measures the independent cost of making verified operands available. The Qwen executions in this interleaved run shared one checkpoint lease across the recurrent layer and text graph. Their 2,865 first-use checks covered 1,220,468,736 expert bytes. Muse used separately authenticated layer files.

## Identities and authority

* The mathematical binding depends on the graph, parameters, numerical contract and operand identities. Each sequence owns its causal handles.
* The shared provider address commits to the contraction profiles, generated row implementation, projection and activation bytes, and the [JavaScript dependency graph](decoder-runtime.json). A move to a different checkout preserves it. Changing an imported implementation requires new evidence. The [builder](../tools/decoder-runtime.mjs) hashes package-relative source files. JSON data artifacts have their own graph, numerical and release bindings.
* The authority address covers the exact set of bindings, obligation keys, executable provider and accepted receipt for each key. Receipt lookup is linear in the offered evidence. The application supplies the verifier, the authenticated readers and their revocation signal independently of the provider.

The comparison uses pinned numerical reports as local evidence for their recorded inputs. It also checks the outputs after execution. It is a conformance experiment. It grants no permission to serve a checkpoint. A comparison checkpoint and an authorized session can have identical mathematical state and different restoration authority. The [isolation test](../test/decoder-admission.test.mjs) checks this directly.

## Lifetimes across independent requests

The [continuous inference adapter](../src/prism/inference.mjs) keeps this family open across independently authorized streams. The interleaved workload uses that adapter for all three graphs. Each stream owns its causal frontier and releases the predecessor after the next state is ready. The [separate prompt trials](inference.md) measure different prompt orders and eviction in a single projection memory.

## Using the shared interface

Pass the original bound graph objects to `executionFamily(graphs)`. The returned family exposes `requirements`, `bindings`, the canonical `subject`, and `describe(module, activation)` for the implementation address. Each offer contains the executable bytes, provider address, byte capacity and evidence pairs of `requirement` and `receipt`. Verification must accept each pair for that provider.

* `family.session(offer, verify, signal)` admits the specified realization.
* `family.select(offers, verify, price, signal)` asks the authority to price eligible realizations. The supplied schedule must cover the work being compared. Prism evaluates joins, resource competition and live reservations. The winner must fit its grant. A failed winner stops admission. A missing schedule earns no rank. The paired scheduling test uses illustrative prices. The checkpoint comparison has only one admitted implementation.
* `family.compare(offer, verify, signal)` runs under comparison authority only.

Start a client with `host.start(graph, observer, signal)`. Releasing a handle retires its unshared state. Closing a client leaves the other clients and reusable weights live. Aborting the host signal tears down all clients. A nested call cannot overwrite another client's active workspace. Computations are synchronous and interleaved. The trial does not establish simultaneous kernel execution or cross-user sharing.

## Reproduction

Run `node tools/decoder-runtime.mjs` and compare its output with `prism/decoder-runtime.json` before issuing executable evidence. Run `node --test test/decoder-admission.test.mjs test/shared-provider.test.mjs test/mixed-restart.test.mjs` to check admission, quote ordering, isolation, release, and runtime identity. The [interleaved workload](encoded-contractions.md#three-sequences-on-one-provider) needs the authenticated model sources. See [numerical continuity](numerical-continuity.md) for independent activation and restart checks.
