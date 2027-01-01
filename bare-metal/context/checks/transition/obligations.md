# Whole-runtime verification

**Open** for scope `blake3:c25093054f63902ffa6b829e47d01f13f06cea11663da68f7d748175381b3aaf`.

The compiler inspected 8 admissions, 6,062 distinct facet terms and 165,958 A64 words across 7 linked images. Counts overlap. A controller transition, a physical effect and an ownership proof answer different questions.

| Obligation | Required | Established | Open |
|---|---:|---:|---:|
| absolute contribution bound | 3 | 0 | 3 |
| access demand | 992 | 285 | 707 |
| call continuation | 691 | 691 | 0 |
| callee frame | 431 | 0 | 431 |
| compiler origin | 221 | 221 | 0 |
| control and exception sites | 992 | 285 | 707 |
| entry and exception authority | 7 | 0 | 7 |
| exception or system effect | 3,071 | 2,928 | 143 |
| external frame effect | 91 | 22 | 69 |
| facet realization | 96 | 0 | 96 |
| finite image | 7 | 7 | 0 |
| indirect targets | 416 | 0 | 416 |
| instruction refinement | 992 | 0 | 992 |
| launcher effects | 64 | 0 | 64 |
| lifecycle | 440 | 440 | 0 |
| literal exclusion | 7 | 0 | 7 |
| live write exclusion | 355 | 0 | 355 |
| mapped realization | 28 | 28 | 0 |
| memory authority | 917 | 0 | 917 |
| packaged operand | 15 | 15 | 0 |
| physical ownership | 992 | 992 | 0 |
| physical transition | 440 | 0 | 440 |
| relative return | 861 | 136 | 725 |
| resource and settlement | 992 | 0 | 992 |
| return target | 861 | 0 | 861 |
| semantic refinement | 88 | 0 | 88 |
| signed prefix safety | 3 | 0 | 3 |
| source derivation | 260 | 0 | 260 |
| stack separation | 471 | 0 | 471 |
| transition application | 7 | 0 | 7 |

## Linked representations

The launcher resolves 15 physical operands under `blake3:23c5acfdfc4a74658ee2b11753019c762e2a080d6fb54627ec4460fb4b49e1df`. The importer, dependencies, byte extents and pinned contents are checked separately from Python effects.

The 1,076-byte read-only directory projects 51 sealed extents. The linked text contains 14 direct references. The rank proof covers each possible byte address. It does not by itself authorize a dynamic DMA transfer.

## Applied rules

| Judgment | Distinct inputs | Uses | Discharged |
|---|---:|---:|---:|
| access demand | 1 | 992 | 285 |
| call continuation | 1 | 691 | 691 |
| callee frame | 1 | 431 | 0 |
| control and exception sites | 7 | 992 | 285 |
| exception or system effect | 21 | 3,071 | 2,928 |
| external frame effect | 19 | 91 | 22 |
| finite image | 1 | 7 | 7 |
| lifecycle | 1 | 440 | 440 |
| mapped realization | 1 | 28 | 28 |
| packaged operand | 1 | 15 | 15 |
| physical ownership | 1 | 992 | 992 |
| physical transition | 1 | 440 | 0 |
| relative return | 1 | 861 | 136 |
| return target | 1 | 861 | 0 |
| signed prefix safety | 2 | 3 | 0 |
| stack separation | 1 | 471 | 0 |

## Finite transformations

The same transition relation was evaluated on each linked image using the pinned SLEIGH lift and scalar calling convention. For each valid state and event the verifier requires exactly one read from the corresponding immutable coordinate. Every out-of-domain input must refuse without a read. These are properties of the loaded function. The application claims retain call-site coverage, mutation on success, preservation on refusal and execution authority as separate requirements.

| Workload | Entry | Code bytes | Table bytes |
|---|---:|---:|---:|
| Full provider | 0x400f6b38 | 48 | 55 |
| history / output (bcaf2138c926) | 0x40083dbc | 48 | 55 |
| history / output (ce08cff37923) | 0x40080f00 | 48 | 55 |
| matrix / output (4d930ef0fd45) | 0x40082974 | 48 | 55 |
| moments / energy (71779b108495) | 0x40080f00 | 48 | 55 |
| moments / sum (71779b108495) | 0x40080f00 | 48 | 55 |
| moments / variation (71779b108495) | 0x40080f00 | 48 | 55 |

