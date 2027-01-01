# Linking a model to the AArch64 runtime

The [processor compiler](context/system/entry.mjs) emits the QEMU virt reset and worker entries. The [runtime](context/src/runtime.rs) coordinates the allocator, binary request stream, CPU team and lifecycle. The linked frame adapter handles input transport. The admitted model supplies the indexed numerical expressions and the platform model supplies lifecycle paths. The full decoder still has additional trusted execution code. The same entry point boots the [full decoder](context/src/image.rs) and a [diskless integer model](context/examples/linear.json).

## Shared platform admission

The [host model](context/system/board.json) carries the Prism Console admission, emitted lifecycle and physical layout for the QEMU AArch64 virt board. The [platform linker](context/system/board.mjs) verifies the board identity, state transitions and implementation address before emitting the host module. Both the full image and the diskless linker use this module. The guest reports the selected address in `PLATFORM`. A workload can use the board without staging a decoder or mounting a block volume.

The [launcher](context/system/board.py) reads the same admitted memory geometry. The device tree must expose the expected RAM regions, serial interface, interrupt controller and processor topology. The loader verifies the request bank and the range occupied by the sealed projection. It no longer imposes a fixed upper bound of 16 GiB on the end of private RAM. Physical addressing, available host resources and the guest machine still constrain placement.

The generated host module supplies the UART and interrupt register bindings, extent relationships, page capacity and lease geometry.

## Physical extent ownership

The board declares a private, half-open address domain. Its free complement excludes all live allocations and leases. The [interval compiler](context/system/intervals.mjs) normalizes the complement to disjoint maximal intervals, ordered by address. Each interior interval stores its endpoint, lower and upper subtree addresses and the largest free width below or at the node. These four words live inside its own free bytes. The trailing interval only needs its start. No page-count directory or separate index allocation is needed. The metadata quantum on the 64-bit board is 32 bytes. Link-time reservation and the emitted allocator use the same ceiling expression. Alignment constrains the address separately, so a highly aligned object need only pay for its rounded payload. The preceding gap remains reusable.

