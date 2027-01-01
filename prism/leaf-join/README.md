# Independent proofs with a shared publication barrier

The [preceding browser experiment](../direct/README.md) could prepare verified destinations during numerical execution. It joined all those writers before starting the remaining placements. It also had no eligible direct writes in the generation trials.

## Resolution

The [indexed contract](../../tools/leaf-join/contract.mjs) binds one descriptor per invocation. Placement, verification and the acceptance of an individual immutable leaf depend on that leaf. The publication predicate reduces over the full selection. Each numerical incidence additionally requires its own authority and the previous reader drain. The compiler checks the supports and last uses, including retention of the private view after the proof record expires.

The [compiler](../../tools/leaf-join/lower.mjs) reuses the existing owner, proof lane, allocator and exact numerical WASM. The [scheduler](../../tools/leaf-join/frontier.mjs) excludes issued reads, existing proofs and resident operands from new read grants. A current writer can borrow a mandatory reservation only while its own control fits. The owner counts as a proof lane. The residual proof count excludes delegated work.

- When simultaneous credit exists, distinct placements can finish in either order. Both kinds of writer prove their final destination. An equal copy cannot replace a grant.
- When the remaining placements would require displacing residency while receipt records are still live, the owner starts outstanding reads within existing transport credit. Placement waits for the writers to retire those records. The normal allocator then prices the remaining demand.
- All paths keep the numerical descriptor private until the entire gather succeeds. A corrupt writer fails the gather. A change in selection revokes a pending advance and waits for acknowledgement before reuse.

The [worker tests](../../test/browser-leaf-join.test.mjs) hold a writer open and vary capacity by one byte around the exact simultaneous demand. They inspect the live destination, the unpublished pointers and the final pin balance. Other tests exercise missing credit, no free peer, cancellation, corruption, duplicate read prevention and both completion orders.

## Interpreting the evidence

The [decision](selection.json) compares four independent fresh Chromium launches per image and task, covering both orders of each adjacent pair. All observations count. Each run uses the same local checkpoint shards, excluding first-time network discovery and download. Numerical checks cover usage, token IDs, recorded top scores, route counts and the WASM digest. They do not compare the entire vocabulary.

The [accounting](../../tools/leaf-join/observe.mjs) partitions wall time into time outside inference, serialized owner intervals from materialization entry through the last returned leaf, and the remaining inference time. The middle interval includes planning, reads and any proofs that complete before that point. The remainder includes late verification and numerical execution. Advance lead time, direct completion intervals, placement and hash service can overlap this partition. They are separate observations. The direct interval starts when the owner opens the group for consumption and ends at its final direct acceptance. It can include useful concurrent work.

Reader bytes measure requests to checkpoint storage. Returning a transferable buffer changes ownership without necessarily copying physical bytes. Direct writers still copy the Blob data into the executable heap. Provider and transport peaks can overlap and exclude garbage collection, the browser process and the operating system's file cache.

## Release result

The deployed browser remains selected. The candidate lost all four fresh prompt pairs. Neither the prompt means nor the generation means met the existing [admission rule](../../tools/joins/promote.mjs). Contention varied during the trials, including activity from other host workloads and development tools. The comparisons preserve the per-launch load observations. They cannot isolate the effect of any individual code change.

| Mean seconds | Deployed inference | Candidate inference | Deployed wall | Candidate wall |
|---|---:|---:|---:|---:|
| [48 input positions](prefill.json) | 25.900 | 31.337 | 35.353 | 40.843 |
| [Eight generated tokens](generation.json) | 11.889 | 12.250 | 20.083 | 20.912 |

Each fresh prompt read 4,743,311,484 checkpoint bytes and requested 47,135,588,352 routed multiply-accumulates. Each candidate run combined 8,898 advance writers with 840 current writers. Of 1,209 mixed descriptors per run, none required a receipt-capacity join. In generation, the candidate issued between 2,166 and 2,345 current writes and averaged 1,553,714,438 checkpoint bytes. The deployed worker averaged 1,543,685,382 bytes. More delegated work did not improve these requests.

