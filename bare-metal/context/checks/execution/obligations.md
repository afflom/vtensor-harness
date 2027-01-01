# Whole-runtime verification

**Open** for scope `blake3:6ffb525ab802d5f8c54ad95c53f7eb942b6381e627d853692db1dd02aa91da0c`.

The compiler inspected 8 admissions, 5,773 distinct facet terms and 163,614 A64 words across 7 linked images. Counts overlap. A controller transition, a physical effect and an ownership proof answer different questions.

| Obligation | Required | Established | Open |
|---|---:|---:|---:|
| absolute contribution bound | 3 | 0 | 3 |
| access demand | 980 | 287 | 693 |
| call continuation | 685 | 685 | 0 |
| callee frame | 417 | 0 | 417 |
| compiler origin | 213 | 213 | 0 |
| control and exception sites | 980 | 287 | 693 |
| entry and exception authority | 7 | 0 | 7 |
| exception or system effect | 2,962 | 2,820 | 142 |
| external frame effect | 91 | 22 | 69 |
| facet realization | 96 | 0 | 96 |
| indirect targets | 416 | 0 | 416 |
| instruction refinement | 980 | 0 | 980 |
| launcher effects | 64 | 0 | 64 |
| lifecycle | 440 | 440 | 0 |
| literal exclusion | 7 | 0 | 7 |
| live write exclusion | 338 | 0 | 338 |
| mapped realization | 28 | 28 | 0 |
| memory authority | 903 | 0 | 903 |
| packaged operand | 15 | 15 | 0 |
| physical ownership | 980 | 980 | 0 |
| physical transition | 440 | 0 | 440 |
| relative return | 835 | 128 | 707 |
| resource and settlement | 980 | 0 | 980 |
| return target | 835 | 0 | 835 |
| semantic refinement | 88 | 0 | 88 |
| signed prefix safety | 3 | 0 | 3 |
| source derivation | 250 | 0 | 250 |
| stack separation | 457 | 0 | 457 |

## Linked representations

The launcher resolves 15 physical operands under `blake3:76f604cbf70a5eb89d2cdca559c8124c45e8227d65a7b0cba2badfc08cd495e1`. The importer, dependencies, byte extents and pinned contents are checked separately from Python effects.

The 1,076-byte read-only directory projects 51 sealed extents. The linked text contains 14 direct references. The rank proof covers each possible byte address. It does not by itself authorize a dynamic DMA transfer.

## Applied rules

| Judgment | Distinct inputs | Uses | Discharged |
|---|---:|---:|---:|
| access demand | 1 | 980 | 287 |
| call continuation | 1 | 685 | 685 |
| callee frame | 1 | 417 | 0 |
| control and exception sites | 7 | 980 | 287 |
| exception or system effect | 21 | 2,962 | 2,820 |
| external frame effect | 19 | 91 | 22 |
| lifecycle | 1 | 440 | 440 |
| mapped realization | 1 | 28 | 28 |
| packaged operand | 1 | 15 | 15 |
| physical ownership | 1 | 980 | 980 |
| relative return | 1 | 835 | 128 |
| return target | 1 | 835 | 0 |
| signed prefix safety | 2 | 3 | 0 |
| stack separation | 1 | 457 | 0 |

Control and exception sites, exception or system effect, external frame effect and relative return are implications under the owning program’s entry and exception authority. A proof of an implication gives no execution grant. An application outside that context also requires the original authority. The corresponding roots remain open above.

“Control and exception sites” is a static instruction-site judgment. It checks the direct-transfer span and the local register transfers and explicit exception or system encodings (A64 groups `0xd4` and `0xd5`). It excludes instruction-fetch and data faults, memory authority, exclusion of literal pools, callee behavior and transitive control flow. Those properties require separate evidence.

Access demand is conditional on instruction refinement, ordinary entry, indirect transfers, system effects and verified return targets. Entry authority requires evidence for excluded continuations and proof that every normal resumption restores the stack pointer at its call site. A finite envelope cannot discharge this condition. Opaque external effects retain memory authority obligations.

