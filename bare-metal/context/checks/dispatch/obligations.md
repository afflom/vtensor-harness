# Whole-runtime verification

**Open** for scope `blake3:598a609dda78f7999dd0e90b437ba74d1ce11e84c79c807d88776a45aa1bd35a`.

The compiler inspected 8 admissions, 6,090 distinct facet terms and 167,415 A64 words across 7 linked images. Counts overlap. A controller transition, a physical effect and an ownership proof answer different questions.

| Obligation | Required | Established | Open |
|---|---:|---:|---:|
| absolute contribution bound | 3 | 0 | 3 |
| access demand | 991 | 288 | 703 |
| call continuation | 686 | 686 | 0 |
| callee frame | 417 | 0 | 417 |
| compiler origin | 221 | 221 | 0 |
| control and exception sites | 991 | 288 | 703 |
| entry and exception authority | 7 | 0 | 7 |
| exception or system effect | 3,121 | 2,978 | 143 |
| external frame effect | 91 | 22 | 69 |
| facet realization | 96 | 0 | 96 |
| finite image | 7 | 7 | 0 |
| indirect targets | 417 | 0 | 417 |
| instruction refinement | 991 | 0 | 991 |
| launcher effects | 64 | 0 | 64 |
| lifecycle | 440 | 440 | 0 |
| literal exclusion | 7 | 0 | 7 |
| live write exclusion | 347 | 0 | 347 |
| mapped realization | 28 | 28 | 0 |
| memory authority | 914 | 0 | 914 |
| packaged operand | 15 | 15 | 0 |
| physical ownership | 991 | 991 | 0 |
| physical transition | 440 | 0 | 440 |
| relative return | 849 | 138 | 711 |
| resource and settlement | 991 | 0 | 991 |
| return target | 849 | 0 | 849 |
| semantic refinement | 89 | 0 | 89 |
| signed prefix safety | 3 | 0 | 3 |
| source derivation | 261 | 0 | 261 |
| stack separation | 454 | 0 | 454 |
| transition application | 7 | 0 | 7 |

## Linked representations

The launcher resolves 15 physical operands under `blake3:d3d8423d1f725bba57afa95ceed116acf389faab3fea4020273394526a8c4924`. The importer, dependencies, byte extents and pinned contents are checked separately from Python effects.

The 1,076-byte read-only directory projects 51 sealed extents. The linked text contains 14 direct references. The rank proof covers each possible byte address. It does not by itself authorize a dynamic DMA transfer.

## Applied rules

| Judgment | Distinct inputs | Uses | Discharged |
|---|---:|---:|---:|
| access demand | 1 | 991 | 288 |
| call continuation | 1 | 686 | 686 |
| callee frame | 1 | 417 | 0 |
| control and exception sites | 7 | 991 | 288 |
| exception or system effect | 21 | 3,121 | 2,978 |
| external frame effect | 19 | 91 | 22 |
| finite image | 1 | 7 | 7 |
| lifecycle | 1 | 440 | 440 |
| mapped realization | 1 | 28 | 28 |
| packaged operand | 1 | 15 | 15 |
| physical ownership | 1 | 991 | 991 |
| physical transition | 1 | 440 | 0 |
| relative return | 1 | 849 | 138 |
| return target | 1 | 849 | 0 |
| signed prefix safety | 2 | 3 | 0 |
| stack separation | 1 | 454 | 0 |

## Finite transformations

The same transition relation was evaluated on each linked image using the pinned SLEIGH lift and scalar calling convention. For each valid state and event the verifier requires exactly one read from the corresponding immutable coordinate. Every out-of-domain input must refuse without a read. These are properties of the loaded function. The application claims retain call-site coverage, mutation on success, preservation on refusal and execution authority as separate requirements.

