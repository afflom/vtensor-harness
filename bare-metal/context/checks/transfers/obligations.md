# Whole-runtime verification

**Open** for scope `blake3:319aed0ed88e869ae0c05ec691561024f2c84106a4cf224f24f25bc41fbaa735`.

The compiler inspected 8 admissions, 6,090 distinct facet terms and 167,820 A64 words across 7 linked images. Counts overlap. A controller transition, a physical effect and an ownership proof answer different questions.

| Obligation | Required | Established | Open |
|---|---:|---:|---:|
| absolute contribution bound | 3 | 0 | 3 |
| access demand | 995 | 287 | 708 |
| call continuation | 692 | 692 | 0 |
| callee frame | 420 | 0 | 420 |
| compiler origin | 221 | 221 | 0 |
| control and exception sites | 995 | 287 | 708 |
| entry and exception authority | 7 | 0 | 7 |
| exception or system effect | 3,128 | 2,985 | 143 |
| external frame effect | 91 | 22 | 69 |
| facet realization | 96 | 0 | 96 |
| finite image | 7 | 7 | 0 |
| indirect targets | 417 | 0 | 417 |
| instruction refinement | 995 | 33 | 962 |
| launcher effects | 64 | 0 | 64 |
| lifecycle | 440 | 440 | 0 |
| literal exclusion | 7 | 0 | 7 |
| live write exclusion | 351 | 0 | 351 |
| mapped realization | 28 | 28 | 0 |
| memory authority | 918 | 0 | 918 |
| packaged operand | 15 | 15 | 0 |
| physical ownership | 995 | 995 | 0 |
| physical transition | 440 | 0 | 440 |
| relative return | 858 | 143 | 715 |
| resource and settlement | 995 | 0 | 995 |
| return target | 858 | 0 | 858 |
| semantic refinement | 89 | 0 | 89 |
| signed prefix safety | 3 | 0 | 3 |
| source derivation | 316 | 0 | 316 |
| stack separation | 458 | 0 | 458 |
| transition application | 7 | 0 | 7 |

## Change against the paired control

Control firmware `be2dbf546f8d1b28681ebd87b387eab09a961ab41a98be001b1807b6d1abfc41` has scope `blake3:d1cd30caf86687703583746dd1793138b3e421f70da6e3e1450fbaa59a18e467`. The table shows net changes in family counts. A zero change does not establish identity or authorize reuse across scopes.

| Family | Required change | Established change | Open change |
|---|---:|---:|---:|
| instruction refinement | +0 | +26 | -26 |
| source derivation | +3 | +0 | +3 |

Residual identity changed from `9e1f04e7ff8180be2caa6f4c1a0fe1ec0d461358f16c337e567eff80a44868d4` to `776e5ef888d4883332bc39e5f280aa48668eddabcda310664d30cad0f4c69967`.

## Linked representations

The launcher resolves 15 physical operands under `blake3:8714948d896638ff09c8954156142a1becce8910ce20f2789c00a4ae4dbaa03f`. The importer, dependencies, byte extents and pinned contents are checked separately from Python effects.

The 1,076-byte read-only directory projects 51 sealed extents. The linked text contains 14 direct references. The rank proof covers each possible byte address. It does not by itself authorize a dynamic DMA transfer.

## Applied rules

| Judgment | Distinct inputs | Uses | Discharged |
|---|---:|---:|---:|
| access demand | 1 | 995 | 287 |
| call continuation | 1 | 692 | 692 |
| callee frame | 1 | 420 | 0 |
| control and exception sites | 7 | 995 | 287 |
| exception or system effect | 21 | 3,128 | 2,985 |
| external frame effect | 19 | 91 | 22 |
| finite image | 1 | 7 | 7 |
| instruction refinement | 11 | 995 | 33 |
| lifecycle | 1 | 440 | 440 |
| mapped realization | 1 | 28 | 28 |
| packaged operand | 1 | 15 | 15 |
| physical ownership | 1 | 995 | 995 |
| physical transition | 1 | 440 | 0 |
| relative return | 1 | 858 | 143 |
| return target | 1 | 858 | 0 |
| signed prefix safety | 2 | 3 | 0 |
| stack separation | 1 | 458 | 0 |

## Finite transformations

The same transition relation was evaluated on each linked image using the pinned SLEIGH lift and scalar calling convention. For each valid state and event the verifier requires exactly one read from the corresponding immutable coordinate. Every out-of-domain input must refuse without a read. These are properties of the loaded function. The instruction rule also reconciles the control, ordered arithmetic and memory effects with the entire linked frame. The application claims retain call-site coverage, mutation on success, preservation on refusal and execution authority as separate requirements.