| Mean fresh inference seconds | Deployed | Candidate | Difference |
|---|---:|---:|---:|
| Materialization entry through last payload | 4.756 | 4.946 | +0.189 |
| Remaining inference | 21.144 | 26.391 | +5.247 |

Differences use unrounded observations. The advance issue-to-match interval also increased from 10.462 to 14.127 seconds. This nested clock includes ongoing numerical work and receipt handling. It cannot be added to the intervals above.

## Independent diagnostic

[Separate clock images](phases.json) use the same WASM, reference inputs and generated scheduling passes. The [probe](../../tools/leaf-join/phase.mjs) records disjoint owner intervals for each expert descriptor. Setup begins after the previous pin drain. Arrival ends when the last missing payload is available to the owner. Settlement includes the remaining proof and validation work. Publication ends after binding and checking the descriptor. If a descriptor needs no materialization, the publication column covers that descriptor's full preparation. The grant interval measures the owner's subsequent call issuing work for the next descriptor. Other time includes numerical work, other kinds of gathers, reader drains, dispatch and scheduling. These clocks measure the owner, without claiming when every peer starts arithmetic.

The diagnostic runs each workload in control, candidate, candidate, control order. They never vote on admission. Their measured times cannot be subtracted from the release trials.

| Mean diagnostic seconds | Setup | Arrival | Settlement | Publication | Next grant | Other | Inference |
|---|---:|---:|---:|---:|---:|---:|---:|
| Prompt, control | 0.719 | 4.253 | 1.015 | 0.139 | 1.784 | 15.014 | 22.924 |
| Prompt, candidate | 0.498 | 2.870 | 0.532 | 0.211 | 2.322 | 14.781 | 21.215 |
| Generation, control | 0.345 | 2.974 | 0.649 | 0.296 | 0.264 | 7.931 | 12.459 |
| Generation, candidate | 0.257 | 2.451 | 0.183 | 0.263 | 0.250 | 7.037 | 10.441 |

The candidate spent 2.014 fewer seconds through prompt publication and 0.538 more seconds issuing grants. The pool retired 3,356,000,256 bytes per candidate prompt and 3,344,613,376 per control. Diagnostic inference favored the candidate in both workloads. The opposite result in the release runs prevents attributing a reliable speedup to earlier preparation. Neither set of experiments isolates the effects of contention and instrumentation.

All four prompt diagnostics recorded zero signed-rank offers, publications and hits. The generation control averaged 3,070 hits and 361.56 MB displaced by rank purchases. The candidate averaged 2,872 hits and 426.38 MB displaced. This establishes the importance of checking which numerical representation actually runs before specializing one. The next prompt comparison should isolate coefficient preparation on the encoded path and account for simultaneous reader work. For generation, compare the full cost of replacing a resident source with the subsequent cost of restoring its displaced neighbors.

## Continuation and delivery

The [lifecycle](lifecycle.json) retained exact replay and prefix extension. The [withdrawal](withdraw.json) cancelled the queued request and preserved the next result. The uncached [stream](stream.json) delivered first content after 32.49 seconds and completed after 48.47 seconds. The function triples its input, but the Markdown fences violate the request for a bare expression.

## Reproduce

Use the prepared Wllama checkout and local checkpoint prerequisites in the [browser release](../joins/README.md).

```sh
node --test test/browser-leaf-join*.test.mjs
node tools/leaf-join/verify.mjs prism/leaf-join
work=$(mktemp -d)
bash tools/leaf-join/qualify.sh "$WLLAMA_ROOT" "$work"
```

The [qualification script](../../tools/leaf-join/qualify.sh) retains observations in the scratch directory and stops before packaging if any release clock regresses. The [Console receipt](equivalence.json) binds the source, measurements and selected assets. Browser runs supply the timing and numerical evidence.
