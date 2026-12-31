# One operand readiness program

[The equations](equations.json) define six relations over ordered uses and
immutable physical views. [The compiler](compile.mjs) specializes them once
for a bound graph. It emits a content-addressed manifest and one Rust
`no_std` program. Linux, firmware and WebAssembly compile the same expressions.
The WASM adapter only moves bit vectors across the ABI.

| Output | Meaning |
| --- | --- |
| eligible | This occurrence has permission and all its dependency evidence. |
| readable | This use remains eligible and its exact view is verified. |
| acquire | A readable occurrence has no outstanding pin. |
| demanded | At least one use of this view is eligible. |
| pinned | At least one outstanding read still owns a physical reference, including after cancellation. |
| prepare | An eligible use needs an unpublished view and no outstanding read pins it. |

## Binding

Pass an array of reads to `compile(reads)`. Each read supplies
`{consumer, port, operand, representation, authority, lease, access, requires}`.
Use Prism κ addresses for the invocation-specific consumer, exact logical
operand coordinate, numerical representation, authority and physical lease
generation. The port is the ordered source index. Set access to `immutable`.
Supply the exact proof addresses in `requires`. An empty list still needs an
individual permission. Two ports can share a view and keep independent
permissions and pins. A changed lease, authority, coordinate or representation
creates a separate view.

[The decoder binding](decoder.mjs) consumes the released SSA plans, admitted
decoder and existing readiness analysis. Its callback supplies
`{invocation, operand, representation, authority, lease}` for each use.
The returned coordinates link predicates to evidence bits. The caller must
verify the actual bindings and the correspondence of the plans to the model.

The provider supplies a complete, coherent snapshot. Set a use's `permit`
only for a live authorized demand. Set the view's `verified` only after
publication and verification. Preserve every `held` bit until that physical
read drains. A missing pin in an incomplete snapshot would be unsafe.
Serialize the check and acquisition against lease changes. Deduplicate
in-flight preparations and arbitrate capacity in the provider. Neither a
digest nor a decision bit can grant a physical lease or authorize eviction.

## Using the harness

The [provider adapter](../../src/prism/obligations.mjs) connects the generated
decisions to the existing execution frontier. A [worked example](../../test/obligations.test.mjs)
uses the recorded concurrent route and checks cancellation during a shared read.

1. At admission call `frontierRead(invocation, step, view, grant)` for each
   occurrence. Use the provider's invocation address, immutable view with
   `lease` and `access`, and the live grant with its authority address in
   `key`. The adapter checks the original ordered operands and predecessor.
2. Pass these reads to [buildObligations](../../tools/build-obligations.mjs)
   or serialize them as a JSON array and run the build command below.
   Record the returned addresses through the trusted build pipeline.
3. Load `operandFrontier(record, bytes, expectedWasmKappa, host)`. Supply
   the standard execution frontier callbacks plus `invocation(request)`
   and `snapshot()`. Return a frozen array of provider-established fact
   addresses and replace it on every evidence change. The adapter tracks
   holds during execution. The provider still owns transport and leases.
4. Read `frontier.inspect()` to identify preparation demand. After publication
   call `frontier.submit(request)` for each authorized use. The existing
   arbiter still checks grants, physical liveness, ordering and capacity.

The build requires Node, installed project dependencies, Rust and the
`wasm32-unknown-unknown` target. It creates a new directory with
`graph.rs`, `graph.wasm` and `graph.json`. Keep private bindings out of
public artifacts.

```sh
node tools/build-obligations.mjs reads.json .local/obligations
node --test test/obligations.test.mjs test/physical-frontier.test.mjs
```

## Host ABI

Write the returned `program` as `graph.rs` in a build directory and retain
`key` and `manifest` with the emitted artifacts. For example, run these
commands there.

```sh
rustc --edition=2021 -O --crate-type=rlib graph.rs
rustc --edition=2021 -O --target thumbv7em-none-eabihf --crate-type=rlib graph.rs -o firmware.rlib
rustc --edition=2021 -O -Cpanic=abort --target wasm32-unknown-unknown --crate-type=cdylib graph.rs -o graph.wasm
```

Native callers check `PROGRAM_ID` and call `resolve(&input)`. Bit i in
`manifest.facts` or `manifest.outputs` occupies word floor(i / 32), low
bit first. The [WASM binding](instance.mjs) takes
`bind({manifest,key}, bytes, expectedWasmKappa)`, with the expected digest
from the provider's trusted build. Call the returned function with the set
of established fact addresses for each snapshot.

## Verification and scope

The provider integration test runs under `npm test`. With the additional
`thumbv7em-none-eabihf` target installed, run `node prism/obligations/compile.test.mjs`.
The checks compile in a disposable directory, execute Linux and WASM in
Node, and cross-compile the firmware library. They use the admitted decoder,
symbolic physical bindings, the existing Prism capability guest and recorded
browser inputs. They cover revocation during a read and the activation
partition computed by the original bare-metal planner.

This first lowering specializes a closed set of immutable uses. Evidence can
change at runtime. A new binding or topology currently needs another build.
The adapter is available to host builds. The deployed site and installed
service have not been rebuilt against it. The route test uses a test
executor and makes no throughput claim.