| Workload | Entry | Code bytes | Table bytes |
|---|---:|---:|---:|
| Full provider | 0x400f7b1c | 48 | 55 |
| history / output (bcaf2138c926) | 0x40083da0 | 48 | 55 |
| history / output (ce08cff37923) | 0x40080f00 | 48 | 55 |
| matrix / output (4d930ef0fd45) | 0x400828b4 | 48 | 55 |
| moments / energy (71779b108495) | 0x40080f00 | 48 | 55 |
| moments / sum (71779b108495) | 0x40083018 | 48 | 55 |
| moments / variation (71779b108495) | 0x40080f00 | 48 | 55 |

Control and exception sites, exception or system effect, external frame effect and relative return are implications under the owning program’s entry and exception authority. A proof of an implication gives no execution grant. An application outside that context also requires the original authority. The corresponding roots remain open above.

“Control and exception sites” is a static instruction-site judgment. It checks the direct-transfer span and the local register transfers and explicit exception or system encodings (A64 groups `0xd4` and `0xd5`). It excludes instruction-fetch and data faults, memory authority, exclusion of literal pools, callee behavior and transitive control flow. Those properties require separate evidence.

Access demand is conditional on instruction refinement, ordinary entry, indirect transfers, system effects and verified return targets. Entry authority requires evidence for excluded continuations and proof that every normal resumption restores the stack pointer at its call site. A finite envelope cannot discharge this condition. Opaque external effects retain memory authority obligations.