| Workload | Entry | Code bytes | Table bytes |
|---|---:|---:|---:|
| Full provider | 0x40080208 | 48 | 55 |
| history / output (bcaf2138c926) | 0x40083574 | 48 | 55 |
| history / output (ce08cff37923) | 0x40080208 | 48 | 55 |
| matrix / output (4d930ef0fd45) | 0x40080208 | 48 | 55 |
| moments / energy (71779b108495) | 0x40080208 | 48 | 55 |
| moments / sum (71779b108495) | 0x40080208 | 48 | 55 |
| moments / variation (71779b108495) | 0x40080208 | 48 | 55 |

## Register transformations

Prism scheduled 14,909 judgments from 221 direct facts. The typed graph shares 19,860 conjunction uses across 12,923 gates. The independent replay reconstructed the ranked applications and the open difference before publishing any derived judgment.

For each admitted register interval the constructor checks the exact linked words, ordered dictionary bindings, register updates and outgoing state. Lean checks the full composition over arbitrary initial register contents. This establishes the local instruction relation. Entry, downstream behavior and resource settlement retain separate obligations.

| Workload | Register intervals | Instructions |
|---|---:|---:|
| Full provider | 5 | 16 |
| history / output (bcaf2138c926) | 5 | 18 |
| history / output (ce08cff37923) | 3 | 7 |
| matrix / output (4d930ef0fd45) | 4 | 14 |
| moments / energy (71779b108495) | 3 | 7 |
| moments / sum (71779b108495) | 3 | 7 |
| moments / variation (71779b108495) | 3 | 7 |

Control and exception sites, exception or system effect, external frame effect and relative return are implications under the owning program’s entry and exception authority. A proof of an implication gives no execution grant. An application outside that context also requires the original authority. The corresponding roots remain open above.

“Control and exception sites” is a static instruction-site judgment. It checks the direct-transfer span and the local register transfers and explicit exception or system encodings (A64 groups `0xd4` and `0xd5`). It excludes instruction-fetch and data faults, memory authority, exclusion of literal pools, callee behavior and transitive control flow. Those properties require separate evidence.

Access demand is conditional on instruction refinement, ordinary entry, indirect transfers, system effects and verified return targets. Entry authority requires evidence for excluded continuations and proof that every normal resumption restores the stack pointer at its call site. A finite envelope cannot discharge this condition. Opaque external effects retain memory authority obligations.