The [Sail projection](../../../DERIVATION.md#projecting-ordinary-retirement) proves local fallthrough after post-decode checks. Ordered events and monitor writes remain in settlement. The enclosing provider owes entry, exception and inter-core visibility evidence. The integer rule bounds signed sums for all admitted prefixes. It does not certify rounding or identify an executing instruction.

The memory authority families cover 48,300 load/store group sites. Each member records its word index and encoding. Effective addresses, aliasing and device authority remain open.

## Linked inventory

| Workload and observation | Functions | Words | Indirect calls and jumps | Returns |
|---|---:|---:|---:|---:|
| Full provider | 413 | 128,749 | 208 | 449 |
| history / output (bcaf2138c926) | 107 | 6,732 | 40 | 76 |
| history / output (ce08cff37923) | 89 | 5,428 | 32 | 59 |
| matrix / output (4d930ef0fd45) | 104 | 6,462 | 40 | 74 |
| moments / energy (71779b108495) | 89 | 5,394 | 32 | 59 |
| moments / sum (71779b108495) | 89 | 5,393 | 32 | 59 |
| moments / variation (71779b108495) | 89 | 5,456 | 32 | 59 |

These images contain 980 function intervals with 750 distinct byte sequences. Equal bytes can depend on different addresses and callers. A proof of their common transfer law must still bind each use to its actual environment.

### Exception and system sites

| LLVM operation | Occurrences |
|---|---:|
| `nop` | 2,649 |
| `clrex` | 62 |
| `isb` | 60 |
| `msr` | 56 |
| `mrs` | 42 |
| `dsb` | 42 |
| `hvc` | 21 |
| `wfi` | 14 |
| `brk` | 9 |
| `dmb` | 7 |

## Physical execution

The linked region binds the initialized extent, contributing object section, relocations, ordered operations and operand substitutions. Counts are static. A pair transfer can generate multiple accesses. An external operation can require authority beyond the explicit reads and writes shown here.

| Workload and observation | Shapes | Micro-ops | Loads | Stores | External ops | Code relocations | Data relocations |
|---|---:|---:|---:|---:|---:|---:|---:|
| Full provider | 1,026 | 494,691 | 29,392 | 18,938 | 683 | 13,043 | 813 |
| history / output (bcaf2138c926) | 358 | 24,347 | 1,161 | 862 | 64 | 912 | 109 |
| history / output (ce08cff37923) | 346 | 20,163 | 942 | 705 | 52 | 666 | 90 |
| matrix / output (4d930ef0fd45) | 337 | 23,166 | 1,127 | 830 | 64 | 908 | 103 |
| moments / energy (71779b108495) | 341 | 19,972 | 943 | 706 | 52 | 664 | 90 |
| moments / sum (71779b108495) | 339 | 19,966 | 943 | 706 | 52 | 664 | 90 |
| moments / variation (71779b108495) | 350 | 20,286 | 942 | 703 | 52 | 666 | 90 |

## Normal-entry continuation evidence

| Workload and observation | Calls | No normal resumption | Returns | Link and stack identities, subject to premises |
|---|---:|---:|---:|---:|
| Full provider | 5,480 | 0 | 449 | 430 |
| history / output (bcaf2138c926) | 277 | 0 | 76 | 73 |
| history / output (ce08cff37923) | 197 | 0 | 59 | 57 |
| matrix / output (4d930ef0fd45) | 276 | 0 | 74 | 71 |
| moments / energy (71779b108495) | 197 | 0 | 59 | 57 |
| moments / sum (71779b108495) | 197 | 0 | 59 | 57 |
| moments / variation (71779b108495) | 197 | 0 | 59 | 57 |

The call rule covers 6,821 instructions in 685 regions. Of 835 returns, 128 satisfy the local rule, 674 require additional premises and 33 lack at least one required identity. A local identity applies only to normal paths from the region entry. Admissible entrants, exception behavior, memory authority and arithmetic are separate judgments.

## Physical effect coordinates

Each explicit memory access belongs to one instruction and one ordered transfer. The address projection forgets memory-derived addresses. Relative offsets apply to ordinary entry with preserved stack at nested resumptions. Neither a relative address nor a mapping grants permission to read or write.

| Workload | Relative reads | Other reads | Relative writes | Other writes | Live slots at calls |
|---|---:|---:|---:|---:|---:|
| Full provider | 8,620 | 20,772 | 9,639 | 9,299 | 3,213 |
| history / output (bcaf2138c926) | 330 | 831 | 435 | 427 | 87 |
| history / output (ce08cff37923) | 258 | 684 | 374 | 331 | 58 |
| matrix / output (4d930ef0fd45) | 315 | 812 | 418 | 412 | 85 |
| moments / energy (71779b108495) | 258 | 685 | 374 | 332 | 58 |
| moments / sum (71779b108495) | 258 | 685 | 374 | 332 | 58 |
| moments / variation (71779b108495) | 258 | 684 | 374 | 329 | 58 |

## Affine access and placement

The table counts explicit load and store micro-operations. Each interval is relative to one incoming register and one access mode. The compiler keeps the original order, widths and dynamic operands. Intervals measure support, independently of traffic.

| Workload | Stack | Other incoming registers | Unresolved operands | Coalesced spans | Complete local coordinates |
|---|---:|---:|---:|---:|---:|
| Full provider | 18,259 | 1,474 | 28,597 | 2,098 | 60 |
| history / output (bcaf2138c926) | 765 | 326 | 932 | 232 | 35 |
| history / output (ce08cff37923) | 632 | 290 | 725 | 171 | 30 |
| matrix / output (4d930ef0fd45) | 733 | 289 | 935 | 223 | 34 |
| moments / energy (71779b108495) | 632 | 290 | 727 | 171 | 30 |
| moments / sum (71779b108495) | 632 | 290 | 727 | 171 | 30 |
| moments / variation (71779b108495) | 632 | 290 | 723 | 171 | 30 |

The graph retains 7,595 outgoing edges and 4,156 unresolved direct destination or operand bindings. 944 regions reach a missing binding, unresolved control or external effect, dynamic operand or unresolved cycle. Over the disclosed affine edges, 192 stack envelopes expand beyond local demand. 477 have finite endpoints and 503 reach nonzero displacement cycles. Of the finite envelopes, 477 admit at least one geometric origin in their image’s primary reserve. This is an isolated containment test. It grants no permission, proves no particular invocation fits and excludes dynamic demand, alignment, aliasing and interference. The complete per-owner memory and settlement obligations remain necessary.

| Effect on the demanded caller span | Occurrences |
|---|---:|
| disjoint writes | 49 |
| no writes | 158 |
| requires exclusion | 660 |
| unresolved placement | 24 |
| unresolved target or effects | 2,726 |

These are static comparisons of explicit stores. Disjoint writes and empty write sets still require the corresponding return and authority premises. Live write exclusion covers the exact unknown store or nested call while the protected bytes remain live. A recursive, indirect or otherwise unresolved effect cannot discharge a preservation claim.

## Inspect the difference

From `bare-metal/context` use `python3 -B tests/completion.py --missing /tmp/open.json --agenda /tmp/agenda.json`. Image coordinates in that output use the program key and virtual address in [completion.json](completion.json). The [strict gate](../../../DERIVATION.md#whole-runtime-completion) requires fresh linked evidence and no open claims.

The [timing comparison](admission.md) is independent of coverage.