Control and exception sites, exception or system effect, external frame effect and relative return are implications under the owning program’s entry and exception authority. A proof of an implication gives no execution grant. An application outside that context also requires the original authority. The corresponding roots remain open above.

“Control and exception sites” is a static instruction-site judgment. It checks the direct-transfer span and the local register transfers and explicit exception or system encodings (A64 groups `0xd4` and `0xd5`). It excludes instruction-fetch and data faults, memory authority, exclusion of literal pools, callee behavior and transitive control flow. Those properties require separate evidence.

Access demand is conditional on instruction refinement, ordinary entry, indirect transfers, system effects and verified return targets. Entry authority requires evidence for excluded continuations and proof that every normal resumption restores the stack pointer at its call site. A finite envelope cannot discharge this condition. Opaque external effects retain memory authority obligations.

The [Sail projection](../../../DERIVATION.md#projecting-ordinary-retirement) proves local fallthrough after post-decode checks. Ordered events and monitor writes remain in settlement. The enclosing provider owes entry, exception and inter-core visibility evidence. The integer rule bounds signed sums for all admitted prefixes. It does not certify rounding or identify an executing instruction.

The memory authority families cover 48,937 load/store group sites. Each member records its word index and encoding. Effective addresses, aliasing and device authority remain open.

## Linked inventory

| Workload and observation | Functions | Words | Indirect calls and jumps | Returns |
|---|---:|---:|---:|---:|
| Full provider | 416 | 130,516 | 208 | 458 |
| history / output (bcaf2138c926) | 108 | 6,849 | 40 | 82 |
| history / output (ce08cff37923) | 91 | 5,532 | 32 | 61 |
| matrix / output (4d930ef0fd45) | 104 | 6,497 | 40 | 77 |
| moments / energy (71779b108495) | 91 | 5,498 | 32 | 61 |
| moments / sum (71779b108495) | 91 | 5,497 | 32 | 61 |
| moments / variation (71779b108495) | 91 | 5,569 | 32 | 61 |

These images contain 992 function intervals with 763 distinct byte sequences. Equal bytes can depend on different addresses and callers. A proof of their common transfer law must still bind each use to its actual environment.

### Exception and system sites

| LLVM operation | Occurrences |
|---|---:|
| `nop` | 2,757 |
| `clrex` | 62 |
| `isb` | 60 |
| `msr` | 56 |
| `mrs` | 42 |
| `dsb` | 42 |
| `hvc` | 21 |
| `wfi` | 14 |
| `brk` | 10 |
| `dmb` | 7 |

## Physical execution

The linked region binds the initialized extent, contributing object section, relocations, ordered operations and operand substitutions. Counts are static. A pair transfer can generate multiple accesses. An external operation can require authority beyond the explicit reads and writes shown here.

| Workload and observation | Shapes | Micro-ops | Loads | Stores | External ops | Code relocations | Data relocations |
|---|---:|---:|---:|---:|---:|---:|---:|
| Full provider | 1,031 | 501,134 | 29,751 | 19,195 | 698 | 13,252 | 829 |
| history / output (bcaf2138c926) | 356 | 24,831 | 1,223 | 882 | 60 | 1,029 | 117 |
| history / output (ce08cff37923) | 345 | 20,448 | 957 | 706 | 52 | 713 | 97 |
| matrix / output (4d930ef0fd45) | 335 | 23,310 | 1,140 | 819 | 60 | 950 | 108 |
| moments / energy (71779b108495) | 340 | 20,253 | 957 | 706 | 52 | 713 | 97 |
| moments / sum (71779b108495) | 338 | 20,247 | 957 | 706 | 52 | 713 | 97 |
| moments / variation (71779b108495) | 350 | 20,582 | 957 | 706 | 52 | 721 | 97 |

## Normal-entry continuation evidence

| Workload and observation | Calls | No normal resumption | Returns | Link and stack identities, subject to premises |
|---|---:|---:|---:|---:|
| Full provider | 5,535 | 0 | 458 | 440 |
| history / output (bcaf2138c926) | 293 | 0 | 82 | 79 |
| history / output (ce08cff37923) | 216 | 0 | 61 | 59 |
| matrix / output (4d930ef0fd45) | 295 | 0 | 77 | 74 |
| moments / energy (71779b108495) | 216 | 0 | 61 | 59 |
| moments / sum (71779b108495) | 216 | 0 | 61 | 59 |
| moments / variation (71779b108495) | 216 | 0 | 61 | 59 |

The call rule covers 6,987 instructions in 691 regions. Of 861 returns, 136 satisfy the local rule, 693 require additional premises and 32 lack at least one required identity. A local identity applies only to normal paths from the region entry. Admissible entrants, exception behavior, memory authority and arithmetic are separate judgments.

## Physical effect coordinates

Each explicit memory access belongs to one instruction and one ordered transfer. The address projection forgets memory-derived addresses. Relative offsets apply to ordinary entry with preserved stack at nested resumptions. Neither a relative address nor a mapping grants permission to read or write.

| Workload | Relative reads | Other reads | Relative writes | Other writes | Live slots at calls |
|---|---:|---:|---:|---:|---:|
| Full provider | 8,763 | 20,988 | 9,718 | 9,477 | 3,226 |
| history / output (bcaf2138c926) | 355 | 868 | 456 | 426 | 94 |
| history / output (ce08cff37923) | 261 | 696 | 376 | 330 | 60 |
| matrix / output (4d930ef0fd45) | 324 | 816 | 420 | 399 | 91 |
| moments / energy (71779b108495) | 261 | 696 | 376 | 330 | 60 |
| moments / sum (71779b108495) | 261 | 696 | 376 | 330 | 60 |
| moments / variation (71779b108495) | 261 | 696 | 376 | 330 | 60 |

## Affine access and placement

The table counts explicit load and store micro-operations. Each interval is relative to one incoming register and one access mode. The compiler keeps the original order, widths and dynamic operands. Intervals measure support, independently of traffic.

| Workload | Stack | Other incoming registers | Unresolved operands | Coalesced spans | Complete local coordinates |
|---|---:|---:|---:|---:|---:|
| Full provider | 18,481 | 1,537 | 28,928 | 2,126 | 60 |
| history / output (bcaf2138c926) | 811 | 290 | 1,004 | 231 | 33 |
| history / output (ce08cff37923) | 637 | 290 | 736 | 173 | 29 |
| matrix / output (4d930ef0fd45) | 744 | 281 | 934 | 224 | 32 |
| moments / energy (71779b108495) | 637 | 290 | 736 | 173 | 29 |
| moments / sum (71779b108495) | 637 | 290 | 736 | 173 | 29 |
| moments / variation (71779b108495) | 637 | 290 | 736 | 173 | 29 |

The graph retains 7,766 outgoing edges and 4,245 unresolved direct destination or operand bindings. 954 regions reach a missing binding, unresolved control or external effect, dynamic operand or unresolved cycle. Over the disclosed affine edges, 189 stack envelopes expand beyond local demand. 483 have finite endpoints and 509 reach nonzero displacement cycles. Of the finite envelopes, 483 admit at least one geometric origin in their image’s primary reserve. This is an isolated containment test. It grants no permission, proves no particular invocation fits and excludes dynamic demand, alignment, aliasing and interference. The complete per-owner memory and settlement obligations remain necessary.

| Effect on the demanded caller span | Occurrences |
|---|---:|
| disjoint writes | 49 |
| no writes | 194 |
| requires exclusion | 675 |
| unresolved placement | 25 |
| unresolved target or effects | 2,708 |

These are static comparisons of explicit stores. Disjoint writes and empty write sets still require the corresponding return and authority premises. Live write exclusion covers the exact unknown store or nested call while the protected bytes remain live. A recursive, indirect or otherwise unresolved effect cannot discharge a preservation claim.

## Inspect the difference

From `bare-metal/context` use `python3 -B tests/completion.py --missing /tmp/open.json --agenda /tmp/agenda.json`. Image coordinates in that output use the program key and virtual address in [completion.json](completion.json). The [strict gate](../../../DERIVATION.md#whole-runtime-completion) requires fresh linked evidence and no open claims.

The [timing comparison](admission.md) is independent of coverage.
