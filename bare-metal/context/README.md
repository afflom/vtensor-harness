# Prism bare-metal parallel verification and projections

Launch the AArch64 guest from Linux with Python 3 and QEMU AArch64 supporting multithreaded TCG, virt, GICv3 and PSCI via HVC. Follow the [board build guide](../README.md) to create the launcher and prism.img. Run the command below from their output directory. The guest loads its 45-position compiled system prefix and processes the model on the emulated CPU.

```bash
python3 prism-board-chat.pyz --ram 2349 --session my-chat.ctx
```

Enter one message per line. Use /quit to commit on a clean exit. Run the same command again to resume. Use /new to replace the current conversation with the prefix. Omit --session to discard all context on exit. In a named session a rejected request, interrupted run or failed verification leaves the previous committed file unchanged. The launcher stages a private sparse working volume beside the session file. Resuming may copy the file on filesystems without copy-on-write. The directory lock serializes named sessions in that directory.

Session files contain private token IDs, attention state and recurrent memory in plaintext. Use a trusted, private local directory. Digests check consistency against stored roots. They do not authenticate an external publisher. The checkpoint is bound to this provider build. Keep enough free space for the working copy and new extents.

The model image stays read-only. The firmware drives a second VirtIO device for writable history. The launcher provides transport and lifecycle management. All inference, group selection, checkpoint serialization and extent verification run inside the guest. Add --trace for timings, page counts, output bytes and score receipts. The raw completion check uses --raw with a single prediction. It bypasses the chat template and starts each request at position zero.

## Parallel execution

The Linux launcher counts distinct physical cores available to its CPU affinity mask through sysfs. It asks QEMU for that machine's device tree, validates the PSCI conduit on multicore machines and passes the CPU affinities into the guest. The guest partitions the existing stack reservation into private stacks. One CPU retains exclusive ownership of the heap, storage queues, residency decisions and causal state. It brings up the other CPUs on request and confirms that they power down at the end of each turn. During an active turn idle workers poll for work. The launcher's CPU count reflects affinity and topology. It does not account for other processes competing for those CPUs or memory.

A single scheduler divides verified page work and complete output rows into disjoint ranges. A worker only claims ranges that remain available. The boot CPU participates and waits for every borrowed slice to be released. Each row retains its own exact accumulation order. Dense and packed rows use the same scheduler. The serial reference build and the guest check the same compiled SURFACE. The ADMITTED identity includes the active CPU count, so changing the available width requires a fresh checkpoint. Limiting the launcher's CPU affinity to one core executes the same firmware with one worker.

## Direct weight transport

The disk address and the verified page digest still identify each weight page. The provider groups adjacent missing pages into a single transfer when their destinations are contiguous. It stops at a resident hit, the operand boundary, available physical memory or the device transfer limit. Newly admitted bytes arrive in their final slots. The firmware checks the device's completion length and status and validates the page digests in parallel before computation or publication, reporting the lowest invalid page index on failure. Reads on a hit use verified memory directly. A negative test changes one interior page of a private sparse disk and checks that the board refuses that page before prediction.

The provider times each read and its verification on the guest clock. At capacity, it compares the time to verify a group with the cost of delivering the same pages individually, including disk time in both measurements. For a run of pages declined for residency, the scheduler prices the required requests plus one measured single-page read and check per additional displaced page. It charges the existing workspace no displacement cost. It chooses the least costly feasible width for that estimate. The selected workspace comes from the same physical RAM as resident weights. Its high-water reservation reduces resident capacity for the rest of the boot and may itself be reclaimed by the heap. Measured prices and workload vary. The policy cannot guarantee minimum end-to-end time. The EXTENTS trace separates requests, verified pages, direct installs and transient bytes.

Attention selects the required score ranks and sorts those indices into causal order. Expert routing orders only the selected entries by score. Equal scores keep their original index priority.

## Shared projections

A verified model extent identifies the weight, row and block consumed by an operation. The decoder groups identical activation bit patterns before contraction. Distinct packets that need the same coefficients share one block preparation. Each packet has its own sum, scale correction and ordered floating-point reduction. Routed projections share only within the selected expert. A descriptor stays live until the final consumer of that block finishes. No per-model expansion or cross-turn activation cache is required.

The guest borrows complete rows from pinned coefficient memory. Only rows spanning physical extents use the reusable contiguous scratch space. The SHARING trace records block applications, preparations, avoided preparations and bytes borrowed or stitched at this boundary. It counts one unit per dense row or packed block. Avoided preparations are relative to individually decoding each distinct packet. Bytes borrowed still require reading and verifying the underlying page on a miss.

The command above uses the test RAM size. The guest derives the active set from the supplied memory. The full model disk remains unchanged and the launcher verifies the replacement firmware and its coefficient table at boot. Saved sessions from a different firmware identity require the original launcher. Use a fresh session name for this build.

## Context contract

The model header specifies 1,048,576 causal positions. Admission counts actual history, pending framing and input. The model can predict a token from its last valid input position. Generating further positions past the declared limit is rejected. A restart resumes the same positions. It does not extend the model or rewrite history.

The guest estimates a prompt batch from available capacity and linked operand dimensions. It evaluates successive subranges in causal order and reads the output head only at the end of the prompt. No fixed prompt-length cutoff is added. This estimate does not guarantee that the system can allocate every legal request on every machine.

The admitted trunk has ten selective attention layers. Each layer uses two KV groups of width 256, storing keys and values in FP16. Its index selects up to 512 complete groups of four positions plus an incomplete tail. Groups leaving the selection are sealed once. A later selection reloads the original group and checks its digest bound to plan, role, layer and ordinal. Persisted groups keep their addresses on subsequent eviction. The decoded state follows the same attention order as the existing model.

After a selection the live KV payload across those layers is at most 42,004,480 bytes, including three pending positions per layer. This figure excludes allocation slack, transient work, the extent directory, index tiles, state, history and weights. Retaining every KV row at the declared maximum would take 20 GiB. The index still has to score historical groups. It streams older tiles from disk. No million-position end-to-end run was attempted.

## Verification

The guest wrote the model's real prefix to disk and a second boot restored it. An independent reader reconstructed the original 67,153,183 bytes from the checkpoint. The corruption test changed a KV byte and verified rejection before Ready. The storage test used synthetic rows at the model's true dimensions for 2,565 positions. It tested repeated eviction, reloading and index traversal. This was a component test, separate from the firmware inference test.

Results for this firmware are in [checks/shared/results.json](checks/shared/results.json). The VM check uses two raw input positions and one prediction. A second boot runs that same independent request twice to test worker restart, resident reuse and score stability. It compares the complete score digest to a pre-change host run. The separate x86-64 test runs two chat turns and compares the full score vectors by digest to a serial control. The one-position and split tests in checks/verification.json and the older comparisons in checks/exchange.json are historical controls.

Lean and leanchecker verified the abstract ownership, ordering, residency and no-rewrite lemmas in tests/Demand.lean. The shared_preparation theorem establishes that looping over blocks first preserves the ordered fold for each consumer, even when the reduction is non-associative. The proofs assume successful verified reads. Rust, VirtIO and boot behavior have separate executable tests.

## Reproduction

See [the build guide](../README.md) for the source-only checks and full disk build. The archived traces cover the QEMU guest and independent x86-64 numerical reference. The historical comparisons preserve their original provider identities.

## Measured results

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
