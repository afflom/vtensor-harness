# Prism on AArch64 bare metal

**Runtime completion is open.** The [current inventory](context/checks/transfers/obligations.md) establishes 6,155 of 14,909 claims across seven linked images. The [previous inventory](context/checks/settlement/obligations.md) had 8,777 open claims. The compiler established 26 more instruction refinements and introduced three source obligations. That leaves 8,754 open claims. The [proof dependencies](context/checks/transfers/antecedents.md) identify missing premises. [Inspect the difference](DERIVATION.md#whole-runtime-completion) or run `bash bare-metal/check.sh --complete "$packet/prism-board-chat.pyz"` on a prepared build.

The [placement compiler](RUNTIME.md#from-numerical-support-to-physical-cost) derives measurement counts, readiness and prior use from the same graph that prices execution. Forced direct work contributes evidence even under memory pressure. The [qualification](context/tests/qualification.md#settling-placement-costs) covers receipt replacement, constrained execution and the limits of the timing evidence.

The [finite projection compiler](context/system/protocol.mjs) derives an ARM64 function from the typed observation graph. The [linked verifier](DERIVATION.md#finite-functions-in-the-linked-image) establishes instruction refinement for one complete function in each of seven images. The [register proof generator](DERIVATION.md#verification-by-family) covers 26 additional regions, leaving 962 without instruction refinement. See the [paired trials and limits](context/tests/qualification.md#register-transfer-qualification) and the [finite projection measurements](context/tests/qualification.md#direct-finite-projection).

The [physical constructor](context/system/construct.py) now emits the installed ARM64 kernel from addressed transfer operands and authenticated instruction fields. The [independent comparison](context/tests/qualification.md#physical-construction-comparison) covers seven images and exposes missing register reads in the lifted semantics. This change adds build work. The paired runs showed no consistent inference improvement.

The [joined demand compiler](RUNTIME.md#joined-worker-demand) binds a worker's operation at its first successful claim. [Linked checks](DERIVATION.md#borrower-resolution) separate the binding lifetime from individual ranges. The [paired comparison](context/tests/qualification.md#joined-worker-comparison) preserved the numerical results but showed slower sustained guest execution.

The [finite function compiler](RUNTIME.md#finite-relation-execution) supplies the lifecycle calculation in all seven images. The [linked check](DERIVATION.md#finite-functions-in-the-linked-image) verifies the scalar function for every valid and invalid input under the imported machine semantics. Applying its result safely remains a separate obligation. The [paired trials](context/tests/qualification.md#linked-transition-comparison) matched all score digests and showed mixed timing.

The [finite compiler](RUNTIME.md#from-numerical-support-to-physical-cost) derives an indexed integer representation and a measured placement decision. The active provider retains cost evidence across receipt replacement and conversation reset. [Recorded trials](context/tests/qualification.md#provider-lifetime-prices) verified prior evidence in 723 guest decisions and 149 native decisions. The end-to-end timing varied with launch order.

The preceding [support compiler](RUNTIME.md#demand-for-executable-representations) prices a finite integer representation after resolving equivalent input packets and retained results. The [linked comparison](context/tests/qualification.md#unresolved-support-comparison) matched the previous output and reduced correction multiplications. On the longer ARM64 trial, elapsed time increased 5.6% and 15.7% at matching launch positions. The native changes were smaller.

The [shared observation compiler](RUNTIME.md#producer-and-result-lifetimes) now derives the ordered calls, result uses, access permissions and release points for decoder, mixture and independent frame programs. The [linked comparison](context/tests/qualification.md#producer-closure-comparison) matched every score. A host test of the generated bindings confirmed an earlier vector release. Whole-request memory peaks were unchanged and timings were mixed.

The [indexed execution compiler](RUNTIME.md#indexed-execution-regions) derives row scheduling, immutable operand scopes, ordered arithmetic and worker state from the requested observation. In the [paired comparison](context/tests/qualification.md#indexed-execution-comparison), the host allocation fixture used less storage. The full guest took longer in both long trials. Linux totals improved, with mixed first-output latency.

The guest and Linux reference reader use the [shared immutable operand compiler](RUNTIME.md#scoped-immutable-reads). They check transfer coverage before issue and keep the physical loan through the final synchronous consumer. The [preceding comparison](context/tests/qualification.md#scoped-operand-comparison) matched all scores and found slower first output in both guest and native orders.

The [physical page map](RUNTIME.md#finite-coordinate-ownership) uses the activation grant and checkpoint domain to compile two independent coordinate representations and their read predicate. The [ARM64 qualification](context/tests/qualification.md#finite-coordinate-comparison) completed a two-position request in two intervals at 85 MiB of guest private RAM. The sealed mapping and external storage remain separate requirements.

The guest [compiles physical ownership](RUNTIME.md#compiled-ownership-of-immutable-operands) from the same ordered extents used to seal the volume. The [linked directory](context/checks/closure/directory.json) supplies the lookup table and the locations in the ARM64 text that reference it. The [launcher projection](context/checks/closure/launcher.json) records the ordered dependencies and physical coordinates of its executable inputs.

The [execution contract](DERIVATION.md) separates model semantics, provider admission and physical verification. The [input compiler](RUNTIME.md#incremental-input-and-settlement) now governs byte delivery and ordered lexical reductions in the guest. See the [paired measurements](context/tests/qualification.md#continuous-input-comparison) for verification coverage and limits.

The [runtime contract](RUNTIME.md) supports linked models with their own configuration, input formats and computation. The [frame compiler](RUNTIME.md#frame-ownership-and-demand) links diskless workloads from admitted observations and input relationships. The [memory-pressure comparison](context/tests/qualification.md#diskless-frame-comparison) executes a matrix larger than guest RAM and tests recovery after a rejected frame.

This is the source for the QEMU `virt` board experiment. The Rust guest runs the Qwen4-35B-A3B model from the [pinned checkpoint](context/checkpoint.json). It verifies weight pages, computes dense and routed projections on independent rows, and owns the conversation state. Linux runs QEMU and supplies the block devices and serial connection. The [firmware notes](context/README.md) describe the numerical checks, timing variation and current limits.

This target is separate from the browser and Linux API releases. It has been tested in emulation. A conversation saved by the current firmware can resume at a different CPU width under the same numerical contract. Live resizing and distributed placement remain open.

The [boot layout](RUNTIME.md#image-placement-from-linked-demand) now uses the same checked address relationships in the host loader and guest. The [comparison](context/tests/qualification.md#dependent-boot-bank-comparison) includes independent byte-layout tests, capacity refusals and transfer of a saved conversation.

The [operand contract](RUNTIME.md#working-sets-and-routed-extents) assigns read permissions to each demanded result. The planner includes nested work in the reservation while each operation retains its own permissions. The [comparison](context/tests/qualification.md#observation-scope-comparison) checks the emitted grants against the model and measures both CPU targets.

The [placement compiler](RUNTIME.md#placement-from-disclosed-demand) prices actual page demands and complete span boundaries from the measured provider. The [standalone instrument](RUNTIME.md#one-gib-instrument-trial) exercises an independent mathematical observation in a single 1 GiB machine without external storage or network access.

The compiler [aligns immutable coefficient entries](RUNTIME.md#immutable-dictionary-entries) before the first input. Both CPU targets use the same dictionary bytes. The [comparison](context/tests/qualification.md#aligned-dictionary-comparison) checks AArch64 instruction counts, end-to-end timing and checkpoint compatibility.

Before boot, the [projection verifier](RUNTIME.md#activation-of-an-immutable-page-domain) assigns disjoint ranges of the sealed image to the processors available to the launcher. Rebooting inside that launcher retains the verified mapping. The [paired trials](context/tests/qualification.md#immutable-acquisition-comparison) separate preparation, guest boot, first prediction and subsequent generation.

The [residue compiler](RUNTIME.md#ordered-integer-residues) binds the coefficient, activation and multiplier addresses within a packet before boot. Each input supplies the activation values and the requested rows. The [two-target comparison](context/tests/qualification.md#specialized-operand-comparison) separates the measured projection intervals from the time to answer a fresh request.

The [request graph](RUNTIME.md#request-resolution-and-path-ownership) derives how a request resolves its predecessor, follows retained observations, restores missing state and returns the shared path store. The [comparison](context/tests/qualification.md#request-branch-comparison) includes an independent state calculation for divergent histories. The [source inventory](RUNTIME.md#identifying-remaining-rust-definitions) separates the remaining Rust definitions from the generated sequence and traversal methods.

The [ancestry graph](RUNTIME.md#interned-ancestry) derives when a branch may supply an observation and which entries can leave under pressure. The [comparison](context/tests/qualification.md#interned-ancestry-comparison) checks the generated implementation against a flat ledger, the previous guest and the Linux provider.

The [ordered product resolver](RUNTIME.md#ordered-product-resolution) derives which inputs still need evaluation, how to gather those inputs, and how to restore each result to its consumer. The [comparison](context/tests/qualification.md#ordered-product-comparison) covers retention at the exact capacity boundary, partial reuse and cross-version restoration.

The [shared backing graph](RUNTIME.md#shared-backing-and-result-lifetime) determines how live results share physical inputs, when a marginal charge is admissible and which charges to return under pressure. The [retirement comparison](context/tests/qualification.md#exact-retirement-order-comparison) checks the exact cost per byte and epoch, including fractional shares of a common input, and measures the workspace needed to order withdrawals. The [prefix comparison](context/tests/qualification.md#sufficient-withdrawal-prefix-comparison) derives how much of this order the current grant can require.

The [conditional demand contract](RUNTIME.md#conditional-demand-and-evidence) derives which work runs when an observation is missing, the evidence a hit must supply and the point at which delivery is permitted. The [comparison](context/tests/qualification.md#conditional-observation-comparison) covers both CPU targets, an independent integer operation and a finite numerical differential.

The [causal region compiler](RUNTIME.md#sequence-construction-and-generation) derives state construction, input advancement and generation from a typed graph. The [target comparison](context/tests/qualification.md#causal-region-comparison) checks the production methods alongside a separate integer recurrence compiled with the same control language.

The [ordered domain compiler](RUNTIME.md#ordered-domains-and-causal-restoration) derives which positions must advance, which outputs remain visible and when a recovered coordinate may extend history. The [comparison](context/tests/qualification.md#ordered-domain-comparison) checks both the generated traversal and its behavior on the two CPU targets.

The [state compiler](RUNTIME.md#state-recording-and-replay) derives record construction, byte charges, validation and ordered replay from the same state relationships. The [firmware trial](context/tests/qualification.md#causal-product-comparison) checks that existing conversations remain readable when the generated recording implementation changes.

The [recurrent compiler](RUNTIME.md#recurrent-state-and-observation) derives initial execution, live updates and branch restoration from one successor equation. The [comparison](context/tests/qualification.md#recurrent-state-comparison) checks the resulting score vectors and records the cost of each path.

The [ordered stream compiler](RUNTIME.md#ordered-history-observations) derives the indexed query range, row scores, grouped state transitions and readout from the admitted decoder. The [comparison](context/tests/qualification.md#ordered-stream-comparison) covers fresh predictions and observation after sparse history restoration.

The [scalar compiler](RUNTIME.md#ordered-scalar-relationships) resolves numerical branches and ordered arithmetic before boot. Attention layers reuse the same rotary phases for each active position. The [comparison](context/tests/qualification.md#scalar-and-scan-comparison) separates changes in arithmetic demand from end-to-end inference time.

The [frame compilation contract](RUNTIME.md#frame-compilation-and-source-identity) derives the diskless entry unit from admitted dependencies. The [artifact comparison](context/tests/qualification.md#frame-compilation-comparison) checks all six observation images across output locations.

The [ordered observation contract](RUNTIME.md#ordered-observations-over-joined-rows) compiles score consumers into a bounded reduction over completed rows. In the [recorded comparison](context/checks/quotient/admission.md), the ARM64 guest used 993,280 fewer bytes of peak heap extent. The Linux reference executable was slower in both orders, including a [separate repeat](context/tests/qualification.md#joined-observation-qualification). The installed Linux service and browser use separate execution paths.

The [extent model](RUNTIME.md#physical-extent-ownership) derives allocation, reclamation and scoped page loans from live demand. The [indexed interval comparison](context/tests/qualification.md#indexed-physical-interval-comparison) measures memory and search work against the linear implementation.

The [transport contract](RUNTIME.md#transport-ownership) governs how the board grants a queue, settles outstanding transfers and releases storage. The [firmware comparison](context/tests/qualification.md#transport-ownership-comparison) reports first text, sustained throughput and the limits of the linked checks.

The [boot layout](RUNTIME.md#image-placement-from-linked-demand) is generated from the platform contract, linked sections and discovered CPU topology. The [standalone test](context/tests/diskless.py) builds and executes a matrix workload from one ELF with no attached storage. The [placement comparison](context/tests/qualification.md#linked-boot-placement) reports the separate decoder footprint, usable page capacity and remaining external storage.

The [interrupt contract](RUNTIME.md#interrupt-ownership) binds device completion to the discovered owner. The [guest comparison](context/tests/qualification.md#interrupt-ownership-comparison) covers the full decoder, a diskless model and a second board assignment.

The [ordered input trial](context/tests/qualification.md#ordered-input-comparison) sends more bytes than the entire guest can hold. Two separately admitted computations retain only their running state. The same compiler preserves input when a later dependency requires a second pass.

## Readiness and continuation

The [workspace compiler](RUNTIME.md#workspace-admission-and-causal-progress) derives positive progress from the unresolved suffix, the costs of advancing and observing, and the provider's available interval. The [constrained guest trials](context/tests/qualification.md#ordered-workspace-admission) include refusals before mutation and an admitted split traversal with identical scores. The provider reserves missing matrices and quotes disclosed successor writes. Later transfers, long-lived state and allocator fragmentation still affect whether a long request finishes.

The [reservation compiler](RUNTIME.md#what-is-known-before-a-request) prices the admitted shapes before boot. [Checkpoint handoff](context/tests/qualification.md#verified-continuation-comparison) tests restoration across two different realizations of the same ordered projection. The compiler derives [compatible contracts](RUNTIME.md#continuation-across-equivalent-representations) before boot. Distinct named sessions can coexist in one directory. Each guest requires its own physical resources.

The [operand compiler](RUNTIME.md#encoded-operands-before-activation) also resolves encoded row geometry and numerical readers before the first request. See the [paired trials](context/tests/qualification.md#encoded-operand-comparison) for costs and checkpoint compatibility.

The [ordered row compiler](RUNTIME.md#ordered-row-programs) links projection consumers to their numerical equations. The [traversal compiler](RUNTIME.md#traversal-before-input) derives sharing and accumulator placement from the admitted dependencies before any text arrives. The [traversal measurements](context/tests/qualification.md#traversal-comparison) cover numerical agreement and scratch demand.

[Typed activation preparation](RUNTIME.md#typed-activation-preparation) links packet equations across compatible consumers and emits the numerical values directly. The [activation comparison](context/tests/qualification.md#activation-comparison) covers fresh timing, numerical agreement and the two CPU targets.

[Parameter binding](RUNTIME.md#binding-invariant-parameters-before-readiness) prepares model-defined whole values before the provider accepts input. The board borrows compatible values from the sealed mapping. The Linux reference owns values decoded from its file cache. [Binding measurements](context/tests/qualification.md#parameter-binding-comparison) separate startup, execution and transportation.

[Ordered release](RUNTIME.md#ordered-release-of-routed-contributions) consumes selected expert outputs as soon as the preceding ranks are available. The [qualification](context/tests/qualification.md#ordered-release-comparison) compares memory lifetimes, numerical outputs and timing across the two firmware builds.

[Integer contraction planning](RUNTIME.md#integer-contractions-before-input) resolves signed byte products, coefficient sharing and checked reduction domains before any input. The [precision comparison](context/tests/qualification.md#precision-and-simd-joins) covers derived result widths, SIMD joins, numerical agreement and the timing of fresh inference.

## Indexed execution and lifecycle

The [indexed compiler and protocol](RUNTIME.md#compilation-from-indexed-relationships) lower admitted numerical definitions and request transitions for the decoder and diskless workloads. The [QEMU comparison and instructions](context/tests/qualification.md) include full-vector checks, pressure, restoration, reversed timing order and the remaining verification boundary.

The [ordered fold compiler](RUNTIME.md#ordered-release-of-routed-contributions) derives early release from typed data dependencies. Its [independent test](context/tests/fold.mjs) uses a signal-processing graph with different operation names, argument positions and result order.

## Check the recorded runs without weights

From the repository root, use Python 3.10 or newer, Bash, Node 22.15+ and the pinned Node dependencies. Firmware construction, register proof replay, `--laws` and the strict completion gate require `python3 -m pip install pypcode==4.1.0` in the active Python environment, the pinned [Lean toolchain](context/lean-toolchain) and the Rust toolchain's LLVM disassembler. Linked verification also uses GNU binutils and the Rust toolchain’s LLD to reconstruct the [physical execution relation](DERIVATION.md#one-execution-relation-per-linked-image) from the compiler inputs.

```bash
bash bare-metal/check.sh
```

The check reconstructs the operand map, verifies the pinned numerical source inputs, compares the captured score digests and recomputes the [reported results](context/checks/shared/results.json) from the logs. It does not execute inference. For the Console admission tests, Rust tests, Lean proofs and independent layout checks, run `bash bare-metal/check.sh --laws` with Rust, the `wasm32-unknown-unknown` Rust target and the [pinned Lean toolchain](context/lean-toolchain) including leanchecker. Run `cargo fetch --locked --manifest-path bare-metal/context/Cargo.toml` to populate the dependency cache before going offline. The law suite uses the same locked Rust packages to parse definitions in a temporary verifier. It works offline without model shards.

## Build and boot from local model shards

Use Linux x86-64 with AVX2, Bash, Python 3.10+, GNU patch, Node 22.15+ and Rust with the `aarch64-unknown-none` target. Install the repository's pinned Node dependencies, fetch the locked Cargo dependencies and install `pypcode==4.1.0`. Before going offline, run the following in `bare-metal/context` to authenticate the Sail decoder and Arm ACLE register declarations.

```bash
python3 -B tests/import_sail.py
PYTHONPATH=tests:system python3 -B -c 'from encoding import acle; acle()'
```

Keep the linker archive with its Cargo target. A clean release rebuild reconstructs that archive from source. QEMU must provide `qemu-system-aarch64` on PATH with multithreaded TCG, the virt machine, GICv3 and PSCI over HVC. The launcher reads Linux CPU affinity and sysfs topology.

Place both GGUF files named in [checkpoint.json](context/checkpoint.json) in the same directory and set `PRISM_SHARDS` to its absolute path. The builder verifies file lengths, shard hashes, tokenizer tables and per-page digests. It creates a new image of approximately 18.55 GB in addition to the existing input shards and build products. Use a new output directory outside the repository.

```bash
npm ci
cargo fetch --locked --manifest-path bare-metal/context/Cargo.toml
export PRISM_SHARDS=/absolute/path/to/shards
export BOARD_OUT=/absolute/path/to/new-output-directory
bash bare-metal/context/system/fresh.sh "$BOARD_OUT"
python3 "$BOARD_OUT/prism-board-chat.pyz" --ram 2349 --trace --raw --tokens 1 'hi!' /quit
python3 "$BOARD_OUT/prism-board-chat.pyz" --ram 2349 --session "$BOARD_OUT/chat.ctx"
```

The RAM value repeats the published experiment. For a raw completion the expected prediction and full score digest are in [vm.log](context/checks/shared/vm.log). For chat, use a private directory and enter `/quit` to save. Keep the disk and launcher together. Model weights, page directories, generated tokenizer binaries, the compiled system prefix and private sessions stay local.

## Source layout

- [Physical observations](RUNTIME.md#physical-observations), [interrupt and counter lowering](context/system/observations.mjs) and [qualification](context/tests/qualification.md#physical-observation-comparison)
- [Processor lowering](context/system/entry.mjs), [linked instruction verifier](context/system/entry.py), [serial ABI](src/boot.rs), [guest entry](context/src/image.rs) and [CPU scheduling](context/src/team.rs)
- [Storage and verification](context/src/resident.rs), [residency pricing](context/src/arena.rs) and [row dispatch](context/src/projection.rs)
- [Checkpoint records](context/src/session.rs) and [history](context/src/context.rs)
- [Prism Console emission](context/system/console.json), [input digests](context/checks/generated.json) and [proofs](context/tests/Demand.lean)

The inputs directory preserves board-specific generated numerical sources, the operand manifest, and reference metadata for checking the recorded build. Shared sources come from [the harness provider](../prism/products/). The full build re-emits the executable bindings and lifecycle from the validated inputs.

The reference provider now [resolves input-independent coefficient addresses](RUNTIME.md#resolving-addresses-before-values) before admission. The [paired comparison](context/tests/qualification.md#operand-readiness) separates startup work from first text and checks the same scores across the Linux CLI and AArch64 guest.