The [Sail projection](../../../DERIVATION.md#projecting-ordinary-retirement) proves local fallthrough after post-decode checks. Ordered events and monitor writes remain in settlement. The enclosing provider owes entry, exception and inter-core visibility evidence. The integer rule bounds signed sums for all admitted prefixes. It does not certify rounding or identify an executing instruction.

The memory authority families cover 49,461 load/store group sites. Each member records its word index and encoding. Effective addresses, aliasing and device authority remain open.

## Linked inventory

| Workload and observation | Functions | Words | Indirect calls and jumps | Returns |
|---|---:|---:|---:|---:|
| Full provider | 416 | 132,028 | 208 | 450 |
| history / output (bcaf2138c926) | 110 | 7,042 | 41 | 82 |
| history / output (ce08cff37923) | 91 | 5,526 | 32 | 62 |
| matrix / output (4d930ef0fd45) | 105 | 6,678 | 40 | 78 |
| moments / energy (71779b108495) | 91 | 5,492 | 32 | 62 |
| moments / sum (71779b108495) | 91 | 5,491 | 32 | 62 |
| moments / variation (71779b108495) | 91 | 5,563 | 32 | 62 |

These images contain 995 function intervals with 765 distinct byte sequences. Equal bytes can depend on different addresses and callers. A proof of their common transfer law must still bind each use to its actual environment.

### Exception and system sites

| LLVM operation | Occurrences |
|---|---:|
| `nop` | 2,798 |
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
| Full provider | 1,034 | 506,934 | 30,060 | 19,467 | 861 | 13,486 | 837 |
| history / output (bcaf2138c926) | 358 | 25,302 | 1,232 | 909 | 74 | 1,028 | 120 |
| history / output (ce08cff37923) | 347 | 20,454 | 954 | 706 | 52 | 713 | 97 |
| matrix / output (4d930ef0fd45) | 336 | 23,852 | 1,193 | 866 | 71 | 1,065 | 112 |
| moments / energy (71779b108495) | 342 | 20,259 | 954 | 706 | 52 | 713 | 97 |
| moments / sum (71779b108495) | 340 | 20,253 | 954 | 706 | 52 | 713 | 97 |
| moments / variation (71779b108495) | 351 | 20,588 | 954 | 706 | 52 | 721 | 97 |

## Normal-entry continuation evidence

| Workload and observation | Calls | No normal resumption | Returns | Link and stack identities, subject to premises |
|---|---:|---:|---:|---:|
| Full provider | 5,595 | 0 | 450 | 420 |
| history / output (bcaf2138c926) | 308 | 0 | 82 | 78 |
| history / output (ce08cff37923) | 216 | 0 | 62 | 60 |
| matrix / output (4d930ef0fd45) | 293 | 0 | 78 | 74 |
| moments / energy (71779b108495) | 216 | 0 | 62 | 60 |
| moments / sum (71779b108495) | 216 | 0 | 62 | 60 |
| moments / variation (71779b108495) | 216 | 0 | 62 | 60 |

The call rule covers 7,060 instructions in 692 regions. Of 858 returns, 143 satisfy the local rule, 669 require additional premises and 46 lack at least one required identity. A local identity applies only to normal paths from the region entry. Admissible entrants, exception behavior, memory authority and arithmetic are separate judgments.

## Physical effect coordinates

Each explicit memory access belongs to one instruction and one ordered transfer. The address projection forgets memory-derived addresses. Relative offsets apply to ordinary entry with preserved stack at nested resumptions. Neither a relative address nor a mapping grants permission to read or write.

| Workload | Relative reads | Other reads | Relative writes | Other writes | Live slots at calls |
|---|---:|---:|---:|---:|---:|
| Full provider | 8,768 | 21,292 | 9,867 | 9,600 | 3,224 |
| history / output (bcaf2138c926) | 358 | 874 | 453 | 456 | 93 |
| history / output (ce08cff37923) | 261 | 693 | 373 | 333 | 60 |
| matrix / output (4d930ef0fd45) | 333 | 860 | 431 | 435 | 85 |
| moments / energy (71779b108495) | 261 | 693 | 373 | 333 | 60 |
| moments / sum (71779b108495) | 261 | 693 | 373 | 333 | 60 |
| moments / variation (71779b108495) | 261 | 693 | 373 | 333 | 60 |

## Affine access and placement

The table counts explicit load and store micro-operations. Each interval is relative to one incoming register and one access mode. The compiler keeps the original order, widths and dynamic operands. Intervals measure support, independently of traffic.

| Workload | Stack | Other incoming registers | Unresolved operands | Coalesced spans | Complete local coordinates |
|---|---:|---:|---:|---:|---:|
| Full provider | 18,635 | 1,579 | 29,313 | 2,163 | 60 |
| history / output (bcaf2138c926) | 811 | 336 | 994 | 238 | 33 |
| history / output (ce08cff37923) | 634 | 290 | 736 | 172 | 29 |
| matrix / output (4d930ef0fd45) | 764 | 267 | 1,028 | 220 | 32 |
| moments / energy (71779b108495) | 634 | 290 | 736 | 172 | 29 |
| moments / sum (71779b108495) | 634 | 290 | 736 | 172 | 29 |
| moments / variation (71779b108495) | 634 | 290 | 736 | 172 | 29 |

The graph retains 7,841 outgoing edges and 4,446 unresolved direct destination or operand bindings. 957 regions reach a missing binding, unresolved control or external effect, dynamic operand or unresolved cycle. Over the disclosed affine edges, 193 stack envelopes expand beyond local demand. 499 have finite endpoints and 496 reach nonzero displacement cycles. Of the finite envelopes, 499 admit at least one geometric origin in their image’s primary reserve. This is an isolated containment test. It grants no permission, proves no particular invocation fits and excludes dynamic demand, alignment, aliasing and interference. The complete per-owner memory and settlement obligations remain necessary.

| Effect on the demanded caller span | Occurrences |
|---|---:|
| disjoint writes | 49 |
| no writes | 183 |
| requires exclusion | 681 |
| unresolved placement | 25 |
| unresolved target or effects | 2,704 |

These are static comparisons of explicit stores. Disjoint writes and empty write sets still require the corresponding return and authority premises. Live write exclusion covers the exact unknown store or nested call while the protected bytes remain live. A recursive, indirect or otherwise unresolved effect cannot discharge a preservation claim.

## Inspect the difference

From `bare-metal/context` use `python3 -B tests/completion.py --missing /tmp/open.json --agenda /tmp/agenda.json`. Image coordinates in that output use the program key and virtual address in [completion.json](completion.json). The [strict gate](../../../DERIVATION.md#whole-runtime-completion) requires fresh linked evidence and no open claims.

The [timing comparison](admission.md) is independent of coverage.