Acquisition finds the least aligned start in the free set and subtracts the grant. Retirement takes the union with the returned interval. Only adjacent neighbours can participate in the union. The generated splice emits nonempty residuals and updates the live boundary. No live address changes during either operation. This objective minimizes the current highest occupied address among feasible single grants. It makes no claim of optimal future packing. The board admits a height-balanced binary tree. The compiler lowers both rotations by reflecting the admitted in-order associations. Each changed path recomputes its local maximum and height. Search skips a subtree when its largest interval is too short. Width is sufficient for ordinary alignment, so only one descent is needed. Larger alignments can require further visits, up to the entire tree. The [paired comparison](context/tests/qualification.md#indexed-physical-interval-comparison) counts all nonempty node inspections, including rebalancing.

An endpoint and a maximum width are both multiples of the record size. Their residues carry the two digits of the height. A balanced tree of height h has at least 2^⌊h/2⌋ − 1 records. Each record occupies more than one byte, so the height is strictly below twice the address bit count. The target checks this domain against the available residue pairs at compile time. The [stack audit](context/tests/partition.py) follows normal paths through each linked frame, including calls and tail transfers. It charges an extra descent to the empty child, assumes recursive edges descend to a strict subtree, and rejects unknown cycles. Its 12,416-byte bound covers the allocator and its index helpers on this target. Callers, panic paths and interrupt handlers require independent accounting.

The visible boundary for the weight arena follows the maximum occupied extent since its last settlement. Releasing storage inside the heap cannot restore old weight identities. After all consumers return, the owner measures newly available whole pages and revokes stale identities while the old capacity is still visible. Then it publishes the recovered range. Diskless frames have no retained page identities and can use the free suffix directly. A scoped borrow temporarily lowers the end of the available address domain and restores it in reverse nesting order.

The [physical adapter](context/src/heap.rs) supplies the global allocator ABI, primary ownership and loan lifetime. Its caller owes a valid allocation layout, exclusive live pointers, matching release and a completed revocation before publication. The [linked audit](context/tests/partition.py) checks the primary guard and denial paths in both allocator bodies and checks the reachable index helpers under primary authority. It assumes the target ABI, stack and non-returning panic calls. It does not establish arbitrary pointer validity or prove that each native instruction implements the interval algebra. The [Lean laws](context/tests/Intervals.lean) address the mathematical operations. A [separate byte-level oracle](context/tests/intervals.rs) checks the generated representation including refusal and reuse on a finite domain.

### Reconstructing ownership from execution

The [observer](context/tests/extent_trace.py) recovers the partition and its call sites from the linked ARM64 image. The QEMU plugin samples the same guest using equal-sized anonymous RAM. It visits allocator boundaries, candidate lease stores and their next instructions, admission and terminal observation. It records allocator metadata and the ordered endpoints of free intervals. Release timings come from separate boots.

The [replay](context/tests/extent_replay.py) represents free space by endpoint parity. The suffix starts at the frontier. A single contiguous acquisition or release toggles exactly two endpoints. The [Lean proof](context/tests/Custody.lean) establishes this update. Replay also checks the control brackets and counters. An acquisition must consume a free interval. A release must match a whole live owner. Replay checks nested reservations, publication and guest counters through reset.

The proof assumes one ordered allocator effect per recovered bracket. It relies on the compiler's current layout, linked call and store forms, the QEMU ABI and coherent RAM observations. The observer cannot exclude every store between samples, identify a stale pointer reused at the same address or bound a different execution. Stack contents, device activity and numerical accesses need separate evidence. See the [measurements](context/tests/qualification.md#observed-physical-ownership).

## Placement from disclosed demand

The provider declares the decision domain, physical dimensions, affected pages, issue count, evidence requirement and ordering in [`execution.runtime.storage.selection`](context/system/decoder.json). The [compiler](context/system/selection.mjs) accepts typed demand expressions over page counts, indices and issue counts. A page count enters a time comparison only after multiplication by a measured rate. The two prices have one denominator. The integer numerator preserves fractional evidence without rounding. An unknown rate permits only choices requiring no displacement. An independent single-page read has its own delivery slot.

For contiguous delivery, let a stream of length n require q = ⌈n/w⌉ issues at width w. When q exceeds one, the next smaller count starts at ⌈n/(q−1)⌉. A sum of demands changes at the earliest change of any component. Within each plateau displacement can only increase and ties prefer the earlier point. [Lean](context/tests/Selection.lean) checks these claims on naturals, including monotone displacement for the interval. The same proofs bound the number of suffix issues by the number of pages and justify counting descriptors directly when they all fit. The [independent two-stream experiment](context/tests/selection.mjs) compares the compiled choice with direct enumeration for every tested grant. It includes two distinct lengths and a zero issue saving.

A gather compares independent delivery with each complete, admissible descriptor prefix containing at least two descriptors. The program counts one combined issue and computes the residual issue count from each suffix length and the resulting grant. Positive ordered spans come from the ownership adapter. A fit test against the largest span lets the remaining count reduce to the number of descriptors. The [partition oracle](context/tests/residency.rs) checks every partition through ten pages at different grants and prices. A run's prior frequency no longer multiplies the benefit of combining its current pages.

The minimum applies to the disclosed alternatives under this tariff. The model charges each displaced page one measured restoration and does not predict undisclosed future dependencies. Independent transfers, descriptor splitting, contention and later decisions can change realized time. The [arena](context/src/arena.rs) still owns eligibility, persistent admission and the physical lease. Heap, storage and execution have further decisions outside this minimization. The [continuation check](context/system/equivalence.mjs) binds the old placement inputs to an archived receipt and the new ones to the actual arena and generated program. It re-derives the successor contracts using all other current dependencies. Publication requires the separate checkpoint, ownership, numerical and peer comparisons. The binding alone cannot prove allocator equivalence.

## Transport ownership

The board declares the dependencies of device observation, activation, queue publication, submission, completion and withdrawal in `execution.transport.transactions`. The [transport contract](context/system/transactions.mjs) checks each demanded result against the [Virtio 1.2](https://docs.oasis-open.org/virtio/virtio/v1.2/virtio-v1.2.html) MMIO target, including wire fields, ownership and effect ordering. The [storage compiler](context/system/transport.mjs) lowers the dependency closure. For example, the three queue addresses can be published in any order once allocation succeeds. All three must precede the grant.

Discovery requires a unique device with the requested rights and geometry. The driver repeats an unstable capacity observation and checks the binding again after reset. It derives the ring from the device limit and split index domain. Only complete descriptor chains receive credits. A borrowed destination stays outstanding until its own head, exact byte count and status settle. One notification can cover several chains, and completions can arrive out of order. Before releasing ring storage the driver clears queue readiness, reads it back and orders subsequent access.

The [adapter](context/src/virt.rs) still binds device roles to discovered ports, translates borrowed spans and supplies volatile access and barriers. It assumes exclusive destinations, coherent identity DMA and a responsive conforming device. A device that never provides a stable observation or completion can stall the guest. The [queue laws](context/tests/Queue.lean) cover modular distance, slot separation, descriptor bounds and single consumption. The [device oracle](context/tests/device.rs) tests the projected protocol independently. The [linked audit](context/tests/dma.py) checks selected instruction operands and ordering in the three firmware regions. Its control-flow and ABI assumptions are specific to this target. These checks leave pointer safety and general device liveness open.

## Processor entry and ownership

The board describes two owners. The primary receives the linked stack, clears the zero section and initializes the PL011. A leased processor receives the stack from its published lane and preserves the context argument. Both must establish vector access before passing control to Rust. The linker closes these requirements over the effect dependencies and checks each owner separately. It allocates temporary registers from the admitted volatile grant while operands are live. An empty domain, overlapping rights or an unsatisfied postcondition stops compilation.

The target pins Arm DDI 0487K.a, DDI 0183G, DEN 0022F and [AAPCS64 2025Q1](https://github.com/ARM-software/abi-aa/blob/2025Q1/aapcs64/aapcs64.rst). The current lowering accepts little-endian A64 at EL1 with identity addressing. Its target rules encode the supported subset of those specifications. The device tree supplies the serial and processor bindings. The boot environment must provide the declared exception level and mapping. There is no AArch32 entry in this provider.

The [physical compiler](context/system/entry.mjs) emits the primary and leased entries, serial transfers, affinity read, power calls and quiescence. Rust calls the resulting ABI. A separate [ELF decoder](context/system/entry.py) checks the actual linked words, literals, destinations, stack sources, zero extent and register effects before either image can be sealed. The [proofs](context/tests/Processor.lean) cover argument placement, the zeroing interval and progression, and preservation of unmasked bits. They establish properties of the operations used by the lowering. The assembler, linker, compiler rules, ELF decoder and boot assumptions remain trusted.

### Linked control transfers

The [control verifier](context/tests/control.py) reads the final A64 ELF. It requires the executable load to be completely partitioned into functions and the independently established literal span, including its alignment. It checks instruction and data markings against the [Arm ELF mapping convention](https://github.com/ARM-software/abi-aa/blob/2025Q1/aaelf64/aaelf64.rst#mapping-symbols). The A64 instruction decoder reconstructs the signed word displacement of each direct branch and compares it with the toolchain disassembler. A conditional must stay inside its owner. A direct call or transfer to a different owner must land on a function entry unless it is the verified return edge of a displaced instruction. Reset and secondary launches have distinct grants. A direct transfer into either boot entry or a handoff that skips its required setup is refused.

A straight-line run has the return behavior of its terminal transfer. A conditional offers two alternatives. Returning through a call requires both a returning callee and a returning continuation. A final call has no continuation inside its owner. The verifier requires its callee to have no finite return path. It derives this property by propagating facts, without recognizing library functions by name or bounding recursion depth. An independent rank check requires every inferred result to have strictly earlier evidence and verifies every consequence of the relation. A cycle with no base return cannot supply its own evidence. [Lean](context/tests/Control.lean) proves that any such closed, well-founded certificate describes exactly the finite derivations of the supplied rules.

[LLVM’s AArch64 linker](https://github.com/llvm/llvm-project/blob/main/lld/ELF/AArch64ErrataFix.cpp) can move a memory instruction into a separate section to avoid Cortex-A53 erratum 843419. The verifier requires a unique direct entrance, an independently decoded register-relative load or store and an exact return to the instruction following the original site. Entry through the observed indirect transfers is forbidden. The [isolated rebuild](context/tests/relink.py) reproduces the original executable and compares each displaced word against a second link of the same objects with the erratum option removed. The comparison image is never executed.

The [archive](context/checks/grant/control.json) records body lengths, control sites and the displaced words and coordinates. Each body records its length in instruction words and pairs of local word index and raw instruction. Replay derives the branch destinations and return closure again. The linked check regenerates the entire inventory from the executable and compares it bytewise. The [package check](context/tests/launcher.py) checks the candidate before the qualification boot. Each independent [frame image](context/tests/programs.py) undergoes the same check under both register grants. The [standalone check](context/tests/diskless.py) runs it after adding the topology segment.

The theorem concerns the supplied graph. The verifier trusts ELF function boundaries, the target instruction semantics, ordinary ABI return behavior and terminal traps. A register call can return to its continuation. A register branch is conservatively a possible return. Runtime register destinations, exception vectors, the provenance of every load and store and the legitimacy of a particular caller's use of an otherwise legal service need separate evidence. This check concerns static transfer ownership and return boundaries.

The [independent QEMU observer](context/tests/observer.rs) additionally follows each executed call, register jump and return to its next translation block. Direct callees must match their linked targets. Register calls require an ordinary entry. Register jumps may also stay within their owner. Each CPU has its own continuation stack. The observer checks last-in, first-out returns online. A shutdown may leave open calls, but a transfer missing its destination fails verification. [Lean](context/tests/Control.lean) proves that each continuation's issued count equals its returned count plus its remaining stack multiplicity. [Archive replay](context/tests/indirect.py) checks this necessary condition separately on each CPU. The [recorded coverage](context/tests/qualification.md#observed-transfers-and-compilation-inputs) leaves unvisited destinations and service-specific permissions open.

## Physical observations

The [observation compiler](context/system/observations.mjs) receives counter, interrupt and DMA demands from the board. Each observation has an ABI, an authorized owner and a required fact. The compiler closes the predecessor graph, rejects unowned, missing and unused effects, then orders the reachable facts by the size of their predecessor sets. The target checks ordering obligations independently. Only independent control writes may commute. Changing a local fact name or declaration order leaves the emitted program unchanged.

A shared fact in this graph describes a dependency. A completed barrier applies to the effects that preceded it on that execution path. An independent consumer that later publishes a DMA transfer needs its own ordering operation. Similarly, a counter read samples a new value even when the sampling program is resident.

The target uses [Arm IHI 0069H.b](https://documentation-service.arm.com/static/67eaa4d098aa3c3b6eea7351) for GICv3 and the [Arm generic timer](https://developer.arm.com/-/media/Arm%20Developer%20Community/PDF/Learn%20the%20Architecture/Generic%20Timer.pdf?revision=c710e7a7-9f52-4901-8c9d-91b19f44f9c7). The loader checks the timer and interrupt controller description before boot. At runtime the distributor reports its line count. The bank equations derive the register, field width and writable bit for each admitted device interrupt. Each worker observes its private signal through its redistributor. The generated claim operation waits again after a special acknowledgement. The [ownership compiler](context/system/claims.mjs) resolves real interrupts from the declared relationships below.

### Interrupt ownership

The immutable device map already relates each shared line to an address and trigger. The loader rejects duplicate bindings and orders the map by line. Only the activated subset changes. On the first device grant, the primary allocates one bit per discovered ordinal rounded up to whole atomic words. A diskless guest that never routes a device allocates no bitmap. This representation encodes arbitrary independent subsets of the discovered ports. A narrower application may have fewer reachable subsets.

The board's `execution.claims` declares a publication path and a total partition by line equality and source class. Each instruction consumes the preceding proof obligation and produces the next. Only the primary can acquire a discovered port. It obtains an opaque grant after enabling the route and publishing the binding. That grant supplies the address on a matching device claim. A different device must resolve a published bit in the immutable map. A worker signal requires no device access. An unrelated private signal fails closed.

The device paths read [VirtIO MMIO interrupt status](https://docs.oasis-open.org/virtio/virtio/v1.2/virtio-v1.2.html), ignore undefined bits and acknowledge handled events before controller retirement. A coalesced notification may have zero outstanding status bits. An unsupported configuration change stops execution before acknowledgement. A foreign completion resumes the original wait. Routes live until board shutdown so a late interrupt retains its binding. The primary owns the device queues. Private signals follow the team protocol.

The [linked check](context/tests/dispatch.py) tracks the grant and claimed line along the decoder wait's branches, checks the status and acknowledgement operands, and inventories direct claim and completion calls. It assumes the linked wait ABI, the non-returning panic targets and a correct lookup. It does not prove pointer provenance, stack safety, indirect control flow elsewhere or the correctness of all machine instructions. The [Lean laws](context/tests/Claims.lean) establish disjoint ordinal coordinates, word coverage, preservation of other bits during acquisition, minimum word count for the bitmap and preservation of a wait across any finite prefix of foreign retirements. The [Rust adapter](context/src/irq.rs) still implements map decoding, lookup, atomic storage, redistributor discovery and volatile access. These remain trusted.

The [verified 1,099-step workflow](context/checks/grant/physical-flow.json) binds the platform to the nine observation functions, indexed routing, four dispatch paths, transport dependencies, linked device regions, both heap ownership guards, index operations, stack evidence, six linked frame observations and the numerical dependencies of the scalar, stream, recurrent, residue and checkpoint equivalence graphs. It also binds projection acquisition, verification and publication to the admitted provider, together with the linked dictionary entries on both CPU targets, the two placement domains, the standalone instrument trial, and each transition from physical input grant through observed result and renewed readiness to release. The [Console record](context/checks/grant/physical-flow.json) includes the refusal of the unsplit graph at the 128-step verifier limit. The nine verified checkpoints contain eight groups of 128 entries and one of 83, including eight linking steps. Independent replay verifies their composition and all 1,099 original relationships and 33 outputs, including input delivery, ordered grants, refusal and verified restoration. The [sequence check](context/tests/frontier-flow.mjs) reconstructs the demanded branches, effects and lifecycle ownership from the linked methods. The [traversal check](context/tests/walk-flow.mjs) reads each ordered branch and prefix effect and ties the physical realization to its operand grants and state producers. The [recording check](context/tests/recording-flow.mjs) binds the ordered state writes to both their producers and their replay projections. The [scope check](context/tests/scope-flow.mjs) recovers local grants, nested demand and the workload identity from the linked source and admitted operations. The [fold check](context/tests/fold-flow.mjs) recovers the typed inputs of each linked call and binds the update and release programs to the prior execution evidence. The [independent layout check](context/tests/bank-flow.mjs) reconstructs each boot view from the consumer contract, including the dependency on a checked heap boundary before publication. The [product check](context/tests/resolution-flow.mjs) reconstructs ordered contraction, reuse and settlement from the linked program. The [ledger check](context/tests/residency-flow.mjs) recovers membership, marginal charges and retirement from the shared storage program. The [ancestry check](context/tests/ancestry-flow.mjs) independently reconstructs the ordered prefix relation, epoch transitions and early exits. Local mutation tests reject 2,771 changes to workflow bindings and dependencies. The [ELF verifier](context/system/entry.py), [independent bank oracle](context/tests/interrupts.rs) and [guest trials](context/tests/qualification.md#indexed-physical-interval-comparison) separately check the code and its behavior. The [Lean proofs](context/tests/Observations.lean) establish strict predecessor growth under closure, field recomposition and separation, and preservation of neighboring bits under an edge update.

The [system instruction audit](context/checks/span/processor.json) walks the executable load after the checked region. The remaining accepted forms are instruction synchronization, padding, clear-exclusive operations and compiler traps. These and ordinary loads, stores, branches, atomics, arithmetic, memory management and numerical scheduling remain outside the exact entry-word check. The audit cannot establish the authority of every possible memory access or prove control flow through arbitrary Rust code. Both register grants use the same A64 target.

## Workspace admission and causal progress

The [issued decoder](context/system/decoder.json) names state-only and observing transitions by their output relationships. The [compiler](context/system/grants.mjs) resolves those roles, the readout dependency and the unresolved suffix after prefix resolution. Each charge spans one physical interval. Simultaneous charges add within an interval. Successive intervals reuse space, so their capacity constraints intersect.

For a demand of width `n`, each cut requires `fixed + k × rate ≤ available`. A cut with no marginal cost admits the full demand if its fixed charge fits. Let `a` bound state-only work and `b` bound observation. For positive `n`, an ordered partition ending in an observation exists exactly when `b > 0` and either `n ≤ b` or `a > 0`. The [proof](context/tests/Grant.lean) assumes a stable grant. If the entire suffix fits the observation, consume it. Otherwise the largest lawful state-only step is `min(a, n − 1)` when a terminal step remains possible. A failed admission returns the borrowed path store before history mutation, replay, prediction or publication. A live readout can require zero new positions and still needs prediction capacity. Additional requested outputs require room for feedback.

The guest quotes the contiguous, unpinned suffix under the published boundary and protects a transfer page. The native comparator uses the process host's available-memory report independently of the weight directory. Both are snapshots. A Linux availability reading does not commit future pages to this process.

The [successor projection](context/system/grants.mjs) follows the declared state effects. For a missing rank-update carrier the provider stages a private allocation of the required shape. It publishes these capacities together after all reservations succeed. Empty length still denotes the additive identity. A divergent root may transfer those cleared allocations without inheriting the prior numerical state. An unchanged live matrix has no new allocation charge.

The provider also quotes retained windows, group openings, partial and sealed index rows and sequence positions before partitioning the unresolved suffix. The convolution producer moves a shortened view whose backing includes the separated gate. A push overlaps the outgoing row until eviction. Window occupancy therefore depends on the producer width, past extent, stride and number of writes. KV groups and sealed indices use differences of rounded coordinates. The charge reaches recording and product budgets when advancing. The trace distinguishes the initial cut in GRANT from the growth reserve in SUCCESSORS and the missing matrices in BACKING.

These are admission bounds for the modeled intervals. They do not establish an exact allocator high-water mark. The window envelope can conservatively charge replacement rows. Group and index demand includes the disclosed input and the first required feedback transition. Complete safety under later feedback, archive replacement, container capacity growth, fragmentation, nested pins, competing leases or cancellation still requires a provider-wide lifetime proof.

The [independent inverse](context/tests/grant-flow.mjs) recovers the ordered regions and compares every prior artifact after removing the approved resource bindings. The [instruction verifier](context/tests/grant_isa.py) recovers the constant division and unsigned selection from the compiled arithmetic slice and checks the reciprocal inequality for the entire word domain. It depends on LLVM decoding and the input ABI. The [physical refusal](context/checks/grant/refusal.log) and [comparison](context/tests/qualification.md#ordered-workspace-admission) exercise the actual guest.

## Ordered observations over joined rows

The [observation compiler](context/system/observation.mjs) follows the terminal consumers of the admitted computation. It requires a single ordered input, a finite ranking law, a specified wire encoding, a count and an ordered digest. The kernel dispatch comes from the ordinary projection program. An additional row consumer or an incompatible observation invalidates this substitution.

The producer delivers complete rows in index order after the team joins. The consumer keeps the total count, the earliest winning coordinate and value, and the incremental hash state. Equal numerical values keep the earlier coordinate. Every original bit, including the sign of zero, enters the digest. A later consumer requiring an individual score would need a different sufficient representation.

The executable borrows at most one native hash chunk of joined scalar outputs at a time, bounded by the admitted row domain. This is a delivery quantum from the codec. It does not establish a global minimum or optimal worker schedule. The [extent quote](context/src/context.rs) and write window use the same generated expression. The hash state, control objects, kernel scratch, other consumers and their lifetimes are separate resources. The [physical replay](context/tests/extent_replay.py) measures actual occupancy on the selected path.

[Lean](context/tests/Summary.lean) checks stable selection and ordered state composition given ordered keys and a sequential consumer. The [inverse](context/tests/observation-flow.mjs) reconciles the two executable dispatch tables and restores the prior causal witness only after checking the delivery contract. The [differential](context/tests/ordered-summary.rs) separately exercises the emitted reduction against a one-shot wire oracle. The compiler, hash implementation, Rust memory model and hardware remain in the trusted boundary.

## Incremental input and settlement

The [partition compiler](context/system/residuals.mjs) resolves the admitted scalar rules, literal alternatives, case map and category intervals into an ordered finite-state machine. A state records which alternatives can still win. A transition can mark the current or previous boundary, continue gathering evidence or settle the winning span. Input exhaustion is a separate observation. Receiving the end of a transport buffer cannot by itself settle a word.

The compiler merges states whose exhaustion decisions agree and whose actions lead to equivalent successor classes for every input symbol. It then merges identical columns. The [simulation verifier](context/tests/partition-proof.mjs) checks every projected transition, coverage of the alphabet and reachability. It independently constructs distinguishing suffixes by propagating action differences. The [Lean proof](context/tests/Partition.lean) establishes action and final-observation preservation on finite words and arbitrary chunk decompositions given the commuting transition and terminal laws. UTF-8 decoding, construction of the scalar grammar and the executable realization remain separate obligations.

The [linked comparison](context/tests/qualification.md#incremental-grammar-qualification) verifies every vocabulary entry, including byte fragments, and compares whole and incremental tokenization with the independent reference commitments. The sealed [guest](context/src/runtime.rs) offers each model an exclusive byte iterator bounded by its declared frame. Both guest and native text input use the [same compiled relationships](context/system/input-domain.mjs). The native line reader still owns its input line. The UART path no longer allocates and copies a whole raw message before scanning.

The [lowering](context/system/ingress.mjs) derives scalar decoding, retention, marks and resolution from typed regions. A complete piece takes precedence. Otherwise the leaves of a reduction tree name live adjacent offers. Each winner is ordered by rank and original left coordinate. A merge changes only the removed offer, the surviving endpoint and its predecessor. Updates repair their ancestor paths, including ties and non-power-of-two domains. The [independent oracle](context/tests/ingress.rs) compares against a flat search after each contraction. The [recovery check](context/tests/ingress-flow.mjs) compares the emitted rows with the quotient, proves nonempty consumption for reachable commits and checks predecessor edges through branch bodies and calls.

Tokens stay private until the complete frame passes validation. A failed read drains the remainder of exactly that frame and settles before the next header. The [guest replay](context/tests/delivery.py) requires the same readout and no prefix evaluation after three rejected frames. Storage still grows with the unresolved lexical span and staged tokens. There is no fixed bound on the length of a lexical span. Causal evaluation still starts after validation.

## Activation of an immutable page domain

The [acquisition relation](context/system/decoder.json) belongs to the provider admission. It describes the relationship between source coordinates, packed ranks and digest leaves, the grant for execution capacity and the observations required for publication. The [host lowering](context/system/cover.py) admits only ordered disjoint extents, exact leaf equality and a deterministic minimum over failed source coordinates. A certificate for a different address, missing effect or changed reduction cannot authorize a view.

The [linker](context/system/emit.py) determines invariant pages from the admitted consumers. Let `N` be the number of pages in the union and `C` the size of the launcher's current CPU affinity set. Each page requires the same number of bytes to be hashed. The least possible maximum assignment is `P = ceil(N / C)` pages. Its minimum number of nonempty assignments is `M = ceil(N / P)`. Cut `i` starts at packed rank `floor(i N / M)`. A merge of those cuts with the source runs emits intervals of the form `(owner, original page, packed rank, length)`. Metadata grows with the runs and participants. No directory entry is needed per weight or per digest comparison.

The [Lean proof](context/tests/Cover.lean) establishes these bounds, the endpoints, a unique inverse from rank to owner and order independence of the minimum. The [independent tests](context/tests/covers.py) enumerate small covers and corruptions. The objective minimizes peak equal-size work, followed by participant count. Wall time also depends on processor sharing, clock speed, memory contention, thread creation and the Python and hashing implementations. Affinity bounds logical parallelism. It gives no exclusive CPU reservation.

The [launcher](context/system/immutable.py) reads the authenticated directory, packs the selected spans and seals the destination against alteration before observing any content. Each participant borrows disjoint slices and compares the digest against the original source page's leaf. The launcher joins all workers before exposing the descriptor. A mismatch fails the whole grant at the earliest mismatching source coordinate. It never publishes a verified prefix of a failed image. New guest processes under the same launcher reuse that sealed descriptor until its lifetime ends. A distinct launcher must establish fresh evidence.

Prism Console verifies the dependency workflow. Python, its standard library, the Linux scheduler and file seals remain trusted host components. The [package check](context/tests/launcher.py) compares the importable code and data with their build inputs. The [acquisition replay](context/tests/preparation.py) checks the actual capacities, timings and attachments separately. Neither test proves the operating system's implementation of sealing. The acquisition method changes the provider identity. It leaves the numerical and causal dependencies of saved conversations intact.

## Compilation from indexed relationships

The [indexed compiler](context/system/indexed.mjs) accepts ports, contiguous axis layouts, an outer domain, ordered reduction axes, state equations, write axes and a result. Axis sizes come from bound extents. A quotient also requires exact shape agreement. Output coordinates must cover the declared mutable view once, in order. After the compiler has checked the expression it assigns positional identifiers. Renaming local operands preserves the fold address. Operand order, ownership, reduction order and rounding points contribute to the address.

The compiler emits checked integer operations, explicit floating point conversions and simultaneous carry updates. It moves invariant terms outside the loops whose coordinates they do not consume. State reads during a fold refer to the preceding iteration. Mutable results are private until the enclosing computation succeeds. A numerical failure invalidates the working output. The generated functions include the full indexed traversals. The board still supplies sigmoid, reciprocal square root and exact binary32 contraction.

The [decoder](context/system/decoder.json) uses these equations for RMS normalization, both hyper-connection reductions, residual injection and both forms of recurrent correction replay. The [prefix-energy model](context/examples/integral.json) uses two simultaneous checked integer carries. It squares each new inclusive sum, then adds the square to its energy. It uses the same transport as the signed sample example and requires no new Rust entry point. The [matrix model](context/examples/linear.json) computes an ordered checked dot product against an immutably shared row. The compiler derives acquisition and row placement from its frame and the board grant.

The [protocol compiler](context/system/protocol.mjs) verifies activation, request entry, dispatch, confirmation, settlement and shutdown against the Console transition matrix. Successful completion and rejection have distinct event paths. The owner must return to readiness before a new request. The former handwritten settlement switch has been removed. The device and native code still decide when the associated physical operations complete.

### Finite relation execution

The same compiler lowers a finite partial function over ordered axes to a checked scalar entry point. A result coordinate immediately beyond the valid outputs represents refusal. The compiler chooses the smallest available unsigned integer carrier that can also represent this coordinate. Input indices use the provider word width. Rust checks each declared SDK state and event against its coordinate at build time. The scalar interface does not depend on the storage layout of an optional Rust enum.

The [lowering](context/system/protocol.mjs) uses the shared observation graph for the coordinate guards, mixed-radix fold and immutable read. The law depends on the ordered ports and their uses. Binding the shape, result alphabet and contents gives the projection its own address. Renaming an entry point leaves that address unchanged. Replacing an element changes the projection address and preserves the index law.

On the board the compiler selects an AArch64 leaf with register arguments and no stack. It delays the address fold until all coordinates pass. It reuses an input register only after its last use. The assembler encodes the selected instructions and the linker places the table. The register-only proof applies when the input ports fit the AAPCS64 argument registers. Stack arguments would require a different access contract. Native builds consume the same table through checked Rust indexing.

Every generated lifecycle path uses this entry point, including cancellation and settlement. The function reads one immutable element for a valid coordinate and returns refusal without a table read outside the domain. The caller converts a successful coordinate back to a state. The [linked verification](DERIVATION.md#finite-functions-in-the-linked-image) checks these scalar calculations across the decoder and independent images. A separate [differential](context/tests/test_finite.mjs) checks SDK agreement and exercises the compiler with a three-axis function.

[Source attribution](context/checks/boundary.json) records the computation, effects, precision, dependencies and verification programs for each source group. The [boundary check](context/tests/boundary.py) rejects unclassified, missing or duplicated inputs in the audited directories and checks the frame grants. It does not establish instruction-level proof. Trusted components include the Console verifier, UOR encoding and SDK inputs, Node and Python compilers, Rust compiler and linker, handwritten hardware and memory code, lexer storage, causal state, packed projections and decoder orchestration. QEMU emulates the processor during these checks. Lean checks the specific statements in the proof suite. The [indexed proofs](context/tests/Indexed.lean) establish the ordered two-carry identity, inclusive prefix energy in exact arithmetic and the semantics of pure invariant terms. Equivalence to the Rust and AArch64 implementations is tested independently.

The [compiler input verifier](context/tests/compiler_inputs.py) checks Cargo's project dependency lists against those declared sources, the SDK pins, the continuation's emitted units and the separately identified physical linker products. An unissued Rust file in staging fails verification even if the compiler did not consume it. The [recorded dependency lists](context/checks/ingress/compiler-inputs.json) identify the different project inputs consumed by each target. Build reproducibility and dependency ownership alone do not prove the semantics of handwritten Rust.

Run `bash bare-metal/check.sh --laws` from the repository root for the offline checks. After staging the complete model and building the image, run `bash tests/rebuild.sh` from `bare-metal/context` to regenerate in a separate directory, recompile with an empty Cargo target and compare emitted Rust, firmware, descriptor and layout. This uses the same toolchain, pinned SDK, authenticated input tables and coefficient directory. It does not duplicate the weight volume.

For maintainers, the online receipt issuer accepts the public model JSON or its previous receipt. Update the desired state and model versions first. Run `node tests/issue.mjs system/board.json examples/*.json system/decoder.json` in that order when a platform binding and the example contracts change together. A new supported diskless workload supplies its own public model document and verification cases. Run the issuer on that document to obtain the receipt and model address. The issuer submits the model and digest to Prism Console, replays the returned WASM checks and updates release pins. The Console checks model admission and emits the lifecycle WASM. The local compiler separately checks executable closure and lowers the AArch64 workload. Review the diff and run the offline checks before publishing. Builds consume the committed receipts offline.

## Model-driven execution

The [board contract](context/system/console.json) defines named workloads in the desired state. A workload has typed inputs, a graph of operations, and named observations. Each node declares output names, one capability and its ordered argument names. The admitted [decoder contract](context/system/decoder.json) supplies the typed entries, operations and per-result operand grants for the decoder. The [frame linker](context/system/operators.mjs) resolves diskless arithmetic through its own admitted definitions. The [linker](context/system/workloads.mjs) resolves types and dependencies, rejects cycles, checks single ownership of linear values and compiles the dependency closure for each observation.

The model declares the entry signatures and their dependencies. The linker checks input types, observation names and result types against the caller. For example, the state-only entry must return updated state. A batch of values cannot satisfy this contract. The diskless signal entry accepts a sample slice and returns one integer. The linker rejects unused inputs, undeclared primitives and unreachable operations.

The linker visits each demanded operation in dependency order following the declared arguments using an explicit stack. Declaration order and the spelling of intermediate ports do not dictate the generated call sequence. Only validated entry points appear as Rust macro identifiers. The linker shares identical pure calls within one observation when their ordered operands match and their results are copyable. A stage's mutable state moves along one path. The generated Rust binds diskless operations to their compiled fold addresses. The outer decoder graph still calls provider methods. This removes graph interpretation from the guest. It does not prove the numerical equivalence of different algorithms. Independent row tests and full score digests check the linked numerical implementation.

| Qwen observation | Dependency closure |
| --- | --- |
| `state_only` | Prepare attention and advance the causal state |
| `stage_output` | Advance state, apply attention, prepare and evaluate feed-forward work, then apply the result |
| `expert_output` | Project gate and up together, compute the gated product and project down |

The checkpoint still supplies the layer schedule and numerical parameters. The decoder requests an observation and supplies ordered operands to the [compiled numerical program](context/README.md#numerical-projection-contract). The Console board model binds the activation and reduction laws. A separately admitted [arithmetic model](context/system/arithmetic.json) names that board, the decoder capability and both numerical identities. The linker checks the lifecycle and numerical ABI before generating Rust. An independent workload can supply a different arithmetic implementation without inheriting Qwen's operators. Storage, hardware dispatch and retained histories still have provider-specific implementations.

### Decoder admission

The [decoder model](context/system/decoder.json) binds the board, arithmetic, executable sources and the released dataflow programs. The linker checks input lookup, token conditioning, recurrent layers, dense attention, indexed attention, readout and winner selection. It reconstructs the ordered dependencies and successor states for each program. Every operand must contribute to a demanded value or a state update. An ambiguous operand, inconsistent expert selection, missing projection or different released program fails the link.

The [realization](context/system/realize.mjs) emits the port types, kernel inputs, working sets, rank program, routing, row operations and sparse scoring equations. The same admitted relations supply the offline disk layout. This keeps the physical layout address independent of the compiler revision. The compiler includes generated files in the executable binding. A change in execution can preserve the disk while requiring a new firmware identity.

The full board emits `PLATFORM`, `DECODER`, `RANK` and `ARITHMETIC` at activation. The [verification boundary](context/README.md#decoder-programs-and-verification-boundary) distinguishes the operations derived by the linker from the code whose identity the build checks.

### Working sets and routed extents

The decoder applies the working-set obligations [RG_1 and RG_4](https://github.com/UOR-Foundation/uor-framework/blob/v0.5.2/spec/src/namespaces/op.rs#L12088-L12168) to weight access. For each call the linker unions the direct operand roles at the result positions used by the requested observation. Two results with the same type can require different operands. The [relation compiler](context/system/relations.mjs) derives the roles from the released decoder programs. The [operation linker](context/system/workloads.mjs) resolves the live output positions before it grants access. The kernel receives a constant set of permissions. The binding table for the current layer determines which of these roles exist at that site. A lookup must satisfy both checks before it reaches the product cache, parameter cache or physical reader.

The [scope compiler](context/system/scope.mjs) resolves the typed delegations declared in `equivalence.substitutions.scope.domain`. For an observation $o$, let $D(o)$ be the union of the direct reads of its live calls and $C(o)$ the set of observations they invoke. The reservation covers $R(o) = D(o) \cup \bigcup_{c \in C(o)} R(c)$. Each call keeps only its own direct rights. The compiler resolves children before parents, merges shared roles once and rejects cycles. The [reservation planner](context/system/geometry.mjs) uses these sets with the physical shapes at each site. Boot preparation combines the roots with the activation boundaries and leaves conditional or strided operands to their declared consumers.

The demand address binds each observation's signature, ordered call occurrences, live result positions and types, direct reads, nested targets, resolved roles and activation boundaries. The [independent reader](context/tests/scope-flow.mjs) reconstructs use from the generated Rust and walks the admitted edges from each root to check the planning sets. The [Lean laws](context/tests/Scope.lean) establish the least closed reservation, exact coverage in a valid dependency order, separation of read authority and rejection of cycles. They assume the declared edges and direct reads describe the calls. The Rust receiver and numerical implementations remain trusted. The continuation check still requires the earlier workload projection to match byte for byte when transferring across this change.

For example, `advance_state` can produce updated state and attention values. When only state is demanded, the call retains the key, value and recurrent update roles. It cannot bind the separate query, output or feed-forward matrices. A fused coefficient block needed to update state remains accessible as one encoded operand. Embedding, head projection, prediction and checkpoint replay have separate scopes. The runtime does not interpret ontology documents or enumerate model coefficients to authorize a call.

Routing further restricts each admitted expert operand. The routing relation supplies one selection for the gate, up and down projections. Planning validates the domain and stride and replaces each multi-expert descriptor with the selected offset and length. The down projection receives its planned operand through the linear graph edge. Adjacent slices may share a transfer, while each numerical consumer receives just its own rows. Residency and physical adjacency confer no additional access.

The Lean checks `Prism.working_set` and `Prism.expert_separation` establish the set and interval laws under their stated assumptions. The graph tests check actual emitted roles and the Rust tests exercise binding, alias rejection and routed spans. These checks cover the decoder's operand interface. Trusted Rust providers still run with board privileges. The laws do not certify arbitrary provider code or establish a minimum physical memory requirement.

## Image placement from linked demand

Both build paths lower the platform's section and ownership relations through [the same linker generator](context/system/layout.mjs). The QEMU virt ABI supplies the RAM origin, the reserved firmware prefix, AAPCS64 stack alignment and the reset entry. The loadable sections determine the rest. The linker reserves a zero-file-byte primary stack for reset. Its upper boundary is the end of the last loadable memory segment, including zero-fill. The [launcher](context/system/board.py) checks the executable entry, ordered extents and stack section. The [topology binding](context/system/topology.py) adds one read-only ELF load segment for the limit, configuration, actual CPU and device map, and length-delimited payload. The block contents belong to that boot and topology. A different machine must bind its own bank. The ELF read-only flag describes the loader contract. The guest does not enable hardware memory protection.

The board declares the field domains, immutable lifetime, and reservation in `execution.bank`. Its [compiler](context/system/bank.mjs) derives the address terms and requires exact equality with the admitted `bankProjection`. The [host loader](context/system/topology.py) evaluates those terms over the scattered fields before writing the ELF. The generated guest evaluates them against the sealed memory segment before creating slices or opening the heap. The count for each vector is a separate checked word. Affinities use machine words, while the device map and payload use bytes. The external configuration length comes from the linked application. Changing a local count name preserves the emitted reader. A missing term, late bound, unknown unit or unowned count prevents compilation.

The initial trusted read covers only the supplied upper bound. The loader establishes the first word, bank origin, authentic topology and immutable backing. Each further read requires a checked end within that bound. The target also checks the signed slice limit. The [runtime](context/src/runtime.rs) still binds the raw memory primitives, initializes the heap and activates devices. The worker table consumes affinity words directly without a temporary vector. Boot-only consumers may have no linked release entry. The [audit](context/tests/partition.py) checks the actual guarded allocation paths. [Program linkage](context/tests/programs.py) independently demands release capability for every owned intermediate or result.

Let E be the first address after the immutable bank, A the ABI alignment, D the linked stack demand and W the discovered CPU count. Round E and D upward to multiples of A. The heap starts at the rounded E plus (W−1) times the rounded D. Worker stacks occupy that interval in affinity order. The owner is already executing on the linked stack. A grant that leaves no heap is refused before launch. The CPU team still starts secondary processors only as independent work appears.

[Lean](context/tests/Placement.lean) proves non-overlap and minimal extent in this aligned per-affinity domain. [Independent checks](context/tests/placement.py) compare the ELF program headers with the stack symbol, linked section size and physical trace. The proof assumes the workload's declared stack size suffices. It does not infer maximum machine-code call depth or bounds for future heap demand. The allocator can introduce alignment gaps after boot.

[Bank proofs](context/tests/Bank.lean) cover the alignment minimum, bounded element reads, adjacent spans, remaining stack reservation and checked address addition. The [ABI oracle](context/tests/bank.py) independently serializes each input and compares the emitted Rust reader and the host evaluator against explicit offsets. The [flow verifier](context/tests/bank-flow.mjs) starts at the observations and reconstructs the required count intervals and publication dependencies. See the [paired measurements](context/tests/qualification.md#dependent-boot-bank-comparison).

From `bare-metal/context`, build and test a single-file diskless guest with the same prerequisites as the [diskless test](#reproduce-the-diskless-test). Choose an unused output path.

```bash
python3 -B tests/diskless.py /tmp/prism-linear.elf
```

The test derives the smallest whole-MiB grant with room for the linked image, topology, stacks and a nonempty heap. It places the ELF alone in a temporary directory and submits a two-layer matrix computation through the serial port. The printed launch arguments identify the exact topology and filename. The file contains the linked matrix program. Matrix coefficients arrive in the input frame. The [recorded test](context/checks/frames/diskless.json) used six emulated CPUs. That grant is specific to the fixture and host.

The decoder uses the same placement rule. Its weight and continuation stores are still external. The [footprint check](context/tests/footprint.py) counts the distinct encoded pages in the admitted branches and the unconditionally mapped subset from the firmware's embedded digest directory. The count measures the present page representation. Deriving a smaller exact representation requires additional equivalence evidence.

## Frame compilation and source identity

The board's `execution.frameUnit` specifies the target, freestanding environment, compilation inputs, dependency relations and configuration export. The [unit compiler](context/system/unit.mjs) starts at the demanded configuration value and resolves the modules needed by the observation. It orders independent inputs canonically and rejects unknown names, cycles, missing edges, surplus bindings and incompatible linkage. The model supplies roles. Only the checked AArch64 Rust ABI supplies identifiers and target syntax. The loader and compiler agree on one read-only configuration word.

The [link driver](context/system/model.py) binds each logical origin to a concrete source directory at build time. Runtime sources belong to `context` and the emitted unit belongs to `frame`. A generated path can have both physical prefixes when the output is under the checkout. The more specific root is mapped last so it wins the Rust prefix resolution. The temporary path no longer becomes part of source locations recorded in the ELF.

The [artifact audit](context/tests/programs.py) compares the export symbol, section bounds, loader reading and file-backed read-only segment. The clean rebuild independently links every observation under the checkout and in a separate temporary directory. The [workflow verifier](context/tests/observations.mjs) binds each program address to its ELF, ownership audit and dependencies. These checks concern compilation and linkage. The Rust target, runtime modules, linker and their lowering implementations are still trusted. The [input inventory](context/checks/boundary.json) identifies the source boundaries.

## Independently addressed diskless workload

The [signal model](context/examples/signal.json) has a separate Console admission and Wasm emission. Its execution contract names the board model address and the signal capability. The diskless linker checks both addresses, validates the emitted lifecycle against the pinned SDK and resolves one observation. The signal model declares its own checked integer operations over signed bytes. The same compiler derives the operations and composes the selected graph. No Qwen disk, weights, tokenizer, context device or Cargo build is required.

Use the full harness checkout with its pinned Node dependencies, Rust AArch64 bare-metal target, Python and QEMU. From `bare-metal/context` run

```bash
node tests/contract.mjs
python3 -B tests/workloads.py 128
python3 -B system/model.py /tmp/variation.elf \
  --observation signal moments variation \
  --model examples/signal.json "$(cat examples/signal.kappa)"
python3 -B system/model.py /tmp/energy.elf \
  --observation signal history output \
  --model examples/integral.json "$(cat examples/integral.kappa)"
```

Use a trusted model address obtained independently of any untrusted evidence. The example includes its address as a release input. The guest's PROGRAM receipt binds the lifecycle, physical platform and workload addresses, capability, selected observation, numerical signature and exact generated numerical and transport bodies. The linker takes a receipt and a result, then stages its own emitted Rust in a private build directory. The receipt excludes transitive source dependencies and compiler inputs. Verify the complete firmware separately.

```python
from pathlib import Path
import sys
sys.path.insert(0, 'system')
from model import run

data = bytes([2, 255, 5, 9])
for event in run(Path('/tmp/variation.elf'), 128, b'', [(len(data), data)]):
    print(event)
```

For the signed samples 2, −1, 5 and 9, the three observations are sum 15, energy 111 and variation 219. Variation is the sum of squared differences over unordered sample pairs. The model computes it from the sample count, sum and energy. The independent test uses the pairwise definition. The frame tag carries the sample count. A wrong count cancels the frame and the next request can proceed.

A new graph can compose indexed expressions over admitted primitives without editing the runtime. A new physical effect or numerical primitive requires a separately verified compiler binding. Workloads are linked ahead of boot. Frames carry input data only. The admitted provider grants 64 KiB of stack per CPU for these examples. This grant still requires independent stack analysis. The example VM size is a test setting.

## One GiB instrument trial

The [signal model](context/examples/signal.json) observes the sum of squared differences over every unordered pair of signed samples. [Lean](context/tests/Moments.lean) proves that for any integer list this equals its length times the sum of squares minus the square of the sum. The admitted observation already expresses this sufficient representation. Discovering the identity from an arbitrary pair loop remains outside the compiler.

The [test](context/tests/standalone.py) chooses the shortest byte stream with more pairs than the specified machine has bytes. The calculation involves 1,073,767,311 pairs from 46,342 input bytes. The independent oracle counts pairs by value multiplicity. The test checks signed intermediate bounds, compares the linked image with its program receipt, boots from an isolated directory with just the ELF and checks repeat, changed final sample, malformed input and recovery. The [record](context/checks/bank/standalone.json) includes the exact launch arguments, boot address range, request times and lifecycle. Boot reservation covers the linked image, boot data and stacks through heap start. It excludes dynamic peak occupancy.

This is a large mathematical domain with a small sufficient input. The run makes no claim to have streamed a GiB, compressed arbitrary independent data, or run the reference decoder in that physical budget. See the separate matrix trial for serialized input larger than guest RAM.

## Frame ownership and demand

The [frame compiler](context/system/frames.mjs) resolves the typed relationship between a serial stream, an observation and the owner of each extent. The [board](context/system/board.json) grants operations, precision, exclusive input, disjoint parallel outputs and a joined borrow. A scalar observer declares one logical span. The consumer graph determines which bytes must coexist. A collection widens signed input into owned state. A map divides a stream into complete rows, and a fold replaces its carry after a successful map. The linker verifies all reachable observations against the indexed port signature and rejects unowned stream reads, unused equations, incompatible updates, unavailable precision and unresolved observations.

For an observation over an exclusive signed byte stream, the [linker](context/system/operators.mjs) inspects the live operand edges. Each input consumer must use the same ordered coordinate and depend only on the current sample, the domain size and its own previous state. The [indexed compiler](context/system/indexed.mjs) derives initialization, simultaneous update and result expressions from the same typed reduction. An ordinal admits one read. Its value supplies every independent carry before advancing. Subsequent scalar operations run in dependency order after the last read. A size-only observation still consumes its frame. If a later pass needs a value computed over the full input before it can reread the samples, the plan retains the span. This choice precedes execution. An insufficient grant fails admission and a failed reduction publishes no partial value.

[Lean](context/tests/Cursor.lean) proves concatenation, fusion and joint failure for pure ordered reductions with optional results. For fixed transition semantics and domain, equal complete carries imply equal results on every common suffix. Conversely, any exact representation with `b` bits can distinguish at most `2^b` pairwise distinguishable histories. This bound assumes that the representation includes all future-relevant information, including any external state. The theorem gives a necessary capacity condition and does not claim the emitted state is minimal. The [differential test](context/tests/cursor.mjs) compiles the emitted observation and checks duplicate demand, independent carries, a dependent pass, overflow and read interruption. The [paired guest trial](context/tests/qualification.md#ordered-input-comparison) checks two different observations on serialized input larger than total guest RAM. The proof covers the algebra. The compiler, UART, target code and stack use require separate evidence.

The [bank workload](context/examples/bank.json) maps the [prefix-energy equation](context/examples/integral.json) independently over rows. The tag gives the row count and a little-endian word supplies the width. The [program receipts](context/checks/frames/programs.json) show the same numerical body for the two workloads and different transport bodies. To link the mapped observation, run

```bash
python3 -B system/model.py /tmp/bank.elf --observation bank history output \
  --model examples/bank.json "$(cat examples/bank.kappa)"
```

For positive row width `w`, the owner first reserves the output while retaining any current carry. With `r` rows, `p` available CPUs and `b` bytes in the unallocated suffix, the largest admissible simultaneous group is `min(r,p,floor(b/w))`. Each group borrows exactly its row bytes. The boot CPU fills the pinned span directly from UART. All consumers join before the next read. The last group can be shorter. Invalid sizes, arithmetic overflow, unread input or insufficient space for a complete row reject the request. No partial results are published.

The [Lean proofs](context/tests/Frames.lean) establish the bound, progress, disjointness and partition identities. They assume a pure observer and a sound byte grant. The [guest comparison](context/tests/qualification.md#diskless-frame-comparison) tests the physical implementation. This local objective maximizes simultaneous consumers and then minimizes occupied input bytes. It does not price synchronization or reclaim free blocks below the heap frontier. Scalar spans, live carries and complete result vectors still have to fit.

## Model contract

The diskless compiler generates `App` and its `Model` implementation. The linker accepts no caller-supplied workload source. The separately pinned interrupt diagnostic uses an exclusive test entry. The full decoder retains its own adapter. These guests have board privileges, so build only with trusted tools and verified inputs.

- `CONFIG_BYTES` describes the immutable configuration carried at boot. The diskless compiler writes the length into the ELF. The launcher checks it before starting QEMU.
- `STACK_BYTES` is the minimum stack reservation per CPU for the linked code. Each stack must fit the board profile. The board derives execution width from the CPU affinity list.
- `bind(config, payload)` receives the fixed configuration and a length-delimited immutable byte slice directly from the boot bank. The current generated frame contracts require an empty configuration and payload. The Qwen launcher omits the chat prefix for raw inference. Use the launcher and firmware from the same build.
- `bind` constructs the model instance once. Each call to `execute` receives one frame and the lifecycle state. Return a rejection before committing any effects of an invalid request. The runtime drains unread bytes on rejection and verifies full consumption on success. `unbind` releases the instance at orderly shutdown.
- The wire format is two little-endian 64-bit integers, payload length and model-defined tag, followed by the payload. Two zeros request shutdown. Use `Frame::read` to consume successive pieces or `collect_bytes` for a contiguous input.
- Dispatch before numerical work and Confirm only after the result is valid. Return an error while Running if the operation fails. The runtime settles a rejected operation through Reject and an invalid frame through CancelActive. Only a successful request receives Finish. `team::run(n, kernel)` partitions independent work into disjoint index ranges and joins before returning. Keep ordered reductions together. Workers borrow storage owned by the boot CPU. They cannot allocate, perform nested dispatch or own the devices. Additional CPUs start on demand, release all borrowed state at frame settlement, sleep across frames and power down at provider shutdown.
- The amount of work fits the address space of the board and the resources granted to the implementation. A streaming model can consume many successive pieces. The Qwen adapter still requires a contiguous text request and enforces its model context.

## Completion and ownership

The boot CPU owns the queues and the heap. GICv3 redistributor addresses and block interrupt assignments come from the QEMU device tree. A worker sleeps on its private interrupt when no job is available. The owner can retract an unclaimed job. When a worker has claimed the job, the owner atomically registers for completion before sleeping. Only one worker at a time can owe the owner a wakeup. The caller retains the job storage until all borrowers finish. A disk transfer still checks the used index, chain, status and length. The launchers suspend their own VM while waiting for the next request.

## Reproduce the diskless test

From the repository root on Linux, use Python 3.10+, Node 22.15+ with the pinned repository dependencies, Rust with the AArch64 bare-metal target, and QEMU with multithreaded TCG in PATH. The argument is guest RAM in MiB.

```bash
cd bare-metal/context
python3 -B tests/models.py 128
python3 -B system/model.py /tmp/prism-linear.elf \
  --observation linear matrix output \
  --model examples/linear.json "$(cat examples/linear.kappa)"
```

The diskless compiler verifies the same pinned Console evidence and SDK projection as the full build. The full build and `node tests/contract.mjs` additionally execute the Wasm and Rust transition checks. The diskless test builds without Cargo dependencies, GGUF, a tokenizer, a prefix or VirtIO storage. It exercises different widths and depths, malformed frames, checked overflow, recovery and shutdown. It compares results to independent Python arithmetic with the available CPU set and again with one CPU when multiple cores are available.

Use `system/model.py` as a library to run the diskless image. The following input supplies the signed byte vector [1, 2] and a two-row matrix. The tag identifies the input width. Each matrix starts with a row count followed by its signed byte coefficients in row order. Its output width determines the next layer's input width.

```python
from pathlib import Path
from struct import pack
import sys
sys.path.insert(0, 'system')
from model import run

payload = bytes([1, 2]) + pack('<Q', 2) + bytes([1, 0, 0, 1])
for event in run(Path('/tmp/prism-linear.elf'), 128, b'', [(2, payload)]):
    print(event)
```

The expected result is `VALUES [1, 2]`. The host and model must agree on the frame grammar. The supplied launcher is sequential and expects the model to consume its input before emitting a large response.

## Checkpoint compatibility

The [typed continuation contract](context/system/continuity.mjs) generates the record encoder and decoder together. `SURFACE` identifies the running build. `PRODUCER` records which build wrote a restored checkpoint. `CONTRACT` binds the numerical and causal program, wire format, model, addressed operands, authority and implementation evidence in `.local/system/continuation.json`. These identities serve different purposes. A replacement provider must pass fresh admission. Changing only a launcher or worker count need not invalidate verified numerical state. A changed grant, trusted guest implementation, wire or numerical dependency changes the contract. Older checkpoints without producer metadata require their original firmware.

On startup the guest restores ordered tokens, pending continuation, recurrent state, incomplete tails and the directory of sealed extents. Complete KV groups retain their addresses. Their contents are checked on first demand, including during a dense traversal. A sparse observation resolves its selected groups. A damaged deferred group fails at consumption. Successful startup alone does not attest to every deferred byte. The checkpoint digest checks integrity relative to the supplied root. Keep the session and its root under trusted storage ownership.

Benchmarks in the original [firmware notes](context/README.md#measured-results) describe the earlier build. Compare scores, measured component times and workload before attributing differences to scheduling.

### Continuation across equivalent representations

The decoder's [equivalence declaration](context/system/decoder.json) identifies the contract field, the finite group axis and the observations that specialization must preserve. This follows the change of view in [UOR Reader, Chapter 18](https://afflom.github.io/uor-reader/chapters/18/) and the preservation condition in [Chapter 30](https://afflom.github.io/uor-reader/chapters/30/). A change in addressing may preserve an observable computation. The compiler needs evidence for the particular transformation.

The [residue compiler](context/system/residues.mjs) represents a packet's immutable views directly and can factor the same partition into a symbolic group coordinate. The [verifier](context/system/equivalence.mjs) reads each emitted form back into an ordered tree of accesses. It expands only the packet coordinates. The consumer stays universally bound. Field geometry, lane, coefficient, activation, gain, join tree, numerical bounds and wire dispatch must agree. Missing reads, foreign syntax and excess terms prevent admission. Only the specialized form is linked. The factored form supplies a witness for checkpoint compatibility.

The [linker](context/system/emit.mjs) derives each admissible contract from this installation's state inputs. It uses the original wire codec for the identity of stored bytes and independently checks the resolver-bearing codec. Each member retains the weight root, causal relations, grant, numerical expressions and all other trusted artifact digests. Changing these inputs recomputes the entire class. The normal member uses the fully bound packet coordinates. There is no list of accepted releases. The compiler constructs the members before boot and their number is independent of checkpoint count.

On restart the archive verifies the addressed root. The generated guard checks the stored contract against the derived class before decoding history. It reports the original address as `PREDECESSOR`. The producer and original bytes remain unchanged. New results carry the current producer and normal contract. [The live comparison](context/tests/qualification.md#verified-continuation-comparison) exercises continuation from a different representation and rejection of a foreign contract.

[Lean](context/tests/Continuation.lean) proves equality of the reads and preservation of the ordered tree under any fold. Separate laws show substitution within a class and exclusion after a common dependency changes. The proofs assume faithful record encoding. They do not certify a hash implementation, Rust compiler, arbitrary alternate kernel or externally supplied root. The [workflow reconstruction](context/tests/equivalence-flow.mjs) uses independently derived flat coordinates. The [guard tests](context/tests/guard.mjs) compile the generated membership test and record codec together. Checkpoint orchestration, archive access, storage ownership and the linkage from emitted Rust to native instructions remain trusted boundaries.

### State recording and replay

The [admitted causal product](context/system/decoder.json) connects the released programs to their state storage through `execution.equivalence.substitutions.successors`. An edge identifies the input state, the ordered operation that produces its successor, its operand addresses and its target. The [resolver](context/system/successors.mjs) checks the state type at both ends and rejects multiple writers, unconsumed fields and unsupported ownership. The resolution address covers all seven writes, their record layouts and their ordered effects. It is separate from the identity of a particular conversation.

Two programs can share an initial segment when they write the same typed coordinates from the same ordered payload. Each retains its own operation provenance. In the current decoder the indexed observation shares the ordered key/value append with ordinary attention. The index update depends on that append. A different first effect or a change in operand order prevents this factoring.

The [physical lowering](context/system/records.mjs) derives record constructors from ownership and field order. It moves values with no remaining consumer, copies borrowed vectors and joins the two encoded slices that form one row. The [stage compiler](context/system/machine.mjs) uses the same columns to derive the storage charge, length checks, variant checks and replay writes. The current physical carrier supports two stage variants and one separately selected sequence. The abstract resolver can describe a larger family. The adapter rejects a family it cannot represent.

The compatibility proof expands every generated writer at its unique use and checks both the caller and the remaining stage code against the previous authenticated artifacts. The [separate reader](context/tests/recording-flow.mjs) decodes the emitted Rust parameter types, ownership operations, field positions and call arguments to reconstruct those same bytes. The compiler then derives the historical contracts again from the current operands, grants and numerical semantics. Neither an old digest alone nor agreement on one output grants access to state.

The [Lean laws](context/tests/Successors.lean) establish composition of ordered effects, lossless pair recovery, replay from a sufficient record and the history suffix needed for a later window. The replay law assumes each recorded update realizes the corresponding fresh transition. [Instrumented tests](context/tests/recording.rs) exercise the generated Rust including different replay boundaries. The [firmware comparison](context/tests/qualification.md#causal-product-comparison) checks real score digests and cross-version restoration. These checks leave numerical calls, record acquisition and parts of the state sinks within the trusted implementation.

## Ordered domains and causal restoration

The [walk relation](context/system/decoder.json) under `execution.equivalence.substitutions.walk` defines the stage and prefix domains, the observations requested at each coordinate and the order of effects. [The ordered product compiler](context/system/chain.mjs) checks the arguments and result of every term, lexical scope and the carried state of each fold. It emits Rust against a [physical vocabulary](context/system/walk.mjs) of typed fields, borrows and primitive calls. The same compiler lowers a [separate ordered difference](context/tests/walk.mjs) over a suffix of integer samples without any stage, path, token or neural operation.

For a nonempty input of width `n`, a stage with a dependent successor supplies all `n` rows. The last stage supplies the final row for a readout and no rows for an advance without readout. All three cases still update state at every position. The model expresses this as one requested suffix. Its symbolic support determines the live observation used for pricing. The same term gives the physical frame its output count. Each state implementation receives the checked difference between the input width and that count. A conditional side input and a phase interval are demanded through their own predicates.

The linker checks that each physical coordinate owns the corresponding state, every port is priced and the phase and recurrence domains agree with the schedule. A runtime shape check precedes the paired traversal so a short state enumeration cannot silently shorten execution. The [laws](context/tests/Walk.lean) prove that a skipped observation preserves the entire state fold, that its remaining results are exactly the ordered suffix and that matching domains have full paired coverage. Two further laws establish that resuming at a sufficient predecessor preserves the outgoing state and observed suffix and that accepted coordinates form a prefix when an effect refuses a transition. They assume a transition whose state effect is independent of whether its output is observed. The provider must establish that requirement for each realization.

The restoration fold starts at the supplied live predecessor or the root. It validates the existing history against the requested branch. For each remaining coordinate it resolves the exact parent and token, applies the recovered state and then publishes that token. The resulting parent must equal the requested tip. A missing edge or failing update cannot publish the failed coordinate. This is per-coordinate ordering and does not imply rollback of earlier completed updates.

The [independent reader](context/tests/walk-flow.mjs) consumes concrete operation tokens in the linked Rust alongside the declared relationships. It reconstructs the type trace, links each effect to its dependencies and verifies the complete machine artifact against its authenticated predecessor. This substitution requires identical executable bytes for that module. A different physical realization would need a new equivalence argument. [Event tests](context/tests/walk.rs) evaluate the generated methods over separate state families and mixed schedules, including repeated tokens with different parents and rejected transitions. The [guest comparison](context/tests/qualification.md#ordered-domain-comparison) checks the released numerical paths separately.

## Sequence construction and generation

The [region compiler](context/system/regions.mjs) accepts an observation and an unordered collection of lexical definitions. A node names the effect it follows. The compiler walks the demanded chain, rejects cycles and disconnected operations, and resolves operands in their lexical scope. A branch can end a path or return its live capability to a join. Both continuing paths must return the same capability. An optional value can be bound only on its defined path, or projected with an explicit exit for absence. A feedback edge must restore the capability at recurrence entry. This checks structural closure. It does not imply that arbitrary recurrences terminate.

The [decoder admission](context/system/decoder.json) uses those relationships for construction, input advancement and the generation loop. The [binding](context/system/frontier.mjs) checks the source index, coefficient axes, lookup, broadcast and readout domains against the compiled projections. It also resolves the declared dispatch and confirmation effects against the admitted lifecycle table. The provider fixes the method signatures and primitive calling conventions. The dependency edges determine the sequence of operations.

* A new sequence has an independent state for every admitted stage. Only supplied coordinates become history.
* Each pass takes the smaller of the remaining suffix and the capacity reported for that pass. The workspace charge depends on the admitted width and whether the pass must produce a readout. Each earlier pass advances state, confirms the work and carries the exact next coordinate.
* With no new input the existing readout can satisfy a prediction. During generation only a result needed as the next predecessor enters history. The last prediction belongs to the caller. A branch with no next value exits after confirmation.

[Lean](context/tests/Frontier.lean) checks ordered state composition, suffix coverage, the observation boundary and progress under positive capacity and an admitted output extent. [Generated-method tests](context/tests/frontier.rs) instrument the primitive effects. A separate [integer recurrence](context/tests/frontier.mjs) uses the same compiler with checked arithmetic and no decoder vocabulary.

For the initial substitution, the [independent reader](context/tests/frontier-flow.mjs) reconstructs the prior caller, compares all extracted target tokens against its authenticated source, and reads back the linked operation and branch traces. This preserves the proven state type while changing the physical identity. It cannot authorize an algorithm change on the strength of matching method signatures. The [comparison](context/tests/qualification.md#causal-region-comparison) reports both processor targets and continuation checks.

## Request resolution and path ownership

The [admission](context/system/decoder.json) extends the same region language to both request entry points. Direct continuation consumes a supplied suffix. A request naming an absolute history must first establish a valid predecessor. The graph checks the input and output extents before taking the path store. A request with no explicit output limit uses the remaining model domain including the last observable position.

The [compiler](context/system/regions.mjs) combines the processing phase with ownership of an exclusive resource. Acquisition transfers a resource from its owner to an operation. Dispatch and confirmation change the processing phase while preserving that lease. The guard of a conditional cannot transfer ownership. A branch can leave a retained chain only while the lease and phase agree with loop entry. Every continuing path through that chain must bind the next optional pair. A return or an error propagated from a checked expression requires the caller's original authority. These rules also compile a checked integer sum that borrows a vector, consumes values through a delimiter and returns the unconsumed suffix.

The absolute request uses three different kinds of evidence.

* Live state is usable when the current history is an exact prefix. A shorter request cannot rewind a recurrent state by shortening its list of coordinates.
* A retained view permits the numerical readout at its own coordinate. The new result determines which child can be consulted. If all requested observations are available, the live branch can remain undisturbed.
* At an unresolved successor, the requested branch determines whether to keep or reset live state. Only the gap after the live coordinate is restored from retained transitions. Generation consumes the unresolved suffix with the remaining output extent. The recorder can start from a tip only at an exact boundary. Settlement trims the path store against the provider budget and returns it to the owner.

The [proof](context/tests/Frontier.lean) establishes an output identity for arbitrary deterministic ordered updates, views and choices. Its premise requires evidence at the exact successor after each observed choice. Equal immediate results do not prove this premise. The [branch differential](context/tests/branches.rs) uses the real path store, recording code, generated restoration loop and all five entry and generation methods. Its integer state has a separate closed form and deliberately admits collisions at readout. The [CPU measurements](context/tests/qualification.md#request-branch-comparison) exercise the numerical decoder separately.

### Interned ancestry

The preceding [qualification](context/tests/qualification.md#interned-ancestry-comparison) contains 926 operation identities, 1,432 edges and 31 outputs. Prism Console verified all eight [workflow checkpoints](context/checks/ancestry/physical-flow.json) without contradictions.

The [admitted graph](context/system/decoder.json) under `equivalence.substitutions.ancestry.domain` defines the nine methods of the [path carrier](context/src/paths.rs). Its [vocabulary](context/system/ancestry.mjs) binds typed terms to container operations. The [region compiler](context/system/regions.mjs) can split an optional product into a borrowed coordinate and the remaining input, follow an absent branch, and inspect an ordered frontier before deciding whether to remove its first element. The graph defines the update order and the conditions for stopping.

Within a single program, arithmetic and reset scope, the identity of a child is its exact parent and symbol. A new child gets a checked, increasing coordinate. A repeated child retains its coordinate, state and charge. A later terminal observation can enrich that state. If an observation already exists, publication compares its length and every binary32 word, including signed zeros. The caller must provide a deterministic transition from the same parent. This comparison alone cannot establish state equivalence. Coordinates are local handles. Only a separately verified continuation contract permits crossing a provider boundary.

Resolution records the matched tip and the predecessor at the live boundary in one walk. A child without an observation can be traversed internally. It cannot satisfy the final observation. Access updates the epoch even in that case. Under memory pressure the smallest access epoch leaves first, with newest birth first on a tie. A protected newest epoch stops removal, even if the charge still exceeds the grant. The [recording caller](context/src/transition.rs) must check the residual charge before admitting a new entry.

The [Lean proof](context/tests/Ancestry.lean) assumes increasing birth along edges, monotone epochs and traversal through ancestors. It proves that publication from a current predecessor and access preserve the order, any permitted sequence of removals preserves prefix closure and protected entries, and a protected minimum rules out an older victim. These obligations apply to the observation and publication protocol. The proof does not verify Rust collection internals or the caller's capacity estimate.

The [independent reader](context/tests/ancestry-flow.mjs) recovers the emitted graph from the linked program and checks the previous [implementation](context/checks/cutset/paths.rs) against its archived address. A new graph and matching new hashes alone cannot establish continuation compatibility. The [differential](context/tests/causal.rs) reconstructs accounts from complete event histories. Another [region graph](context/tests/ancestry.mjs) uses a time-ordered queue to admit corrections through an inclusive horizon. See the [paired firmware trials](context/tests/qualification.md#interned-ancestry-comparison) for the separate execution evidence.

## Conditional demand and evidence

A computation can supply a typed region to a consumer that has the authority to determine which inputs are unresolved. Its formal parameters describe the missing operands. A separate capture list identifies the already established dependencies it can use. The [region compiler](context/system/regions.mjs) checks their types, rejects unused or ambiguous bindings and requires the nested computation to settle in the incoming lifecycle phase. The region exists only at the consuming edge. The same rule works for checked integer differences and for a numerical observation.

The [reference admission](context/system/decoder.json) binds the observation to a contraction over the input axis and an ordered reduction over its output. The compiler checks the coefficient grant, coordinate order, reduction axes, numerical domain and rank program. The executable owes a result for every request, including one satisfied by a prior result.

1. Plan the operand, obtain the input identity and charge the requested work. The resolver sees the operation, input identity and expected output extent.
2. On a miss, evaluate the contraction and reduce its finite scores. The admitted order breaks equal scores by the lower coordinate. The result includes the extent, coordinate and digest of the original ordered scores. A hit consumes all three together. No score reconstruction or hashing is due on a hit.
3. A canonical byte view borrows an initialized primitive vector when its byte order matches. The pointer and length must come from the same vector. On a target with opposite byte order, conversion produces the same wire representation. Only the immediate digest consumer has access to this view.
4. Check the extent, confirm work and report the observation. A terminal coordinate ends delivery. Any other coordinate must have a nonempty representation before it reaches the consumer.

The [independent reader](context/tests/frontier-flow.mjs) reconstructs the nested sources, captures, rank reduction and lifecycle edges from the physical program. It compares the extracted operations against the previously admitted caller and [selection implementation](context/checks/branch/selection.rs). The latter file is archival evidence and is never linked into the product. [Lean](context/tests/Frontier.lean) proves observational substitution under the premise of a valid retained result and proves the selection law for a total transitive ordering. For an ordered batch, composition yields the requested observations exactly when the newly supplied results are the evaluations of the missing subsequence in order. This statement assumes validity of every hit and covers both empty and mixed subsequences. The [executable differential](context/tests/readout.rs) separately checks the finite numerical domain, signed zero, byte order, reuse, rejected inputs and terminal behavior. See [measurements](context/tests/qualification.md#conditional-observation-comparison).

## Ordered product resolution

The [provider model](context/system/decoder.json) declares seven graphs in `execution.equivalence.substitutions.products.domain`. The [compiler](context/system/resolution.mjs) supplies calling conventions and the primitive vocabulary. The region language supplies iteration over a typed domain, a complete partition of sum variants, branch-local values with a common result type, scoped functions and explicit replacement of an earlier binding. Independent definitions can be serialized in any order. The declared predecessor edges determine evaluation order.

The resolver operates on a nonempty sequence of distinct owners within one authorized store. The caller partitions equivalent consumers before resolution and expands their results afterwards. Its identity includes the operator and the exact input representation. Separate operators can have the same offset. The [product store](context/src/reuse.rs) distinguishes a matrix result, a composed result and a reduced observation. Equal immediate token choices confer no authority over other computations.

| Established results | Work owed by this request |
| --- | --- |
| None | Borrow the original ordered inputs and return the evaluated vector directly. |
| Some | Gather only the gaps between increasing hit positions. Evaluate that subsequence once. Restore the original order by consuming the hit and computed streams. |
| All | Deliver the established values and record the skipped operand extent. |

Each unresolved input must have a corresponding result. Each result must have the declared extent before it can enter the store. Projection delivery checks every row width and rejects nonfinite values. An enclosing composed computation already owns its inner projections, so it evaluates their numerical dependencies without inserting a second result under the same authority.

The retention budget is the available discretionary capacity less the outstanding reservation and committed history. Each subtraction saturates at zero. Existing resident charges are accounted for in the store. The incremental charge includes a shared input only on its first retained result. Settlement releases products before returning the arena. The current per-input quote divides measured stream ticks by the number of unresolved inputs. The quotient discards a remainder smaller than the input count. It cannot distinguish the costs of unequal inputs or represent whole-request latency.

[Lean](context/tests/Resolution.lean) checks strict index order, gap reconstruction, cardinality, agreement with direct evaluation under valid hit evidence, the charge inequality and the division remainder. The [independent inverse](context/tests/resolution-flow.mjs) recovers the previous caller and method bodies, reads the linked Rust against the declared graph and verifies the settlement phases. Retaining the prior state contracts requires agreement of both projections. Neither the archived source nor the test reader participates in numerical execution.

## Shared backing and result lifetime

The [admitted store](context/system/decoder.json) declares nine graphs under `execution.equivalence.substitutions.residency.domain`. They supply the lookup, accounting, admission and settlement methods used by the ordered resolver on Linux and AArch64. [Typed lowering](context/system/residency.mjs) supplies field and operation signatures. [Regions](context/system/regions.mjs) order the dependencies. An exhaustive partition gives each arm a local payload and requires a common result type and compatible exit phase. An ordered drain consumes one element per iteration and removes the queue from the body's scope, so that body cannot put elements back into the queue.

Within one store, input identity follows the exact encoded representation. Each owner has a separate map from operator identities to results. An operator may have results for many different inputs. The accounting has two related invariants.

- The store charges the backing of each nonempty owner once. It charges each live result separately. Removing an observation returns its backing charge only when that owner becomes empty.
- An operator remains available while any owner has a result for it. The operator count changes on publication and withdrawal. A successful lookup changes reuse evidence without changing occupancy.

For a result charge `r`, additional backing charge `b` and available capacity `a`, the graph first checks `r ≤ a`, then `b ≤ a − r`. Only a feasible candidate reaches the cost comparison. The price operation compares measured saved work with restoration at the same byte volume. It declines retention without a positive restoration sample. Acquisition, result publication, reference counting and charge updates follow in order. An existing input incurs no second backing charge.

At settlement the graph first advances the epoch. A store that fits needs no ranking. A zero grant clears the indexes. Under partial pressure the graph reserves one borrowed row per live result, using the sum of the operator counts. It orders the sufficient prefix before mutating either index. Only the operator and the shared key survive the conversion to withdrawal coordinates.

| Quantity | Meaning at the settlement boundary |
| --- | --- |
| `t` and `u` | Measured execution ticks and recorded uses |
| `r` and `b` | Individual result charge and shared input charge in bytes |
| `n` | Number of live results using that input |
| `a` | Epoch distance from the last access, positive after advancing |
| Priority | `t × u × n / ((r × n + b) × a)` |

The lowest priority leaves first. Equal rates use the earlier access epoch, then the enumeration order. The fraction assigns each result exactly `b / n` backing bytes for comparison. Each removal subtracts the full result charge and returns the actual backing charge only on the final withdrawal. The earlier ranking rounded each share up, scaled the numerator with saturation and discarded fractional priorities.

The [order compiler](context/system/rational.mjs) bounds every factor before lowering. It compares rows A and B by ordering `(tA × uA) × (rB × nB + bB) × (nA × aB)` against the expression with A and B exchanged. Each factor fits an unsigned double word on the admitted targets. The complete products can require three such words. The generated operations preserve carries and compare the most significant word first. [Independent symbolic replay](context/tests/rate.mjs) eliminates the intermediate carries to recover both polynomials. [Lean](context/tests/SharedBacking.lean) verifies the factorization, radix composition, limb ordering, conservation of charges and the first sufficient withdrawal prefix.

The [reader](context/tests/residency-flow.mjs) recovers the physical program and compares the unchanged methods, capacity guards and release effects with the [prior module](context/checks/weave/reuse.rs). The [series check](context/tests/series.py) binds the changed representation to the same continuation contracts. The [comparison](context/tests/qualification.md#exact-retirement-order-comparison) covers pressure, workspace and cross-version restoration.

Exact ordering applies to the recorded snapshot. Use counts still saturate at the target word maximum. A ranking based on past access does not establish future demand or reprice the remaining shares after each removal. The ledger excludes the ranking buffer, map internals and allocator fragmentation. The [store adapter](context/src/reuse.rs) still defines key order, value storage and physical descriptors. The [operand adapter](context/src/products.rs) controls input partitioning, operand planning and shared affine evaluation.

### Deriving the sufficient withdrawal prefix

The control ordered the entire store under partial pressure. Only the first sufficient prefix is observable. Let `d` be the charged bytes above the grant, `N` the number of live results and `m` the smallest guaranteed release in the current relation. A result guarantees its own charge plus the input charge exactly when it is the sole remaining result for that input. For a shared input, even the eventual last result guarantees only its own charge before the order is known.

The [model](context/system/decoder.json) derives `k = ceil(d / m)` during the existing enumeration. When `k < N`, selection by the complete comparator partitions at index `k − 1`. Only the first `k` coordinates require sorting, cloning and conversion to withdrawals. If the bound covers the whole relation, every coordinate remains eligible. In either case the original ledger stops at the first sufficient release. The suffix keeps all its state, including backing references. Earlier removals can release more than the lower bound. No row is discarded from the ledger merely because it participates in the sort.

The [proof](context/tests/SharedBacking.lean) establishes the bound for arbitrary ownership interleavings. Its `orderedCut` theorem proves equality of the complete and partial withdrawal sequences for a total antisymmetric order and a valid partition. It uses a sorted suffix only as an existence witness. The runtime never needs that witness. Correct physical selection relies on the target library's partition contract and complete enumeration. The tie-breaking ordinal distinguishes otherwise equal entries. The [ordered differential](context/tests/qualification.md#sufficient-withdrawal-prefix-comparison) compares every removed coordinate and the remaining charges with the full ordering. The temporary borrowed-row allocation is still proportional to the live relation.

### Identifying remaining Rust definitions

After staging the compiler outputs, run `python3 tests/origins.py --inventory` from `bare-metal/context`. The [syntax reader](context/tests/origins.rs) parses Rust source before conditional compilation, including target-specific and disabled declarations. The report associates each location with the [boundary inventory](context/checks/boundary.json), which lists its relationships, effects, precision, dependencies and evidence. All staged Rust modules in `.local/system` are marked generated. Add `--linked` after a full build to require every parsed literal inclusion and explicit module path to resolve to an inventoried source. The clean rebuild runs this additional check. The offline law suite derives the protected method sets from the admitted graphs, verifies single inclusion and rejects duplicate methods on their linked receiver types. Cargo builds the verifier in a temporary directory with dependencies resolved from the project's locked packages.

This is a source inventory. It does not expand macros, resolve Rust type aliases or establish instruction-level semantics. The remaining provider code includes the path container types, checkpoint persistence, outer scheduling, numerical kernel execution and the capacity query with its one-position minimum. The progress proof assumes sufficient workspace for that position. Physical admission still requires separate evidence. Rust, LLVM and the linker remain trusted for translation to machine instructions.

## What is known before a request

The decoder's admitted `desiredState.reservation` is a dimensioned expression over the execution graph. [Geometry lowering](context/system/geometry.mjs) binds hidden lanes, stream count, authorized input and output axes and selection multiplicities from the linked operand catalog. It applies the board's in-band record width, adds concurrent charges and takes the maximum over ordered stages. Repeated shapes share a price. The ordered domain supplies intermediate and terminal observations to both the stage projection and the reservation compiler. The linker produces `.local/system/profiles.json` and the two per-position byte coefficients consumed by the guest for workspace and history admission.

The reference binding resolves forty stages to four different layouts. Both paths require a modeled 840,352 bytes per position for the current provider. These values describe this checkpoint and exclude persistent state, allocator fragmentation and other independently priced demands. Actual width, positions, token identities, causal state and expert choices come from the request. The [cross-build trial](context/tests/qualification.md#reproducing-the-cross-build-continuation) checks that changing the physical planner preserved both computed scores and persisted state.

## Encoded operands before activation

The [decoder](context/system/decoder.json) declares the numerical records under `desiredState.execution.representations`. The [field compiler](context/system/fields.mjs) resolves nested repetitions, physical bit offsets, logical traversal axes, signs, scale fields and plane coordinates. It lowers the same logical coordinates into scalar reads and SIMD loads on the supported targets. An independent SDK supplies the differential oracle. The [Lean checks](context/tests/Fields.lean) cover mixed-radix coordinates, extraction, row addressing and separation of sub-byte lanes. They establish address laws. Correctness of the complete code emitter and machine instructions still depends on testing and the trusted compiler.

During linking, each width must contain whole encoding units. The compiler proves the byte count by checking the product of encoded row stride, rows and multiplicity against the supplied extent. It checks the expert pitch separately because intervening data may belong to a different operand. Each of the 912 reference bindings carries its row stride and, where applicable, the compiled scalar reader. These invariants exist before the first input. They require no tokens, speculative expert choices or preparation passes over the checkpoint.

The immutable catalog does not predict input length, activation values or routed experts. Those dependencies still drive page acquisition, integrity checks, coefficient use and ordered contraction. The supported primitive families, SIMD lowering, packed accumulators, device operations and parts of memory management still rely on trusted implementation code. [Source attribution](context/checks/boundary.json) records that boundary. A Console receipt alone cannot verify those components.

The encoded operand change altered the continuation contract. Keep the producing firmware for sessions outside the [verified class](#continuation-across-equivalent-representations). The [comparison](context/tests/qualification.md#encoded-operand-comparison) checks the two implementations independently from an empty prefix.

## Compiled ownership of immutable operands

The same ordered page runs determine the sealed backing, the packed offsets and the [guest lookup](context/src/mapping.rs). The logical coordinate remains a byte offset. Each exclusive stop advances the index of the first extent that can still serve that offset. The index says which extent to inspect. Its start determines whether that byte is directly mapped or belongs to a gap. A gap ends at the next mapped start or the caller's limit. The caller still owns bounds, device admission and synchronization.

The compiler searches aligned binary subdivisions from coarse to fine. It accepts a subdivision when each bucket has at most one exclusive stop strictly inside it. A stop at the origin belongs to the next extent. For each bucket, Rust constant evaluation proves the origin rank, the next stop bound and the fit of the stored ordinal. The resulting read-only directory needs one indexed rank and at most one comparison to recover the former ordered search. This minimizes the number of entries within this family of one-comparison directories. It makes no prediction about latency relative to other lookup strategies.

The [independent inverse](context/tests/directory.py) recovers the actual table from the ELF, checks its segment permissions, and derives bucket ranks by comparing the two endpoints against the ordered stops. The [differential](context/tests/rank-oracle.rs) compiles the production Rust against the observed image geometry. It checks both sides of every bucket and ownership boundary and compares emitted bytes. Direct ARM64 references establish physical linkage. Reaching them safely in every possible execution remains a separate obligation.

The [launcher compiler](context/system/package.mjs) lowers local imports and literal archive reads into Prism supply and binding operations. The writer stages an uncompressed archive in dependency order and publishes it by exclusive link after checking both readers. The [independent validator](context/tests/launcher.py) reconstructs the demands from bytecode and checks local records, central directory and physical extents. This contract covers the single-volume entry. The split-volume linker and export functions remain build inputs. The host interpreter, standard library and dynamic effects retain their own trust obligations.

## Verifying pre-input demand

The [independent checker](context/tests/readiness.py) classifies each binding by its consumers, stage membership and selection relations. It reconstructs the union of pages covering the invariant inputs, derives the seal from those coordinates and the coefficient image identity, and matches the seal to guest attachment before readiness. It also distinguishes pass-through reads of mapped data, other logical reads, direct transfers and transient transfers. The live rebuild checks the linker directory against the independently derived page set. Offline checks use the pinned graph and public qualification traces.

The [measured reference](context/checks/fields/readiness.json) has the following occupancy. All quantities are bytes of coefficient payload. A page may contain several operands. Each physical byte is counted once.

| Demand | Operands | Total payload | Payload in startup mapping |
|---|---:|---:|---:|
| Invariant for the admitted observation | 730 | 1,822,419,456 | 1,822,419,456 |
| Conditional on input or state | 32 | 3,187,110,912 | 619,520 |
| Selected by routing | 120 | 13,035,896,832 | 2,621,440 |
| Outside the active observation | 30 | 486,792,192 | 41,472 |

The directory adds 65,536 bytes. The resulting mapping is 1,825,767,424 bytes. The extra 3,282,432 coefficient bytes come from sharing boundary pages. Physical adjacency does not grant the decoder an additional operand. A deployment requiring physical isolation between these domains needs a different packed layout or separately sealed extents. This check establishes the page cover for the current layout and admission rules. It makes no claim that the layout minimizes cost.

In the eight-prediction trial the guest consumed 14,533,243,136 logical bytes from the mapping with zero additional fills of those pages. It consumed 3,483,230,112 other logical bytes, filling 25,119 distinct pages through 1,646,198,784 direct bytes. These counters describe provider traffic. Mapping construction, guest computation and host disk activity have different costs. Reusing a sealed operand leaves the activation-dependent work to be executed.

## Ordered row programs

The admitted decoder's `execution.contractions` defines independent output coordinates, coefficient and packet coordinates, an ordered reduction axis and the point at which an output may be published. The [row compiler](context/system/rows.mjs) verifies each equation against the released decoder program by content address. It derives the accumulator tuple, initial precision, independent residue coordinates, simultaneous updates and final conversion. Equal equations share generated code. Two consumers never share mutable state.

The linker traces each input back to its uses in the decoder. A selected dot requires a resolvable family, an ordinary dot needs a single matrix and a lookup needs a scalar reader. An operand outside the active observation receives no contraction program. Invalid joins fail before boot. Changing the input text cannot change these bindings. The actual activation, selected experts and number of consumers are determined at execution.

F32 and BF16 now use the same reduction interface as the packed bases. Each scalar is read directly from the encoded unit and applied to all its consumers. The former temporary array of decoded row coefficients is gone. Its scratch charge was four bytes per input lane per participating worker. A dense numerical accumulator holds eight bytes per distinct consumer per participating worker. Its physical placement follows the traversal plan. The relative workspace cost therefore depends on the shape. Output buffers, packet storage, worker data and any boundary stitching are additional charges.

The [Lean laws](context/tests/Rows.lean) establish the preservation of ordered updates under sharing and segmentation, assuming pure observations and pointwise equality of the update functions. The proof makes no associativity assumption about floating point. The [independent arithmetic tests](context/tests/exact.rs) exercise the generated kernels against the SDK and scalar arithmetic. The provider still supplies SIMD integer observations, packet storage, worker coordination and the physical stream of row grants. A complete proof of those instructions and the compiler remains open.

## Traversal before input

The decoder declares the producers of a result in `execution.contractions.flow`. The [traversal compiler](context/system/traversal.mjs) walks backward from the declared observation. It checks the numerical ports, exclusive state ownership, reduction axis and settlement edge. Only then can it emit a row plan. A missing, cyclic or undemanded producer fails admission locally even when a model has all twelve Console facets.

A worker already owns the row coordinate. Its coefficient depends on the unit coordinate alone. The successor depends on both the unit and the independent packet. Placing each producer at the first scope where its dependencies exist yields one coefficient preparation per unit, followed by all dependent updates before the next unit. This rule requires nested dependency domains. A crossing domain needs a separate representation and is currently rejected. A bound result can be published only after the recurrence has consumed the entire row.

The model also admits compositions of preparation and update supported by borrowed instructions. The instruction signature determines the exact independent domain the compiler can unroll. The currently admitted scalar and paired operations keep their state local. Any larger set shares preparation across its full width, with one mutable state per consumer in each worker's disjoint slice. There is no limit on group width apart from actual capacity and addressability. Rust may place local state on the stack. A zero heap charge for accumulators says nothing about packet storage, output vectors or spills.

Before boot the image has the complete set of traversal alternatives and the activation-independent operand bindings. When live packets arrive, the projection checks their lengths and binds a plan once for all its rows. No invented activation, speculative expert choice or inference pass is needed to prepare those alternatives. Each execution still validates the physical row and state extent before any update. The remaining first-use costs include conditional reads and verification, the chosen integer observations and all activation-dependent reductions.

The [independent provider trial](context/tests/traversal.mjs) compiles every subset of the borrowed instructions against a rotation-based recurrence. It checks each coordinate against the expanded expression, including empty reductions, reversed rows, scratch reuse and rejection before effects. The Lean allocation law relates arbitrary representations to a coordinate fold assuming each physical step preserves the observation. The disjointness law proves separation for worker partitions. Neither establishes the machine code of a specific borrowed instruction. The [guest comparison](context/tests/qualification.md#traversal-comparison) reports the measured costs and remaining limitations.

## Typed activation preparation

The decoder admission includes the actual activation equations in `execution.activations`. The [packet linker](context/system/packets.mjs) reconstructs each identity from its finite input domain, arithmetic, signed coefficient contract and equation. It checks the result against the released decoder and the packet required by each projection. The same packet must have one compatible lane count and register layout across all its uses. The current eight wire formats use four distinct equations. Consumer names and their declaration order do not select the implementation.

The [indexed compiler](context/system/indexed.mjs) lowers the peak fold, scale dependencies, signed conversions and ordered subtotals. A strict magnitude comparison keeps the first signed maximum on a tie. Symmetric coding instead uses the absolute maximum. A zero divisor produces the declared zero packet. A nonfinite intermediate or an out-of-domain conversion refuses the operation. The reciprocal consumes the unrounded scale where the equation requires it. Only the stored field is narrowed. The target's group-sum view can use the same numerical subtotals with a different register layout.

The consumer receives typed values directly. There is no intermediate little-endian packet to serialize and parse. An input already checked as finite can supply the plain binary32 values by copying its slice into the owning key. This avoids a numerical conversion while retaining the key's independent lifetime. Each active input constructs its key lazily once per admitted equation. The code, shared scalar subexpressions and projection links are resolved before boot. The actual lane values and their maximum remain live input dependencies.

The reference byte writer is exercised only in the [differential executable](context/tests/packets.rs). It checks 327,680 scalar patterns, including every high word on either side of a bfloat tie, plus grouped and symmetric cases spanning opposing maxima, exponent bounds, zero and nonfinite input. [Lean checks](context/tests/Packets.lean) cover stability under tied magnitude, bounds for every signed subtotal and removal of an invertible intermediate. The proofs assume their stated conversion and comparison contracts. The pinned half and libm conversions, generated compiler, target instructions and target-specific dual representation remain within the verification boundary.

The same indexed compiler participates in both platform and decoder admission. The [archive replay](context/tests/archives.mjs) resolves the historical board by its receipt digest, checks its identity and compares its lifecycle with each dependent decoder. Changing that compiler requires renewing both admissions. The [target comparison](context/tests/targets.py) checks the numerical bindings, fresh demand, full score digests and emitted output of the Linux CPU reference against the guest.

## Binding invariant parameters before readiness

The [decoder admission](context/system/decoder.json) declares the input dependencies of operand uses in `execution.readiness`. The [row compiler](context/system/rows.mjs) checks them against the upstream mathematical graph. An indexed lookup needs its index. A contraction needs an activation and may also need an expert selection. A whole parameter such as a convolution kernel can be bound independently of any token. A conditional use still has to wait for its guard. This analysis concerns the parameter's value. Applying the convolution to a sequence needs the actual sequence state.

The linker resolves these relationships over the active layer bindings. A single unconditional whole-value use permits one binding even when another consumer is conditional. Multiple uses of an operand share the same slot. Inactive layers receive no slots. The linker orders the unconditional bindings by source address and proves that every extent belongs to the sealed projection. The provider settles the emitted schedule before announcing readiness. Resets, continuation and divergent inputs preserve the bindings for the admitted provider lifetime.

An identity observation of an aligned, little-endian binary32 array can use the sealed board mapping directly. The [mapping](context/src/mapping.rs) checks coverage, alignment, endianness and the exact extent before lending a typed slice. A replaceable page cannot provide this lifetime. Conversions use the verified numerical reader and retain its allocation. The file-backed Linux reference owns its decoded values because its arena pages can move or be displaced. A shared immutable mapping and a file cache have different physical costs.

The [independent witness](context/tests/bindings.mjs) reconstructs the slots and the projection and activation page sets from the consumers, model metadata and numerical records. It compares the linked coordinates and view permissions, checks the binding event precedes admission to service, and reconciles activation and request reads with the control. Shared boundary pages count once toward the sealed union. The [Lean theorem](context/tests/Rows.lean) establishes that resolving stable observations before an arbitrary interleaving of state transitions preserves the final state, assuming equality at every reachable use. Ownership, integrity and the concrete representation still require separate checks.

See the [binding trials](context/tests/qualification.md#parameter-binding-comparison) for measured startup and input costs. The binding event counts numerical payload bytes. It excludes slot metadata, allocator slack, the backing ROM and live workspace. The current placement is a proof of availability for declared immutable dependencies. It does not optimize retention across all competing consumers. Active projections, routing decisions, token lookups and causal state still require live work. Changes to the admitted implementation also change the continuation contract. Keep the producing launcher with earlier sessions.

## Ordered release of routed contributions

An observation that needs a weighted sum does not require every contribution to coexist. The [decoder](context/system/decoder.json) declares a partition, rank coordinate, precedence relation, seed, ordered transition and trailing term in `execution.ordered`. Its [SSA checks](context/system/relations.mjs) trace the selected output and the normalized gains to their common reduction. They also check the final sigmoid, multiplication and addition. An incompatible use or changed argument order refuses the specialization.

The [fold compiler](context/system/fold.mjs) derives the cut between a stream and its exclusive consumer from the admitted port types in `equivalence.substitutions.fold.domain`. The coordinate and factor must be distinct outputs of the same invocation. Matching types alone cannot justify sharing. Starting from the contribution, the compiler follows its single consuming edge, checks the factor's producer and transfers that factor to the corresponding stream. The resulting prefix takes the contribution's place. Both forms must pass type, ownership and observation checks and agree on operation order. The gains therefore reach the correct producer even when multiple streams use the same operations. The routed rows between the two nodes become a single carry per nonempty partition. The original projections, their sharing across positions and their physical issue order stay intact. The [reduction compiler](context/system/ordered.mjs) derives four lane programs by substituting the initial value and trailing weight into the verified transition. The first update takes ownership of its contribution and still evaluates the addition to positive zero. The terminal program handles an empty selected domain as well.

[Independent replay](context/tests/fold-flow.mjs) reads the actual emitted call sequence. It recovers each original call by returning the prefix's factor to its logical input. Every input, use, result and dependency must reconcile with the admitted graph. The [continuation checker](context/system/equivalence.mjs) binds the call sequence, lane updates and release barrier to the evidence for the prior executable. The compiler can derive another legal schedule for another graph. That derivation alone does not authorize an existing checkpoint under changed numerical semantics.

[Lean](context/tests/Fold.lean) proves fusion and resumption for arbitrary ordered updates over coordinates paired with their factors. These laws preserve the update order even for nonassociative operations and empty segments. They assume a correct implementation of each update. The [separate numerical trial](context/tests/fold.rs) checks an alternating signed sum of weighted squared samples. Its factor precedes the values at settlement and the coordinate follows the factor at the source. The host test exercises the generated schedule, with a separate numerical oracle. The [qualification](context/tests/qualification.md#typed-fold-comparison) distinguishes this test from guest execution.

For a single position, write `p[j]` for the producer of contribution `j`, in rank order. With ascending physical issue, the first legal update is at `max(p[0], …, p[j])`. A new maximum starts a run. All subsequent members of the same run arrive earlier and have to wait. For example, producers `[3, 1, 4, 2]` release at `[3, 3, 4, 4]`. Arrival of producer 3 applies rank zero, then rank one. Arrival of producer 4 applies ranks two and three. Different positions have independent release sequences. A row waiting for a predecessor occupies a slot only until its run releases. Slot metadata stays allocated until the schedule closes.

The [delivery primitive](context/src/demand.rs) groups requests by producer and owns the delayed slots. A producer still computes one batch for all its consumers. A missing result, duplicate assignment, repeated selection or invalid terminal extent cannot settle. The peak receipt counts live completed routed rows including a newly returned batch and previous carries before updates. It excludes intermediate projections, metadata, allocator padding and the terminal projection. The full-row comparison gives the size of the previously materialized routed result at that boundary. It is possible to reduce lifetime without lowering peak occupancy.

The [Lean results](context/tests/Rows.lean) characterize earliest release, constant release within a run and ordered accumulation of any partition into runs. The [delivery tests](context/tests/relation.rs) separately compare the physical schedule with direct prefix maxima and count live rows. The [numerical tests](context/tests/exact.rs) use an independent ordered loop. These checks do not prove optimality of the physical issue order. The verified board still uses the existing coefficient layout and its transport schedule.

## Integer contractions before input

The [decoder](context/system/decoder.json) supplies the integer part of a projection in `execution.integer`. The free index is a consumer. The definition can bind any number of consumers without predicting their values or fixing a prompt size. The current CPU instruction signatures accept a byte dot and a group-weighted sum of byte dots. Both signed grid layouts consume the latter equation. The scalar scales and the ordered floating-point recurrence remain in the enclosing row program.

The [field reader](context/system/fields.mjs) derives the group count, lane extent and maximum gain from the encoded record. The [integer compiler](context/system/integer.mjs) unifies index occurrences with those domains, requires a single read of each declared factor in the expression and checks binder scope. It rejects a transposition even when extents coincide. It computes an upper bound on absolute contributions using full signed byte ranges and exact integer arithmetic. The bound must cover each product, each finite reduction and every partition into SIMD subtotals. The compiler computes these bounds with arbitrary precision and selects the smallest admitted signed result type whose positive limit covers the entire bound. The current target admits 32, 64 and 128 bits. A larger bound, an unsupported arithmetic contract or incompatible types at a shared consumer fail admission. The decision assumes no cancellation between terms.

For operands of absolute magnitude at most A and B, a dot over W coordinates has magnitude at most WAB. Across G groups with gain magnitude at most M the result is bounded by GWABM. The checkpoint byte dot and weighted sum have respective bounds of 524,288 and 130,023,424. Both fit in the signed 32-bit SIMD accumulator. The same compiler derives when a wider result requires an earlier join.

| Bound on disjoint subtotals | Generated evaluation |
|---|---|
| Complete weighted sum fits | Preserve lanes through the gains and group sum. Join once at the output. |
| Only an unweighted group fits | Join each group, widen, then apply its gain and accumulate. |
| A group can exceed the limit | Partition the dot at whole instructions. Join and widen each segment before summing and applying the gain. |

For an instruction consuming V byte pairs and a signed subtotal limit L, each segment holds at most ⌊⌊L / (AB)⌋ / V⌋ instructions. A static assertion checks that the provider can fit one instruction and represent each group without a remainder. The last segment can be shorter. The [Lean proof](context/tests/Precision.lean) establishes the segment bound in both directions, the magnitude bounds and the integer join law. The ordered consumer converts the selected result directly to binary32 at the specified rounding point.

Only the exact product domain permits distribution, factor reordering and exchange of independently bound sums. A program address covers the resulting port incidence, shape and range bound. The compiler contracts the common innermost index with the provider dot, applies each gain outside that dot and places the weight read at the outermost scope where its coordinates exist. It emits one program per distinct plan. The borrowed, paired and prepared views call the same equation. The existing traversal determines how many requests share a borrowed view and when a prepared block is needed. An independent consumer still has its own activation and accumulator.

The [AArch64](context/src/packed.rs) and [AVX2](context/src/host_rows.rs) providers supply disjoint integer lanes. Their physical partitions differ. The generated program determines how long they can stay separate. [Lean](context/tests/Rows.lean) checks distribution of an invariant gain and the horizontal reduction law in the integers. The [instrumented realization](context/tests/integer.rs) uses groups of five lanes with an uneven split across two partial sums. It counts coefficient acquisitions and checks the result against a flat 64-bit reference. The [instruction audit](context/tests/instructions.py) checks for signed dot instructions in workers consuming integer observations and rejects fused floating-point updates. It does not verify register dataflow or prove the correctness of instruction selection.

[Boundary cases](context/tests/precision.mjs) exercise the emitted programs on both sides of signed overflow, with independent scalar stripes and AVX2. The [row tests](context/tests/carriers.mjs) restrict a test provider to each admitted result width in turn. The packed checkpoint layouts still have their original geometry, byte operands and signed 32-bit gains. Packed affine corrections and ordered K residues have separate contracts. These checks do not establish arbitrary precision for the entire decoder.

The executable contains the resolved input geometry before the guest boots. Readiness requires no fabricated text, dummy activation or speculative expert selection. The first real request still determines the lexical positions, numerical activation values, selected experts and missing coefficient pages. Static planning does not remove that work. The provider-specific byte instructions, packed affine correction, signed residue implementation, higher-level decoder control and portions of the hardware adapter remain trusted source. The admission receipt covers the model and lifecycle. The native code is produced and checked locally.

### Resolving addresses before values

The [address compiler](context/system/extent.mjs) projects an admitted consumer's dependencies onto the immutable page domain. An unknown activation changes the numerical product without changing the coefficient address. An unresolved guard, index or route can change that address. The compiler takes the union of unconditional demands across consumers and coalesces intersecting pages before a provider can acquire them. The proof concerns a specific objective, maximal covered pages within the grant, then minimal reads that stay inside this union. The [ordered interval proof](context/tests/Rows.lean) and [exhaustive smaller domains](context/tests/extent.mjs) check that objective. They do not predict future expert selections or guarantee minimum elapsed time.

For the Linux reference provider the grant intersects the ordered extents once. Bytes arrive directly in their assigned slots. Publication follows verification of the complete grant. Parameter bindings reuse any overlapping pages. The AArch64 decoder uses the sealed mapping covering the same unconditional union. The independent [binding verifier](context/tests/bindings.mjs) reconstructs page demand from consumer inputs and checks acquisition order, bytes and timing against both traces. Neither target runs synthetic inference.

The active transport meter uses disjoint samples. Let s single pages cost t ticks and p pages received in r grouped runs cost u ticks. Per-page restoration and savings per avoided issue have common denominator s(p−r) and numerators t(p−r) and tp−su. A zero determinant provides no estimate. The savings numerator is bounded between zero and the restoration numerator. Only I/O and exposed verification time enter the samples. Each PRICING record is cumulative over active requests and excludes preparation. Read width still depends on previously observed opportunities. This is a local linear estimate, with no claim of globally optimal residency or latency.

The [cost verifier](context/tests/costs.py) checks each fresh measurement from the complete request traces. Single issues plus grouped issues must equal actual submissions. Single pages plus grouped pages must equal verified fills. A submission can require more than one physical read. The guest's single and grouped durations must sum to the I/O interval plus the exposed verification interval, bounded by the measured request interval. Linux records the combined duration in monotonic nanoseconds. Its trace cannot separate those components. Neither duration is added to total request time a second time.

## Ordered scalar relationships

The [decoder admission](context/system/decoder.json) supplies a set of functions and one indexed scan under `execution.scalars`. The [compiler](context/system/scalars.mjs) starts at the smoothing observation and the five scan relationships. Each function declares typed inputs, ordered bindings, and a result tuple or a total case distinction. A branch can consume its parent's values and its own fields. The compiler rejects unresolved dependencies, cycles, overlapping bindings, omitted cases, reachable refusals, dead results and mismatched representations. A word carrying a binary32 value, a logarithm segment and a quadrant have different domains even where all three cross the SDK boundary as unsigned words.

The generated symbol address includes the typed interface, canonical bindings, dependent symbols and referenced arithmetic expressions. Renaming a coordinate leaves the target unchanged. Equally typed functions with identical ordered bodies share a symbol. This is a conservative executable identity. The compiler does not establish general equivalence between different arithmetic expressions.

The model distinguishes the three request constructors of the pinned softplus program. It supplies the exponential or logarithm only on branches that require them. The logarithm's coefficients are exact binary64 payloads. Its dependency edges express widening, conversion of the exponent magnitude, products, sums and a final rounding. The firmware uses direct typed expressions. The old opcode interpreter survives only as a [test oracle](context/tests/scalar_oracle.rs). The [independent comparison](context/tests/scalars.mjs) recovers slot numbers from the admitted edges and reads the instructions and coefficient bits from the independently pinned Verdant tables. A well-typed change can satisfy the compiler and still fail this comparison.

### Position-dependent work

The model supplies an initial coordinate, invariant factor, ordered state advance, observation and simultaneous update. The update's output count determines the number of equal contiguous planes. The observation's arity determines the payload per coordinate. The [linker](context/system/emit.mjs) checks that the active extent divides into those planes and fits the consumers. For each position it charges the aligned allocation for the number of coordinates multiplied by the number of observed binary32 values. A traversal with no consumers takes no phase allocation.

The scan's state advances with the original rounded product. The invariant factor is shared across the input range. Within a traversal, keys and demanded queries at one position and the same model geometry consume the same immutable observation at every attention layer. A pooled key uses the first position in its group. If that anchor precedes the traversal, the required position is evaluated separately. Replay of a captured key omits a current query and resolves only a completed pool's anchor. Nothing extends the allocation to the model's context limit.

The [Lean lemmas](context/tests/Scalars.lean) prove the scan position law for arbitrary deterministic steps, separation of plane coordinates, exclusion of the untouched suffix, the anchor condition and substitution of an ordered binary operation for an indexed read. The [three-plane test](context/tests/planes.rs) exercises an unrelated scaled permutation. The [workflow checker](context/tests/scalar-flow.mjs) derives the numerical dependency edges independently from the receipt. Joins cover every branch's evidence. A runtime value chooses only its applicable branch.

The pinned Verdant functions, exponential and power implementations, ABI and constructor refinements, compiler, decoder call sites and physical execution remain trusted. The proofs do not establish transcendental error bounds or instruction selection. The [trials](context/tests/qualification.md#scalar-and-scan-comparison) check complete numerical outputs on specific inputs. The Console emits the lifecycle Wasm. The local toolchain emits the AArch64 image.

## Ordered history observations

The [decoder](context/system/decoder.json) supplies three relationships under `execution.streams`. The [local compiler](context/system/streams.mjs) checks these relationships during issuance and linking. The AArch64 and Linux builds consume the same generated products. Console admission and its emitted Wasm cover the model and lifecycle. The numerical lowering to Rust remains local.

| Relationship | What the compiler resolves before input | What the provider supplies at execution |
|---|---|---|
| Selection | Inverse image of a monotone ordinal predicate | First position, active interval, requested suffix, grouping and index budget |
| Rank | Nested folds, scalar precision and ordered score calls | A query matrix, each visible index row and its scale |
| Reduction | Packed views, grouped ownership, ordered updates and terminal observation | A normalized query, successive immutable history rows and the terminal input |

For a nonzero group size, the quotient of the successor position by the group size counts completed groups. A sparse query is needed when this exceeds the index budget in groups. Inverting that relation once gives the exact lower endpoint of the sparse domain. Intersecting with the requested suffix avoids projecting unobserved queries. A layer without grouping has no sparse domain. The compiler accepts the completed-group measure supported by this index ABI. An unsupported measure fails admission to the local compiler.

An inner fold can reference its own previous value and any enclosing binding. The compiler rejects free indices, incompatible carriers, duplicate ports, missing effects and cycles with no path to an observation. Each head reads its own prior tuple and one group selected by the admitted quotient. Updating the row cannot overwrite another head. The scalar tuple commits together. Finalization consumes the owner and requires at least one observed row.

The current graph rounds products to binary32 before adding them in binary64 and narrows once before scaling. The first observation takes the zero-mass branch without evaluating an exponential at an absent pivot. Index ranking uses ordered binary32 arithmetic throughout. Each encoded history row uses binary16 round-to-nearest with ties to even. The same extent can also receive previously encoded checkpoint values. Raw query and terminal slices borrow disjoint fields of the packed projection. Normalized queries and the output remain owned.

The [Lean proofs](context/tests/Streams.lean) establish head independence under causally ordered iteration for arbitrary pure rounded steps, equivalence of direct append, view bounds, group bounds and the suffix inverse. The [workflow projection](context/tests/stream-flow.mjs) reconstructs prior, operand, update and settlement edges separately from the emitter. [Bit comparisons](context/tests/attention.rs) use a head-first oracle. [Restoration checks](context/tests/observed.rs) reconstruct values from selected positions. A [different expression](context/tests/correlation.mjs) exercises the same lowering with one carry, a different map and swapped projection fields.

The trusted boundary still includes compiler rules, numerical primitives, the history directory, selection and restoration effects, normalization, phase delivery, the layer driver and target code generation. The [source inventory](context/checks/boundary.json) classifies these inputs. The guarded ABI checks catch direct reintroduction of the old evaluation calls. They cannot establish semantic equivalence of arbitrary future Rust programs.

## Recurrent state and observation

Before boot, the [compiler](context/system/evolution.mjs) resolves the ports, typed coordinates, ordered operations and retained values of the [decoder](context/system/decoder.json) under `execution.evolution`. It checks channel, control, bias, scale, convolution, normalization and output shapes against the bound stages. The same grouped index expression pulls immutable inputs for live computation and replay. Each head owns distinct mutable rows.

The current successor multiplies the predecessor by the decay factor, contracts each faded row against the key, subtracts that response from the incoming value, scales the residual by the gain and adds the key times that correction to the faded row. The two contractions in the observed path each sum exact products before rounding. Other binary operations have distinct binary32 rounding points. The compiler derives three paths from these relationships.

* With a positive-zero predecessor, a finite nonnegative decay preserves positive zero. Exact contraction with a finite key returns positive zero. The final addition remains explicit to preserve signed-zero behavior.
* With a predecessor, a contraction forces materialization of its row. The compiler checks that later dependencies can use the overwritten row. The query contraction and inverse root are only needed for an observation.
* At a retained branch, the verified decay, key and correction replace their defining expressions. The compiler traverses the successor again with these substitutions and lowers the remaining operations through the indexed compiler for scalar and lane decay. The exact predecessor remains a dependency. A missing input at this boundary prevents compilation.

[Lean](context/tests/Evolution.lean) checks substitution for ordered partial operations under a provenance hypothesis, independence from inputs outside the retained dependencies, grouped addressing and disjoint row bounds. The [independent expansion](context/tests/evolution-flow.mjs) binds the live and restored closures to the [Console receipt](context/checks/evolve/physical-flow.json). A [changed relationship](context/tests/evolution.mjs) changes the update sign and input layout and tests all paths against [separate equations](context/tests/relation-change.rs). [Bit tests](context/tests/corrections.rs) also cover cancellation across products larger than binary32, signed zero and subnormals.

The proofs assume faithful primitives and valid retained values. The SDK supplies pinned exact arithmetic, exponential and inverse root code. The compiler supports the declared row ABI, one predecessor matrix per head and the admitted grouped pull. Rust still orchestrates layer traversal, frame ownership, allocation and continuation storage. The Console lifecycle Wasm and dependency receipt do not attest the native instructions. See the [measurements](context/tests/qualification.md#recurrent-state-comparison) for the actual guest and Linux runs.

## Ordered integer residues

The [admitted expression](context/system/decoder.json) under `execution.residues` has two free coordinates, consumer and ordered lane. It sums over groups, segments and taps. A segment is a contiguous range sharing one integer gain. The [field compiler](context/system/fields.mjs) supplies the number of groups, group width, gain count and coefficient bounds. The [integer compiler](context/system/integer.mjs) checks that weight and activation read the same coordinates and that each gain is independent of the tap and lane.

For each lane, the exact result is the sum over segments of the gain times the sum of the corresponding weight and activation products. Taps sharing that lane are separated by the lane count. The lane index survives until the enclosing floating-point reduction applies its ordered recurrence. Joining different lanes into a scalar would change that recurrence.

The [lowering](context/system/residues.mjs) determines the longest safe run of widening pair products within a gain segment. For weight magnitude W and activation magnitude A the run contains at most ⌊32767 / (2WA)⌋ pairs under the current signed 16-bit subtotal contract. A shorter segment ends at its own boundary. Each run is widened and multiplied by its gain before joining the signed 32-bit lane accumulator. The total absolute bound must also fit. These providers reject a domain that cannot satisfy those contracts. Wider integer scalar dot products use the separate [carrier rules](#integer-contractions-before-input).

| Linked basis | Gains per group | Taps per gain per lane | Largest admitted subtotal magnitude | Bound on complete lane |
|---|---:|---:|---:|---:|
| Affine four | 1 | 4 | 7,680 | 3,870,720 |
| Affine five | 1 | 4 | 15,872 | 7,999,488 |
| Signed six | 2 | 2 | 8,192 | 16,777,216 |

The [plan](context/checks/accord/residues.json) preserves separate bounds for each basis. Both affine records induce the same physical program. The signed layout needs a separate multiplication for each half of the group. The generated program acquires a group before the consumer loop. Direct and paired paths pass borrowed groups immediately to the reduction. The general prepared path holds the group array across separate calls. Floating-point scaling and affine minimum correction keep their original order.

[Lean](context/tests/Residues.lean) proves the index decomposition, exclusion of other lanes, legal splitting under one multiplier and the condition that rules out joining unequal multipliers. The [independent verifier](context/tests/residues.py) visits the coordinate domain, derives bounds from the stored fields and reconciles guest demand. The [substitution tests](context/tests/residues.mjs) include a different vector geometry, independent consumer counts and a boundary at which a second pair would overflow. AArch64 and AVX2 intrinsics, physical header views, packet construction, row ownership and worker dispatch remain trusted code. The proofs concern the stated integer laws. The [firmware trials](context/tests/qualification.md#specialized-operand-comparison) check the actual linked implementation.

### Specializing immutable coordinates

The weight packet, activation and multiplier have common group and segment indices. The consumer coordinate occurs only in the activation. The [lowering](context/system/residues.mjs) specializes those shared indices from the shape of the admitted relation. It emits one ordered view per group in the packet. Adding rows, layers or consumers does not expand this list. No example prompt or sample activation is needed.

For group `g`, with `s` segments, `t` taps and `l` ordered lanes, the first activation byte is `g × s × t × l`. The first multiplier is `g × s`. A [proof](context/tests/Residues.lean) relates these addresses to the flattened coordinate and establishes that applying the view before the ordered fold preserves the fold for any initial state and step function. Each actual read still requires a live operand. The provider can share a decoded group across consumers. A new activation retains its own numerical dependencies.

The [flow verifier](context/tests/residue-flow.mjs) recovers the coordinates from the original field hierarchy. The [address test](context/tests/residue_address.rs) substitutes scalar instructions under the emitted programs and identifies each read through independent input and coefficient pulses. The linked instruction check rejects variable vector shifts in the specialized AArch64 workers. These are separate checks of the plan, emitted arithmetic and linked instruction inventory. They leave instruction selection and register allocation in the trusted toolchain.

### Immutable dictionary entries

The [decoder](context/system/decoder.json) declares a lossless packing relation on the coordinate of each dictionary entry. The [compiler](context/system/alphabet.mjs) derives the entry widths and cardinalities from the admitted field domains. It authenticates the magnitude bytes against the SDK. Each orientation action selects the corresponding bit expansion. An entry at index `i` and lane `j` preserves the byte at `i × width + j`. Aligning the origin to the entry width therefore aligns every entry without changing the stride. There is no allocation per weight, input or expert.

The current [linked firmware](context/checks/bank/alphabet.json) contains 768 four-byte magnitude entries, 256 eight-byte sign masks and 128 eight-byte even-parity masks. Together they occupy 6,144 bytes. The [Linux executable](context/checks/bank/host-alphabet.json) has identical payloads. Both targets read the entries in place. The actual activation, selected indices, signs, gains and accumulation order still govern each product.

[Lean](context/tests/Alphabet.lean) proves alignment, bounds, byte reconstruction, sign action and composition under ordered consumption. A [separate source check](context/tests/alphabet.mjs) inverts the emitted accessors and compares the remaining arithmetic byte for byte. The [ELF inspection](context/tests/alphabet.py) independently expands both mask families, checks the read-only addresses, checks uniqueness and reads every linked byte. The [continuation compiler](context/system/equivalence.mjs) reconstructs the earlier byte layout and its ordered predecessor under the same authority, weights and numerical semantics. A new physical program cannot grant itself access by reporting the same token.

The [measurements](context/tests/qualification.md#aligned-dictionary-comparison) include trials in both launch orders. These checks leave compiler instruction selection, the SIMD primitives and the remainder of the guest in their existing [trust boundaries](context/checks/boundary.json). They establish a lossless physical representation for this declared family. They do not prove a globally optimal placement or remove the external weight mapping.

### Simultaneous physical ownership

The [settlement check](context/tests/settlement.py) partitions each measured guest address space at the end of an evaluation. It separately accounts for the loaded image through the primary stack, input bank and alignment, secondary stacks, occupied heap, assigned slots, spare slots, remaining private space and the sealed mapping. Claimed slot capacity must agree with both the allocator publication and the transport observation. Reset and restoration without evaluation have separate lifecycle and allocation evidence. Neither yields a new observation of retained pages.

The [placement proofs](context/tests/Placement.lean) derive the page grant for an arbitrary positive page size. For a nonempty grant, feasibility is equivalent to finding an aligned interval of the requested size between the occupied heap and the end of private RAM. The empty grant remains possible when no aligned page fits. A second proof establishes byte conservation for any admitted ownership split. A fragmented heap can provide fewer slots than the bound.

This accounting includes shared memory once per guest view. A host backing multiple guests needs a union by physical backing identity to obtain its combined charge. The settlement snapshots exclude earlier transient peaks, device storage and host-side QEMU overhead. See the [measured results](context/tests/qualification.md#specialized-operand-comparison).

## Publication as an observation

A saved sequence may still have a live consumer. Publication borrows each successor and preserves every live group, including the partially filled final group. Previously, saving five positions removed both live groups in the tested four-position grouping. The next append looked up a missing owner.

The [publication projection](context/system/journal.mjs) binds successor targets to the continuation record algebra. It projects the same ordered product twice. The first projection measures sizes with checked sums and products, visiting lengths inside ragged records. The second projects the writer. A field's ABI role and wire ordinal are separate. The previous reader and scalar encoder remain byte-for-byte recoverable from the projected codec.

For each missing child, state record and final directory, round its logical length up to the transport sector. The sum of those strides must fit starting at the current cursor. The single outstanding writer borrows at most the largest stride, the provider page, the device transfer grant and the available physical suffix, rounded down to whole sectors. The two descriptor arrays hold one reference per state record and one address per missing child. Their allocation and the transfer buffer must succeed before issuing the first write. The digest sees only logical bytes. The final transfer of each extent zeroes its padding.

The [issuer](context/src/session.rs) completes children before references and emits the root last. It attaches new backing addresses only after checking the measured span. Repeating the observation can reuse those children. Opening an earlier root inside an active archive cannot rewind the cursor past newer allocations. The launcher publishes the staged volume only on clean settlement. A guest root announcement alone cannot replace the prior file.

The compiler verifies the record, size, port and successor relationships. The issuer's iteration, allocator, device, reader and launcher remain separate physical obligations. The grant assumes valid typed in-memory operands and an exclusive synchronous writer. Scalar guards run during encoding. A device error can terminate the guest. Restore currently allocates complete serialized records. There is no proof here of capacity for an arbitrary future continuation or recovery from loss of physical media. See the [qualification](context/tests/qualification.md#borrowed-checkpoint-publication).

## Finite coordinate ownership

At activation the admitted checkpoint supplies a domain of pages and the provider supplies a grant of physical slots. The [relation compiler](context/system/coordinates.mjs) lowers a pair of partial functions into the same Rust program for the guest and native consumer. A forward entry names a slot. The inverse names the page published into it. Assignment may precede publication, so the two maps need independent validity.

For a range of cardinality *K*, zero encodes absence and each valid coordinate *x* encodes as *x + 1*. The smallest admitted unsigned carrier with maximum at least *K* is sufficient. In particular a range of 256 values needs room for 257 codes. An empty range requires no payload. Each direction reserves its own domain length times its selected width. Logical growth, revocation and regrant leave the interpretation fixed until that activation ends. The guest reports payload and address separately so [allocator replay](context/tests/extent_replay.py) can reconcile ownership, rounding and the original capacity against actual transitions.

The generated read predicate resolves the forward coordinate, checks the live grant and publication extent, then requires the inverse to name the requested page. A released binding cannot become readable from a stale forward entry alone. The [arena](context/src/arena.rs) remains responsible for revoking overwritten owners before republishing capacity. Verification, epoch provenance, leases and worker joins remain separate requirements. A multiple-reader pin set or a numerical accumulator cannot be narrowed using the partial-function law.

[Lean](context/tests/Coordinates.lean) proves carrier sufficiency, decode after encode, ordered edits and preservation of the access proposition under an independent authorization premise. [Executable tests](context/tests/coordinates.rs) exercise carrier boundaries and every pair of partial functions over a two-element domain. The proof concerns the relation. Machine code, allocator safety and the caller's handling of each grant still have their own obligations in the [completion inventory](context/checks/coordinates/obligations.md).

## Scoped immutable reads

The [shared operand compiler](../prism/obligations/README.md) supplies the readiness, preparation, acquisition and pin equations for the [guest binding](context/system/holds.mjs). The compiler binds a single synchronous use of an immutable view. Each lending call instantiates this shape with its own physical span. The program address identifies the rule. The checked drive, source intervals, verified publication and live grant identify the instance. A program address cannot authorize a page.

The [physical reader](context/src/resident.rs) checks the logical range against the bound drive before resolving a view. Before issuing a transfer, it checks that every source lies within the digest domain and that ordered, disjoint sources cover the packed destination exactly once. The same predicate admits a single span and a scatter list. It uses subtraction against the remaining grant before adding any interval length. A staged hit and an arena hit can each supply an already verified view. A miss requires successful transfer and page verification before lending.

The owner lends bytes only for a synchronous callback. Worker lanes share the reference under the existing join protocol. Withdrawing an unclaimed offer cannot withdraw an acquired reference. The owner must observe completion before the physical pin ends. The scope consumes its issuance permission on acquisition. The reference cannot escape through the safe callback signature. DMA completion, the physical pin implementation and correct worker joins remain premises at the unsafe boundary. This binding does not provide asynchronous request cancellation or grant revocation during an outstanding device operation.

[Lean](context/tests/Holds.lean) checks the composition and cancellation laws for arbitrary finite borrower lists. The [Rust tests](context/tests/holds.rs) expand small scatter lists into individual coordinates, probe machine-word limits and exercise withdrawal with a live reader. The [negative compilation tests](context/tests/holds.sh) reject escaping references and duplicate issuance. The [WASM oracle](context/tests/holds-wasm.mjs) checks every fact assignment for this scoped use against the generated program. The [physical workflow](context/tests/holds-flow.mjs) binds the kernel and reader identities reported at activation to the measured execution. Boot evidence alone cannot prove all borrower interleavings.

## Indexed execution regions

A requested scalar determines an ordered product, the inputs it can
observe, and the coordinates that can run concurrently. The [shared
compiler](../prism/obligations/demand.mjs) resolves that closure with
Prism's existing intent compiler. It gives each instruction its numerical
law and ordered arguments. Moving a definition in the input document or
renaming a coordinate leaves the program identity intact. Reversing an
argument or changing a rounding operation changes it.

For the [row binding](context/system/traversal.mjs), the column input
depends on the independent consumer and reduction coordinate. The
coefficient depends on the row and reduction coordinate. The state spans
the row and consumer. Removing the input coordinates from the state
leaves the row as the independent worker partition. A partition through
the reduction, a carry shared by simultaneous workers and a missing
write coordinate are all inadmissible.

The [physical compiler](context/system/execution.mjs) binds input views
outside the row assignment and verified coefficient strips within it.
For each independent assignment the numerical body retains the exact
ordered steps of the admitted reduction. A sink that consumes a strip
can reuse its output cells after the workers join and the sink returns.
An escaping output keeps all its rows. Each worker reuses its own carry
across successive rows. The physical provider still supplies the current
team width, the ordered stream of verified strips and the output grant.

For a row grant of size `R`, team width `W` and a dynamic carry with
`C` coordinates, the backing holds `min(R, W) × C` state elements.
An instruction with an admitted inline state needs no such backing.
[Execution.lean](context/tests/Execution.lean) establishes disjointness,
coverage and tightness for simultaneous contiguous worker assignments.
It also proves invariance under ordered partitioning for arbitrary left
folds. These statements assume the claimed worker and row exclusivity.
The [adapter](context/src/projection.rs) contains the remaining unsafe
boundary for cell access and allocation recovery.

The [inverse checker](context/tests/execution-flow.mjs) reconstructs
typed dependencies, ordered support, scope boundaries, releases and joins
from the admitted observation. The [linked audit](context/tests/instructions.py)
finds numerical closures independently of the adapter's Rust type. It
requires the complete reduction multiset, checks signed dots, precision
changes and prohibited fused arithmetic, and resolves direct callees.
The previous image bounds the set of direct call targets per reduction.
A direct call to a panic routine still requires a proof that its refusal
conditions are unreachable on valid inputs.

The common immutable equations supply the identity of the symbolic
operand binding. The trusted provider still establishes each actual
lease, verifies storage and joins workers. Dynamic route disclosure,
request scheduling, cross-request cancellation and relative costs of
competing outer schedules remain separate obligations. The [strict
inventory](DERIVATION.md#whole-runtime-completion) keeps them visible
where their physical effects can be recovered.

## Producer and result lifetimes

The [shared compiler](../prism/obligations/observation.mjs) derives a
typed graph for each requested observation. The same lowering supplies
the decoder, mixture and independent frame programs. An operation with
multiple results has a single execution identity and a separate selector
for each result. Distinct source slots remain distinct even when their
types agree. Two uses of a linear value fail admission before common
expressions can hide either use.

For each producer the compiler derives an ordered operand list and,
where required, a preceding effect. Sharing requires a pure operation
on copyable values with the same admitted semantics and authority.
A checked fold retains its checked failure convention. Results consumed
by later calls and results returned directly to the caller both count
toward the provider's obligations. Read and delegation rights follow
from the union of demanded selectors. The [guest backend](context/system/workloads.mjs)
emits the method calls and grants directly from that manifest.

The layer ABI identifies owned vectors with passive destruction.
An unused such field receives a Rust wildcard and is released at the
end of the producing statement. Other ignored fields retain their prior
binding. In the state-only path this changes the lifetime of two vectors.
The producer still constructs both. Eliminating their construction
would require an equivalence covering the producer's internal arithmetic,
allocation failures and effects. The graph also leaves the implementation
of individual methods and inter-request scheduling to their existing
contracts.

## Demand for executable representations

The [projection compiler](context/system/cohort.mjs) applies the
[shared observation contract](../prism/obligations/support.mjs) inside
the admitted product resolver. A private composition evaluates its
own missing products. A public matrix request first resolves results
by exact packet and operand identity. In both cases the same generated
evaluation region receives only the missing keys in first-use order.
The partition expands the ordered output back to each original demand.

For an integer correction, let U be the number of distinct unresolved
packets, M the number without a prepared table, B the number of
blocks per packet and R the disclosed compatible row count. Let D be
the direct multiplication count per row and block, and C the number
of integer entries per table. The admission compares C × M with
D × R × U. Both counts have the same positive multiplier B.
The ARM packed pair and host scalar implementations supply different D.
The floating-point scale, reduction order and readout stay unchanged.

Each missing packet needs one rounded allocation for B tables.
The transient links occupy one allocation for B × U pairs and another
for U views. The two transient allocations expire together after the
ordered projection. A prepared table expires with its owner packet.
A retained result needs neither construction nor links. Capacity and
work are checked independently, with checked arithmetic. A public
operation only prices its own unresolved rows. A private composition
can count guaranteed remaining consumers in the same packet class.

[Lean](context/tests/Support.lean) establishes ordered delivery and
uniqueness of misses conditional on key equivalence and validity.
The [finite workload](context/tests/cohort.rs) exercises the generated
resolver and exact cache with both authorities and interleaved codecs.
The [checkpoint audit](context/tests/partials.py) independently counts
direct consumers, shared coefficient accesses and actual group minima.

## From numerical support to physical cost

The [finite compiler](../prism/obligations/finite.mjs) binds the
correction to the ordered integer sum within each unit. The declared
projection axis partitions output rows. The group sum depends only on
the activation, unit and group. The minimum depends only on the row,
unit and group. Substituting its finite value for the output row makes
the table reusable by every compatible row with the same activation.
The [guest binding](context/system/algebra.mjs) derives that table, the
indexed fold, the checked numerical bounds, and a separate time quotation.
The layout must agree with the linked packet constants. The float
accumulator remains downstream of the ordered integer result.

For each unresolved affine invocation the provider measures elapsed
ticks around the joined row kernels. One rate describes direct work and
another describes indexed work, each per row, block and owner. It times
construction per absent block separately from temporary binding and
release per bound block. The two link arrays expire after the team joins.
The program compares projected direct ticks against projected indexed,
binding and construction ticks. A resident table incurs zero construction.
Each segment rounds up to whole ticks. A tie retains the direct operation.
The comparison applies to the current invocation. Only the preceding
integer work admission considers subsequent guaranteed rows.

The provider owns a cost history. Its [compiled identity](context/system/algebra.mjs)
includes the exact expression, activation law, settlement, interval evidence,
and pricing graph. The compiler addresses each wire format and single or
shared traversal separately. Activation binds that coordinate to the
executable surface, worker grant, clock frequency, direct multiplication
count and physical table and link sizes. A change in those physical premises
starts a new history. The prices are local to the active provider. No weights,
user data or conversation state enter an economic observation.

The first invocation takes a snapshot of the opening balances.
Settlement publishes the differences. Replacing a receipt or starting
a new conversation leaves the balances intact. A comparison counts as
reuse when a required, nonempty quote includes an opening observation.
It still counts after the current request has measured both alternatives.
An unavailable quote and a zero-work quote are distinct. A necessary
direct execution under pressure supplies a new measurement, but no
comparison took place. No row is visited twice for calibration.

The compiler follows the two inputs of the comparison through the
cost graph. Each quote supplies both the amount of work to estimate and
the denominator for recording the actual time. The selected plan carries
its coordinate and work counts into settlement. The physical implementation
supplies named intervals. It consumes the plan once, after the team joins.
The [linker](context/system/emit.mjs) checks the largest per-invocation work
products using the declared context and each coefficient layout. The
calculation relies on positive extents and monotone multiplication.
The rate ledger uses 128-bit work totals and 64-bit elapsed ticks.
Checked counters reject overflow. They have no rollover protocol.

[The replay](context/tests/economy.py) checks the entire balance chain,
format by format, on both guest and native executions. The same numerical
readout must survive a cache hit and a conversation reset. Resetting a
nonempty opening balance must fail verification.

The [balance evidence](context/checks/settlement/balances.json) addresses
each economic relationship by its mathematical coordinate and physical
binding. A change in measured work or elapsed ticks produces a new version.
An idle interval preserves the previous version, even across unrelated
requests. The Console graph joins the last producer of each changed price
with the current request. Version hashing and adversarial replay take
place during qualification, outside the running contraction.

These measurements cannot establish a global optimum. The first observation
can bias later decisions, and the unused alternative receives no new evidence.
The price omits common transport, scanning for existing owners, eventual
packet destruction and possible displacement of other demands. Worker
scheduling, physical packet ownership, direct SIMD arithmetic, and the
allocator still require independent verification. The [whole-runtime
check](DERIVATION.md#whole-runtime-completion) remains authoritative.

## Joined worker demand

The platform [dispatch relation](context/system/dispatch.mjs) separates the immutable operation, borrower coordinate and interval. Prism derives the operation's binding from the first two operands. Only evaluation depends on the interval. Settlement closes the ordered sequence of claims. The compiler checks the result against the indexed demand and residence contracts before producing the platform source. A missing or changed relation fails live board admission.

The generated cursor admits the smaller of the independent extent and physical width. For a live cursor it advances by the ceiling of the remaining extent divided by that grant. A successful atomic advance yields exclusive access to its interval. A failed advance exposes no interval. The first success supplies a non-copyable grant to the typed callback. Later successes by the same borrower stay in that callback. An accepted offer which finds the cursor exhausted does no callback work.

The [host adapter](context/src/team.rs) still implements publication, interrupt delivery, withdrawal, type erasure and join. A worker must use the pointer returned by its successful offer exchange. Reading through a previously observed pointer before the exchange would let a withdrawn offer outlive its stack allocation. The owner joins active borrowers before dropping the operation. A grant's order constrains evaluation on that lane. It does not impose a global completion order on disjoint intervals. Linux's single-participant reference retains its direct evaluation.