The [Sail projection](../../../DERIVATION.md#projecting-ordinary-retirement) proves local fallthrough after post-decode checks. Ordered events and monitor writes remain in settlement. The enclosing provider owes entry, exception and inter-core visibility evidence. The integer rule bounds signed sums for all admitted prefixes. It does not certify rounding or identify an executing instruction.

The memory authority families cover 49,309 load/store group sites. Each member records its word index and encoding. Effective addresses, aliasing and device authority remain open.

## Linked inventory

| Workload and observation | Functions | Words | Indirect calls and jumps | Returns |
|---|---:|---:|---:|---:|
| Full provider | 416 | 131,530 | 208 | 449 |
| history / output (bcaf2138c926) | 106 | 6,840 | 41 | 75 |
| history / output (ce08cff37923) | 91 | 5,526 | 32 | 61 |
| matrix / output (4d930ef0fd45) | 105 | 6,670 | 40 | 77 |
| moments / energy (71779b108495) | 91 | 5,492 | 32 | 61 |
| moments / sum (71779b108495) | 91 | 5,794 | 32 | 65 |
| moments / variation (71779b108495) | 91 | 5,563 | 32 | 61 |

These images contain 991 function intervals with 790 distinct byte sequences. Equal bytes can depend on different addresses and callers. A proof of their common transfer law must still bind each use to its actual environment.

### Exception and system sites

| LLVM operation | Occurrences |
|---|---:|
| `nop` | 2,791 |
| `clrex` | 78 |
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
| Full provider | 1,030 | 505,023 | 30,016 | 19,349 | 858 | 13,429 | 830 |
| history / output (bcaf2138c926) | 355 | 24,665 | 1,186 | 882 | 70 | 978 | 117 |
| history / output (ce08cff37923) | 347 | 20,446 | 954 | 706 | 52 | 713 | 97 |
| matrix / output (4d930ef0fd45) | 335 | 23,835 | 1,192 | 866 | 71 | 1,060 | 111 |
| moments / energy (71779b108495) | 342 | 20,251 | 954 | 706 | 52 | 713 | 97 |
| moments / sum (71779b108495) | 336 | 21,227 | 1,038 | 699 | 48 | 793 | 95 |
| moments / variation (71779b108495) | 351 | 20,580 | 954 | 706 | 52 | 721 | 97 |

## Normal-entry continuation evidence

| Workload and observation | Calls | No normal resumption | Returns | Link and stack identities, subject to premises |
|---|---:|---:|---:|---:|
| Full provider | 5,575 | 0 | 449 | 419 |
| history / output (bcaf2138c926) | 288 | 0 | 75 | 72 |
| history / output (ce08cff37923) | 216 | 0 | 61 | 59 |
| matrix / output (4d930ef0fd45) | 292 | 0 | 77 | 73 |
| moments / energy (71779b108495) | 216 | 0 | 61 | 59 |
| moments / sum (71779b108495) | 220 | 0 | 65 | 64 |
| moments / variation (71779b108495) | 216 | 0 | 61 | 59 |

The call rule covers 7,023 instructions in 686 regions. Of 849 returns, 138 satisfy the local rule, 667 require additional premises and 44 lack at least one required identity. A local identity applies only to normal paths from the region entry. Admissible entrants, exception behavior, memory authority and arithmetic are separate judgments.

## Physical effect coordinates

Each explicit memory access belongs to one instruction and one ordered transfer. The address projection forgets memory-derived addresses. Relative offsets apply to ordinary entry with preserved stack at nested resumptions. Neither a relative address nor a mapping grants permission to read or write.

| Workload | Relative reads | Other reads | Relative writes | Other writes | Live slots at calls |
|---|---:|---:|---:|---:|---:|
| Full provider | 8,738 | 21,278 | 9,746 | 9,603 | 3,204 |
| history / output (bcaf2138c926) | 337 | 849 | 442 | 440 | 81 |
| history / output (ce08cff37923) | 261 | 693 | 373 | 333 | 60 |
| matrix / output (4d930ef0fd45) | 333 | 859 | 431 | 435 | 85 |
| moments / energy (71779b108495) | 261 | 693 | 373 | 333 | 60 |
| moments / sum (71779b108495) | 264 | 774 | 320 | 379 | 58 |
| moments / variation (71779b108495) | 261 | 693 | 373 | 333 | 60 |

## Affine access and placement

The table counts explicit load and store micro-operations. Each interval is relative to one incoming register and one access mode. The compiler keeps the original order, widths and dynamic operands. Intervals measure support, independently of traffic.

| Workload | Stack | Other incoming registers | Unresolved operands | Coalesced spans | Complete local coordinates |
|---|---:|---:|---:|---:|---:|
| Full provider | 18,484 | 1,579 | 29,302 | 2,147 | 60 |
| history / output (bcaf2138c926) | 779 | 330 | 959 | 225 | 33 |
| history / output (ce08cff37923) | 634 | 290 | 736 | 172 | 29 |
| matrix / output (4d930ef0fd45) | 764 | 267 | 1,027 | 220 | 32 |
| moments / energy (71779b108495) | 634 | 290 | 736 | 172 | 29 |
| moments / sum (71779b108495) | 584 | 246 | 907 | 169 | 31 |
| moments / variation (71779b108495) | 634 | 290 | 736 | 172 | 29 |

The graph retains 7,798 outgoing edges and 4,422 unresolved direct destination or operand bindings. 953 regions reach a missing binding, unresolved control or external effect, dynamic operand or unresolved cycle. Over the disclosed affine edges, 214 stack envelopes expand beyond local demand. 520 have finite endpoints and 471 reach nonzero displacement cycles. Of the finite envelopes, 520 admit at least one geometric origin in their image’s primary reserve. This is an isolated containment test. It grants no permission, proves no particular invocation fits and excludes dynamic demand, alignment, aliasing and interference. The complete per-owner memory and settlement obligations remain necessary.

| Effect on the demanded caller span | Occurrences |
|---|---:|
| disjoint writes | 49 |
| no writes | 182 |
| requires exclusion | 667 |
| unresolved placement | 25 |
| unresolved target or effects | 2,685 |

These are static comparisons of explicit stores. Disjoint writes and empty write sets still require the corresponding return and authority premises. Live write exclusion covers the exact unknown store or nested call while the protected bytes remain live. A recursive, indirect or otherwise unresolved effect cannot discharge a preservation claim.

## Inspect the difference

From `bare-metal/context` use `python3 -B tests/completion.py --missing /tmp/open.json --agenda /tmp/agenda.json`. Image coordinates in that output use the program key and virtual address in [completion.json](completion.json). The [strict gate](../../../DERIVATION.md#whole-runtime-completion) requires fresh linked evidence and no open claims.

The [timing comparison](admission.md) is independent of coverage.
