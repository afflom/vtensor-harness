# Prism bare-metal runtime and Qwen reference workload

See the [model contract and diskless example](../RUNTIME.md#model-driven-execution) for workload admission, dependency compilation, provider capabilities and reproduction commands.

Launch the AArch64 guest from Linux with Python 3 and QEMU AArch64 supporting multithreaded TCG, virt, GICv3 and PSCI via HVC. Follow the [board build guide](../README.md) to create the launcher and prism.img. Run the command below from their output directory. The guest loads its 45-position compiled system prefix and processes the model on the emulated CPU.

```bash
python3 prism-board-chat.pyz --ram 2349 --session my-chat.ctx
```

Enter one message per line. Use /quit to commit on a clean exit. Run the same command again to resume. Use /new to replace the current conversation with the prefix. Omit --session to discard all context on exit. In a named session a rejected request, interrupted run or failed verification leaves the previous committed file unchanged. The launcher stages a private sparse working volume beside the session file. Resuming may copy the file on filesystems without copy-on-write. The directory lock serializes named sessions in that directory.

Session files contain private token IDs, attention state and recurrent memory in plaintext. Use a trusted, private local directory. Digests check consistency against stored roots. They do not authenticate an external publisher. The checkpoint is bound to this provider build. Keep enough free space for the working copy and new extents.

The model image stays read-only. The firmware drives separate VirtIO devices for raw weights and writable history. Shared projections are mapped read-only. All inference, group selection and checkpoint serialization run inside the guest. Add --trace for timings, page counts, output bytes and score receipts. The raw completion check uses --raw with a single prediction. It bypasses the chat template and starts each request at position zero.

## Immutable shared projections

Run `python3 prism-board-chat.pyz --ram 2349 --trace --raw --tokens 1 'hi!' /reboot 'hi!' /quit` to exercise two independent QEMU processes. A clean /reboot closes the first VM and reattaches the same model representation to its successor. A named session commits and restores conversation state independently. Without a named session, the next VM starts a new conversation. /new only resets the current conversation.

The linker merges the page ranges of the decoder’s unconditional projections and parameters. The kernel ABI identifies gathered embeddings, sparse consumers and strided experts. The row count and quantization format do not determine when an operand is needed. A page shared by several operands enters the union once. The ordered ranges, page size and model plan determine the projection identity. Linux copies just that union into a private memfd, seals writes and changes to its length, then verifies each sealed page against the authenticated firmware directory. The launcher exposes this descriptor as a shared, read-only QEMU memory backend with ROM protection. The model volume remains on the raw block device. The launcher's device-tree check verifies the size and adjacency of the two regions. The guest matches the directory identity, offsets and lengths before accessing any projection. A new guest maps the same sealed bytes without another copy.

The trusted launcher, kernel and hypervisor enforce this boundary. Use Linux with memfd sealing, /proc/self/fd, and a QEMU virt machine supporting memory-backend-file with readonly, rom and share enabled. The private RAM requested by --ram ends at the ROM base. The ROM adds its own address range and retains its existing host allocation. For this volume, 2,349 MiB of private RAM plus 1,741.1875 MiB of ROM occupy 4,090.1875 MiB of guest address space. The ROM is shared across VM boots within the launcher and released when its final descriptor closes. An independent launcher must verify a fresh image. Invalid geometry or a verification failure stops admission.

SEALED reports preparation time. PHYSICAL reports private and mapped byte counts and the ROM base. SOURCE splits logical bytes between ROM and the raw weight address space, which includes resident hits. INTEGRITY counts unique mapped pages touched in the request and pages checked after transfer. EXTENTS verified covers raw fills only. A weight may touch several intervals. Each mapped slice ends at its interval boundary and each pending raw read stops at the next ROM interval, including coalesced reads.

Run `python3 tests/seals.py` to exercise immutable storage and `python3 tests/lifetimes.py OUTPUT_DIRECTORY` to test two boots using the packaged launcher and matching volume.

## Parallel execution

The Linux launcher counts distinct physical cores available to its CPU affinity mask through sysfs. It asks QEMU for that machine's device tree, validates the PSCI conduit on multicore machines and passes the CPU affinities into the guest. The guest partitions the existing stack reservation into private stacks. One CPU retains exclusive ownership of the heap, storage queues, residency decisions and causal state. It starts secondary CPUs as an operation exposes independent work and joins every outstanding borrow before the request settles. Idle CPUs sleep in WFI across requests. The guest powers them down once at provider shutdown. `TEAM joined` reports each frame’s peak width and worker batches. `TEAM offline` counts secondary CPUs confirmed offline. The CPU waiting for a claimed job sleeps until the borrower releases it. The guest discovers GICv3 and VirtIO interrupts from the board description. A disk completion requires both an interrupt and a validated queue entry. The guest still verifies the requested weight pages before exposing them to a kernel. The launcher's CPU count reflects affinity and topology. It does not account for other processes competing for those CPUs or memory.

A single scheduler divides verified page work and complete output rows into disjoint ranges. A worker only claims ranges that remain available. The boot CPU participates and waits for every borrowed slice to be released. Each row retains its own exact accumulation order. Dense and packed rows use the same scheduler. The serial reference build and the guest check the same compiled SURFACE. The ADMITTED identity includes the available CPU count. The separate CONTRACT identity permits restoring the same verified state across widths. See the [runtime contract](../RUNTIME.md). Limiting the launcher's CPU affinity to one core executes the same firmware with one worker.

## Weight residency

The compiler declares page ranges for projections used independently of expert selection. The board reads the compact ROM in place. Its arena holds only raw pages. The native reference retains its existing slot layout and verifies raw media. A reserved slot has no readable mapping until the entire transfer passes verification. The current decoder treats embeddings, sparse query projections and routed experts as selected inputs. The parameter cache already owns decoded norms, biases and convolution inputs. On the board RESIDENCY reports ROM capacity, zero shared-slot fills and hits on temporary verified ranges.

For the remaining slots the price of retaining a page depends on the number of completed causal frontiers that needed it. A frontier is one evaluation of a set of pending positions. A page used by several tokens in one such evaluation still requires one load. Its demand becomes visible to eviction decisions only after the evaluation closes. This prevents the current traversal from increasing the apparent value of its own early misses before reaching later hits. Equal prices preserve the existing owner. Counts describe previous use, with no guarantee of future routing.

### Returning RAM to the weight arena

The boot core reserves a machine word per physical page for allocation end counts. After evaluation or reset, the core locates the last page with a live allocation ending in it. It unlinks free blocks in the released tail, revokes affected weight and transfer mappings, then exposes the new capacity. Shared addresses keep their placement and require verification before publication. Routed pages lose their old directory and priority entries. Untouched slots remain valid. The OWNERSHIP receipt reports the number of heap pages returned and the resident capacity before and after the handoff. Releasing a transfer reservation can also increase capacity. Interior holes remain available to the heap.

## Provider scheduling

The linker projects the live result roles of each observation onto the linked layer bindings. The mixture includes its nested expert roles. The allocator estimate uses the checkpoint's actual selected multiplicity, projected dimensions and allocator classes. The image carries the peak per-position estimates for advancing state and producing output. Each dispatch recalculates the batch from current private capacity. It preserves the unprocessed suffix for the next dispatch.

Embedding gathers and expert projections use the same verified delivery schedule. The gather index maps each distinct row address to its first consumer. The board reads those rows in physical order and restores the original order and multiplicity before evaluation. On a mixture miss, routing produces one ordered plan per distinct selection. The scheduler removes mapped ranges, live slots and verified temporary hits from the selected page union. It packs missing ranges into a disjoint lease, stopping at the device's per-descriptor limit. Free slots support durable publication. Under pressure, the measured transfer and restoration costs can justify a temporary lease spanning several disjoint ranges. The loan protects current hits and ends when the consumers finish. Other demands compete at consumption. Each consumer retains only its selected span.

The VirtIO driver derives its ring from the advertised descriptor count and the split-ring protocol. It submits independent chains together and reconciles each completion by head, status and returned length. The verifier checks every page against its logical digest before the directory publishes the group. Output assembly preserves position and routing rank independently of completion order.

`SCHEDULE` records grouped submission waves, grouped read descriptors, grouped pages and total queue submissions. The last value equals all reads minus grouped reads plus waves. The guest still verifies the full distinct input. Grouping reduces notifications and synchronization even when the page count is unchanged.

Run the following from this directory with the linked image, launcher and model volume. Use a fresh evidence directory containing `prism.img` and `prism-board-chat.pyz`. The pressure test derives a reduced private RAM size from the control VM's first live page set. The sealed projection ROM remains separate. The corruption tests operate on private sparse images.

```sh
python3 -B tests/continuity.py DIRECTORY
python3 -B tests/pressure.py DIRECTORY
python3 -B tests/extent.py DIRECTORY
```

## Direct weight transport

The disk address and the verified page digest still identify each weight page. The provider groups adjacent missing pages into a pinned extent when their destinations are contiguous. It stops at a resident hit, a gap in confirmed demand, available physical memory or the device transfer limit. Adjacent projections with common inputs share an exact activation partition. A singleton bypasses partition construction. Gate, up and down weights for a selected expert can arrive together in permanent slots or a temporary range. A verified temporary range can be borrowed until the next overlapping transfer or heap reclamation. Every borrow checks the live physical boundary. The down projection consumes the gated activation only after it is available. GROUPS records the number of partitions actually built, transfers that crossed a projection boundary and additional pages delivered by those transfers. Newly admitted bytes arrive in their final slots. The firmware checks the device's completion length and status and validates the page digests in parallel before computation or publication, reporting the lowest invalid page index on failure. Reads on a hit use verified memory directly. A negative test changes one interior page of a private sparse disk and checks that the board refuses that page before prediction.

A pinned extent can arrive in successive disjoint reads. While workers verify the completed portion, the boot CPU transfers the next portion directly into its final slots. The boot CPU joins the checks after the device has returned ownership. Every page must pass its original digest before the consumer sees any part of the extent. An overwritten slot requires fresh delivery. This transfer policy applies to raw pages. Mapped bytes remain outside the arena, its eviction queue and its heap reclamation boundary.

Each extent uses the minimum number of whole-page reads allowed by the device descriptor. A contiguous resident hit returns the exact slice of ownership epochs along with its verified extent. It checks the physical boundary once, so no per-page directory lookup or repeated capacity calculation is needed to update reuse counters.

DELIVERY reports logical extents, pipelined extents and pages workers checked in waves with another read scheduled. Worker pages measure participation, not the exact duration of overlap. EXTENTS reads counts physical requests. TIME io includes device waits and TIME verify records the remaining exposed verification and scheduling time.

The provider times each read and its verification on the guest clock. At capacity, it compares the time to verify a group with the cost of delivering the same pages individually, including disk time in both measurements. For a run of pages declined for residency, the scheduler estimates request cost using the number of times it has encountered the same contiguous demand length in this frontier, plus one measured single-page read and check per additional displaced page. Split fragments do not create new demand observations. It charges the existing workspace no displacement cost. It chooses the least costly feasible width for that estimate. The selected workspace comes from the same physical RAM as resident weights. The heap can take over temporary slots while a request runs. The board releases the workspace reservation when the request completes. Measured prices and workload vary. The policy cannot guarantee minimum end-to-end time. The EXTENTS trace separates requests, verified pages, direct installs and transient bytes.

Attention and routing use the same streaming rank operation. The model provides the number of winners. A heap retains only that many candidates, with the worst winner at its root. Equal scores keep their original index priority, including signed zeros. Attention consumes the selected groups in causal order and includes the incomplete tail. Expert routing consumes winners in score order.

The decoder projects index queries only for the intersection of observed outputs and the sparse part of the batch. Unobserved updates retain the original KV words, pooled index keys and pending tail. Newly completed overflow groups are sealed without reading prior groups. The next actual query still scores every independent historical key exactly once. The decoder streams rows directly from the ordered live map and updates every head in its original causal order.

Page observations and pending demand each track changed bitmap words. A request clears only touched observation words. Settlement updates only marked demand words, even when consecutive frontiers belong to the same request.

## Shared projections

A verified model extent identifies the weight, row and block consumed by an operation. The decoder groups bit-identical kernel inputs before contraction. This includes the scale and integer codes for packed operands. Distinct packets that need the same coefficients share one block preparation. Each packet has its own sum, scale correction and ordered floating-point reduction. Each selected expert owns its weight blocks. Gate, up and other compatible projections across experts reuse the input packet and its grouped sums. A descriptor stays live until the final consumer of that block finishes. The guest retains eligible exact products within the admitted instance.

### Shared affine contributions

Within a missing composition, multiple affine projections can consume the same quantized activation. For each block the kernel derives the exact signed group sums from the activation. It forms a table indexed by group and the minimum code from the SDK. Every entry is the integer product of that group sum and minimum. Different weights can use the same entry even when all other fields of the row differ. Only the selected correction terms are added together. Each row keeps its own scale, residue products and ordered floating-point reduction.

The provider considers a table only for multiple consumers whose activation and correction equations agree. It counts the direct integer products per block over the requested rows. The AArch64 implementation already combines two corrections per packed multiplication. The table must require fewer products and its projected allocation must fit the live discretionary space after reservations and retained results. Overflow rules the table out. This proves a reduction in the specified integer work. It makes no prediction about elapsed time.

The owner CPU binds each table once to its live activation. Completed products retain no table. The PARTIAL receipt reports construction, additional bindings, entries, logical selections, cumulative table bytes and binding ticks. Binding includes partitioning and input preparation and contributes to request latency outside STREAM. Signed grids have a separate reduction.

### Causal continuity

For IQ3_XXS and IQ3_S, one consumer reads signed dictionary groups directly from the verified unit. Multiple consumers prepare the block once and reuse its groups while preserving each independent reduction. The GRID receipt counts each group once at dispatch. FORMAT counts blocks per consumer, so a shared group contributes more than once to the applied work.

FP32, FP16, IQ4_NL and Q1_0 table reads decode directly into the destination. A unit crossing verified spans uses scratch for that unit alone. TABLE counts bytes presented to the decoder as borrowed or stitched. These counts measure table input, independently of physical transport and verification.

The [Console board model](system/console.json) supplies the lifecycle and facet admission program. The [provider lock](checks/provider.json) binds this emission to the exact SDK lifecycle implementation. Full builds check the canonical model address, emitted artifact, embedded model address, receipt, facet identities, operation grants, object lifetimes and all allowed and denied transitions. The tests use the harness’s existing Prism SIMD manifest. They run before any guest can serve inference.

From this directory, run `node tests/contract.mjs` with the harness dependencies installed and Rust available. The check replays the real SDK state machine against the Console guest, including unchanged state on refusal. For an intentional model revision, validate the original input with Prism, emit its WebAssembly, replay the contract and update the reviewed provider lock together. A new provider or executable identity changes the continuation contract. Keep previous checkpoints with their original firmware. The model volume can be shared between compatible firmware revisions.

These checks cover the board projection of model identity, executable binding and state transitions. The board remains a UART provider. The UOR Containers HTTP service, namespace publication and release authority have their own contracts.

Within one private raw-completion session the guest and native decoder intern an edge by its exact parent and token. The admitted model, program and numerical surface stay fixed for the life of the store. Each edge addresses an ordered set of layer changes by stage and role. The directory compares complete integer keys. A single lookup pass carries the live predecessor and terminal observation to generation. A persistent retirement index orders requests oldest first and children before parents within each request. Pruning removes only the necessary entries and preserves the current request until publication finishes. Equal text endings, equal scores and reused physical addresses have no authority to merge distinct parents.

At each recurrent stage and position the provider admits the independent heads as one frame. Immutable operands may be shared. The decoder splits the state, output, decay and correction slices before dispatch so each worker owns only its assigned writes. All borrows end before the next causal step. The owner verifies that every task completed exactly once with the original activation and settles individual receipts in model order. Failure rejects the frame and its unpublished state.

When a layer has no predecessor memory, its key contraction on the decayed zero matrix is exactly positive zero. The initialization kernel validates the finite key and decay, forms the rounded correction and writes the full successor directly. Adding positive zero after multiplication preserves the reference sign for zero products. Every requested projection still uses the original exact contraction. An allocated predecessor follows the ordinary kernel even when its numerical values happen to be zero. Restored corrections use the same frame scheduler.

The DELTA receipt gives the frame count, model head count, initial rows and elapsed provider ticks. A head receipt remains a single unit of numerical work. Initial rows count avoided key contractions. The clock covers dispatch, arithmetic, join and settlement, excluding split preparation and weight transport.

An extension of the live sequence advances only its new positions. A different branch restores the longest retained predecessor and evaluates its suffix. Each recorded recurrent update retains its normalized key, the SDK's rounded FP32 decay and the rounded FP32 correction for each row. The correction depends on the exact predecessor. Restoration multiplies the predecessor by its decay and adds the product of key and correction, preserving both multiplication roundings before addition. It skips the exponential and the contraction against the decayed row. It only copies convolution inputs still visible at the next fresh position. Attention history and recurrent updates remain causally ordered. Attention receives the original FP16 key and value words, with FP32 index inputs and the original pooling and selection order. No coefficient projection is needed for this reconstruction. The regenerated memory remains a live state, not a stored dense matrix at every edge.

A terminal activation supplies the input to the vocabulary projection. A retained terminal from a different branch can be read without disturbing the live branch. Each newly selected token determines the next exact edge. When that child has a terminal activation, generation continues from that activation. At the first missing observation the decoder reconstructs the required predecessor and advances the missing suffix. READOUT counts resolved observations independently of any vocabulary product hits. The decoder resolves its vocabulary product, chooses the token and computes the full digest. If a shorter request ends at a previously unobserved interior transition, the decoder advances from its parent to produce the missing terminal. Further generation requires complete state.

Capture applies to raw completions only. The allocator class estimate uses linked tensor dimensions and includes space for a possible readout. Admission compares measured frontier time per position with estimated storage restoration cost. Available discretionary memory, working space and product charges bound retention. Under pressure the directory retires older branches from their leaves and protects the current ancestry during publication. This estimate is not an exact heap measurement. Memory pressure can shorten the retained prefix without changing the requested context. The /new command, provider shutdown and rebinding discard private paths. Checkpoints omit these records. Chat continues to append its framed turns.

CONTINUATION reports reused and new positions. DEPENDENCIES distinguishes directory matches, reconstructed positions, detached readouts, retained edges and their estimated byte charge. WORK includes the recurrent updates used to restore state. CORRECTIONS reports rows captured before retention decisions, restored rows and the clock ticks for the complete reconstructed prefix, including attention and convolution. Each restored row avoids one key contraction. Fresh positions still evaluate that contraction. Run `python3 -B tests/continuity.py DIRECTORY` with the matching launcher and disk in a fresh directory. The regression checks divergence, nonconsecutive readout, extension, truncation, reset and score digests. The RAM input and prompt fixture come from checks. Run `python3 -B tests/generation.py DIRECTORY` with the native binary and disk to check multi-token re-entry and the transition from a retained observation to a fresh position.

### Reusing products

The store binds one immutable admitted model and numerical program. Within that scope a matrix address identifies its full verified extent, including the selected expert. Keys compare every input consumed by the kernel, including scales, signed zeros and grouped sums. Identical inputs used by different matrices share the input encoding. Each matrix keeps its own output. The expert mixture has a separate key space indexed by linked layer and exact dense input. The mixture is position-local, so a hit replaces the router, selected expert products, shared expert and ordered reduction together. Its internal products have no separate retained copies. Attention state, history and recurrent updates advance once per newly evaluated position.

Only missing inputs participate in a coefficient stream. The resolver restores consumer order before proceeding and prevents speculative transfers through a completed projection. A product must save more measured projection work on a reuse than the measured cost of restoring its charged storage. This is a cost estimate. It does not predict a guaranteed future hit. Remaining provider space excludes the common weight layout and the active position workspace. The provider reserves live workspace and recorded or pending transition storage before it prices retained products. Products from independent frontiers can coexist while capacity permits. Recalculation cost, reuse and age determine which products survive pressure. The provider builds a heap of candidates when capacity shrinks and removes entries until the remaining charge fits. Each distinct encoded input owns a collection of operator-specific results. The provider prices each candidate at its incremental storage cost. A new operator can reuse an existing input even if the caller supplied a separate allocation with identical bits. The last result releases its input. The provider charges a shared input once until its final owner leaves. Estimated allocation classes cover payloads and descriptors. They exclude map nodes and heap fragmentation. The explicit conversation reset and provider shutdown discard products. Product data stays in memory and does not enter serialized checkpoints.

The greedy vocabulary consumer requests a winner, a score count and a BLAKE3 digest over all little-endian FP32 scores. On a miss it computes every score, keeps the first maximum and hashes the complete vector. Only that reduction competes for retention under the exact encoded input and projection address. A vector request cannot consume a reduction. Eviction requires full recomputation. The guest still confirms the result and resolves token bytes at each observation. `REDUCTION` records the scores scanned and elapsed ticks. Both counters stay at zero on an exact observation hit.

The RETAINED receipt separates the number and estimated cost of retained inputs from the cost of their results. Their charges must sum to the product inventory. READ_PLAN gives the maximum pages per device transfer and the required transfer count across the actual extents. The guest counts completed transfers independently. A split transfer is valid when the device requires it. The continuity checker also tests both single-transfer and split-device receipts.

The PRODUCTS receipt reports matrix hits, mixture hits, insertions, current charged bytes and coefficient bytes skipped at the matrix boundary. A mixture hit avoids planning its private matrices and is counted separately. CONTRACTIONS and SHARING count actual issued work and do not estimate the internal work of a skipped mixture. Compare the full streams and complete score digests against a control build. A product hit alone preserves no causal state.

The packed dictionary separates the SDK magnitude grid from its sign actions. Compact IQ3 selectors address a composition of the SDK parity map and the sign action, compiled into the image once and shared by every expert. Explicit IQ3 masks address sign actions directly. When a block serves two consumers, a pair of independent accumulators can consume the same decoded group immediately. A wider batch continues to prepare each block once. There is no change to routing, the number of consumers or the order of any floating-point reduction.

For affine K formats, one minimum multiplies a full group sum. On AArch64, let r be a power of two large enough to contain the signed sum of all correction products. The packet supplies a + b·r once for two group sums. Each weight block supplies n + m·r once for the matching minima in reverse order. The middle digit of their product contains a·m + b·n. The bounds in src/dual.rs make it safe to bias the low digit, discard the high digit and sign extend the middle digit after accumulation. The width follows from the SDK geometry. The integer identities are checked in tests/Demand.lean. Tests against the SDK cover the packed correction, both sign encodings and independent accumulators. The BASIS trace counts packet block constructions, bytes per block, dictionary bytes (including composed actions, excluding the SDK parity source), and omitted final MLP positions. Layout sizes do not measure peak memory usage.

The demanded outputs determine which position-local projections execute. Interior stages feed all positions forward. The last stage advances keys, values, pool selection and recurrent state for the full causal sequence. Only the final requested prediction consumes an output. Prefix compilation and intermediate input chunks stop after updating that state. Use tests/run.py with a freshly built native SDK to compare against the complete signed grid and reference row kernels. Use tests/continuation.py with the previous and current launchers to compare subsequent predictions on the same model.

The guest borrows complete rows from pinned coefficient memory. Only rows spanning physical extents use the reusable contiguous scratch space. The SHARING trace records block applications, preparations, avoided preparations and bytes borrowed or stitched at this boundary. It counts one unit per dense row or packed block. Avoided preparations are relative to individually decoding each distinct packet. Bytes borrowed still require reading and verifying the underlying page on a miss.

The command above uses the test RAM size. The guest derives the active set from the supplied memory. The full model disk remains unchanged and the launcher verifies the replacement firmware and its coefficient table at boot. Saved sessions from a different firmware identity require the original launcher. Use a fresh session name for this build.

## Context contract

The model header specifies 1,048,576 causal positions. Admission counts actual history, pending framing and input. The model can predict a token from its last valid input position. Generating further positions past the declared limit is rejected. A restart resumes the same positions. It does not extend the model or rewrite history.

The guest estimates a prompt batch from available capacity and linked operand dimensions. It evaluates successive subranges in causal order and reads the output head only at the end of the prompt. No fixed prompt-length cutoff is added. This estimate does not guarantee that the system can allocate every legal request on every machine.

The admitted trunk has ten selective attention layers. Each layer uses two KV groups of width 256, storing keys and values in FP16. Its index selects up to 512 complete groups of four positions plus an incomplete tail. Groups leaving the selection are sealed once. A later selection reloads the original group and checks its digest bound to plan, role, layer and ordinal. Persisted groups keep their addresses on subsequent eviction. The decoded state follows the same attention order as the existing model.

After a selection the live KV payload across those layers is at most 42,004,480 bytes, including three pending positions per layer. This figure excludes allocation slack, transient work, the extent directory, index tiles, state, history and weights. Retaining every KV row at the declared maximum would take 20 GiB. An observed sparse query scores every historical group in order. It retains complete FP32 tiles when the shared heap has room beyond the estimated workspace for one position. It records an immutable address at checkpoint or under memory pressure. A restored tile is verified on first use and kept when affordable. INDEX distinguishes resident scans and fetched tiles. At capacity the guest still streams archived tiles. The residency decision uses the current capacity estimate and cannot predict future heap growth. No million-position end-to-end run was attempted.

## Verification

The context test crosses the model-derived sparse boundary with both resident and archived tiles. It checks zero historical reads during unobserved updates, exact FP16 rows and causal ordering against independent full rankings. A separate selection-only case exercises the full declared group count. The residency and path tests cover repeated settlement, request boundaries, readout identity, pins and retirement order.

The guest wrote the model's real prefix to disk and a second boot restored it. An independent reader reconstructed the original 67,153,183 bytes from the checkpoint. The corruption test changed a KV byte and verified rejection before Ready. The storage test used synthetic rows at the model's true dimensions for 2,565 positions. It tested repeated eviction, reloading and index traversal. This was a component test, separate from the firmware inference test.

Results for the previously published comparison are in [checks/shared/results.json](checks/shared/results.json). The VM check uses two raw input positions and one prediction. A second boot runs that same independent request twice to test worker restart, resident reuse and score stability. It compares the complete score digest to a pre-change host run. The separate x86-64 test runs two chat turns and compares the full score vectors by digest to a serial control. The one-position and split tests in checks/verification.json and the older comparisons in checks/exchange.json are historical controls.

Lean and leanchecker verified the abstract ownership, ordering, residency and no-rewrite lemmas in tests/Demand.lean. The shared_preparation theorem establishes that looping over blocks first preserves the ordered fold for each consumer, even when the reduction is non-associative. The proofs assume successful verified reads. Rust, VirtIO and boot behavior have separate executable tests.

## Reproduction

See [the build guide](../README.md) for the source-only checks and full disk build. The archived traces cover the QEMU guest and independent x86-64 numerical reference. The historical comparisons preserve their original provider identities.

## Measured results

These archived runs predate the shared model runtime and portable checkpoints.

The AArch64 guest used 6 virtual CPUs and 2,349 MiB of RAM. It booted in 0.56 seconds. The raw input `hi!` used 2 positions and produced one prediction. All 248,320 scores matched by digest. This measures raw completion under QEMU. Interactive guest chat and physical ARM hardware were not timed.

| Seconds | Prior serial firmware | Parallel firmware |
| --- | ---: | ---: |
| Verification | 41.23 | 14.65 |
| Projections | 39.24 | 10.61 |
| Disk transfer | 9.35 | 6.09 |
| Other guest work | 5.14 | 7.06 |
| Submission to prediction | 94.96 | 38.40 |

The guest verified 38,146 unique pages in 3,145 requests, prepared 27,366,696 blocks for 48,118,352 applications and borrowed 2,452,954,968 of 2,456,199,168 projection bytes directly. The component timings use the guest clock. The launcher measures submission to prediction independently. These are individual observations with the same model disk and VM RAM. Host load and filesystem cache state varied.

For comparison, the intermediate parallel implementation priced grouping by disk time alone. On one run it chose 6,964 reads, with 20.85 seconds for transport and 20.11 seconds for verification. The new scheduler uses the measured time to deliver verified bytes. The observed widths depend on workload and system load. The synthetic pricing test holds disk cost constant while varying verification cost.

In a separate two-request run after reboot, the first prediction took 55.32 seconds, including 23.94 for verification and 18.15 for projections. It needed 3,149 reads for 38,146 pages. The next independent evaluation took 31.12 seconds, including 4.26 for verification and 16.61 for projections. Only 5,295 pages needed to be loaded again. Both evaluations performed the complete numerical workload and returned identical scores by digest.

The serial x86-64 build passed 4,400 packed row comparisons. All 6 predictions in the two-turn chat matched their control by digest. Checkpoint and weight corruption were rejected. The full logs are in checks/shared in the source archive.

For a measured cross-operand count, run `python3 -B tests/partials.py /path/to/prism.img /path/to/trace.log` after building the native SDK. Use a fresh raw VM trace with an uncached first prediction. The audit validates each participating weight page and independently decodes its minimum codes. It counts up-projection selections that the gate already selected at the same group and activation block. It reconciles those counts with PARTIAL. This audit is specific to the linked shared-expert layout and runs outside inference.

## Model-driven execution and replay

The [execution compiler](system/machine.mjs) links the [host contract](system/board.json), [decoder contract](system/decoder.json) and the released programs. The forward pass selects the live stage result from the observation. Replaying a retained branch first resolves the exact parent and token. Within each stage, the released successor edges determine which history, recurrent memory, KV row and pooled index updates are required. A missing effect, duplicate producer or reordered operand fails the link. The parent path is checked before the restored state can serve a fresh position.

The expert operation uses the same typed workload linker as the outer stage. The router and the shared expert gate borrow a single input and use one joint projection plan. The selected branch consumes the routed rows, while the shared branch consumes the original activation. The final reduction receives the selected terms in their original ranking order and the shared contribution last. The verifier rejects missing terms, duplicate ownership and incorrect input types. Permuting node declarations leaves the generated program unchanged.

The transition schema supplies both the payload checks and the allocation charge. Rust computes the charge once at compile time from the linked dimensions and layout of the target types. Retention is still an estimate. The charge reserves space for a possible readout and the provider owns allocator bookkeeping. The generated cost expressions use observed transport and verification work. Capacity, active workspaces and product ownership constrain retention.

The [lexical compiler](system/partition.mjs) builds a scanner from ordered productions, Unicode tables and the released contraction set. It scans the request in UTF-8 without copying it into a vector of characters. The fixed chat tokens and the dynamic input share the same lexical binding. Exact matches bypass the provider's adjacent-pair merge queue. Other segments reuse the queue and the storage for adjacent tokens within the request. The following comparison requires a linked model and includes vocabulary entries, adjacent entries, all Unicode scalar values, long inputs and chat control text.

```bash
set -o pipefail
rustc --edition=2021 -O tests/lexical.rs -o target/test-lexical
node tests/lexical.mjs | target/test-lexical
```

## Decoder programs and verification boundary

The [Console record](system/decoder.json) contains the admitted decoder model and its emitted lifecycle. The [compiler](system/projections.mjs) regenerates the released programs and the rank implementation inside a temporary build tree. It compares their identities with the admission before linking. For this checkpoint the seven programs contain 297 operation occurrences and cover 43 distinct weight roles. These counts describe the release. The linker derives the sets from the programs.

| Input | Build result | Check |
| --- | --- | --- |
| Ordered program dependencies and successor states | Port bindings, working sets, projection groups and disk schedule | Every port resolves and every dependency contributes to the result or a successor |
| Common expert selector | Gate, up and down extent bindings | All three consume the same selection |
| Rank program and routing equations | Expert gains, winner selection and streamed candidate ranking | Ties, underflow, selected probability mass and ordinal order |
| Ordered row expressions | Checked operations over scalars, rows, half precision rows and strided columns | All operands consumed, precision and arity checked, shape checked before mutation |
| Chat grammar and verified lexical tables | Fixed token sequences for the initial prefix, following turns and replies | Table digests, checkpoint identity, template identity and token bounds |

The [row compiler](system/numerics.mjs) reads each expression from the model. Port zero is the previous output value. Other inputs are immutable. The compiler lifts coordinate-independent terms out of the loop and preserves the declared nesting of floating-point operations. For example, the conditioning branch evaluates the two incoming contributions together before adding them to the residual. The convolution reads one column of the tap matrix. The expert mixture updates the result in selection order. The [differential tests](tests/exact.rs) cover each emitted map, including signed zero and cancellation.

The model identity and provider identity have different scopes. The provider identity covers firmware sources, build scripts, hardware bindings, checkpoint description and pinned SDK input manifest. A source change requires a new admission. The trusted implementation includes the lowering rules, numerical kernels, token-pair merge queue, path index, free lists, scheduler, interrupt handling and native instructions. A digest establishes which code was linked. Proving those implementations equivalent to the graph for every possible input would require additional evidence. The Wasm receipt, Lean lemmas and full-score regression checks each have the narrower scopes described below.

The board also reports the released rank identity in `RANK`. The sparse index projects keys to scores as the rank program consumes them. Only the current temporary tile and the retained candidates need storage during that traversal. The historical sharing test reads the activation that was captured with its traces. A fresh run of `system/shared.sh` records the current activation alongside the new traces.

Run `node tests/contract.mjs` from this directory with the harness dependencies installed. The source packager repeats this check against the extracted archive with `HARNESS` pointing to the matching checkout. A standalone rebuild requires those external decoder and compiler dependencies.

## Numerical projection contract

The [board model](system/console.json) binds the provider and settlement identities to the decoder's packet and reduction definitions. [Projection lowering](system/projections.mjs) recomputes these identities, verifies the released decoder dispatch and checks every wire binding before emitting Rust. The firmware reports the activation and reduction addresses in EQUATIONS at startup. Run `node tests/contract.mjs` from this directory with the harness dependencies available to test admission and rejection.

The [arithmetic admission](system/arithmetic.json) carries the numerical equations, the complete Prism Console decision and its emitted Wasm receipt. The linker replays the lifecycle, checks the model address against [the release pins](checks/provider.json) and requires the same board, capability, activation and reduction identities. It resolves the conditioning minimum from the decoder's signed root operation. A change in the equations requires new admission and a matching pin.

The [typed compiler](system/numerics.mjs) generates Rust for the decoder's scalar operations and ordered reductions. It checks argument order, liveness, arity and precision. A dense product rounds in binary32 before widening. A router sum widens each score before addition. The two reciprocal square roots have different rounding points. Indexed and explicit signed grids share a state update and retain separate finalizers. The firmware uses the generated methods directly and reports the arithmetic address in `ARITHMETIC` at boot.

The Wasm receipt attests the emitted lifecycle. The board compiler and its register bindings, SIMD integer products, SDK operations, transcendental implementations and target compiler remain trusted. The Lean statements `split_registers` and `shared_update` establish order preservation under their stated hypotheses. Run `bash bare-metal/check.sh --laws` from the repository root for the admission and proof checks. After the native build, `python3 -B tests/run.py /path/to/prism.img` exercises the generated arithmetic, rounding boundaries, table lookups and packed projections. The VM continuity and pressure tests require both arithmetic and decoder receipts and compare full score digests. The [continuity fixture](checks/continuity.json) records the nine predictions from the previous board revision, including different prompts with the same winning token.

Each input owns one packet per distinct activation equation. Within an operation the provider constructs one partition for that equation, including nonadjacent uses. Q4_K, Q5_K, Q6_K, IQ3_S and IQ3_XXS share a grouped packet. Only Q4_K and Q5_K also share the affine correction equation. Each matrix retains its own ordered accumulator.

The signed grid uses the AArch64 dot-product kernel. The pair-table implementation lives in the independent numerical tests. Requests never benchmark the competing kernels. The following checks exercise the signed contribution identity and measure overlap after the native SDK build.

```sh
python3 -B tests/run.py /path/to/prism.img
python3 -B tests/signed_overlap.py /path/to/prism.img
```

The second check verifies participating weight pages and compares the first gate expert with its own up projection and that of the last expert for each IQ3 family. It requires equality at the same activation coordinate and counts repeated signed coefficient pairs before group scaling. It tests potential reuse for a common input, independent of which experts a particular prompt selected.
