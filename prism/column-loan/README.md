# Shared browser coefficients

The [proposal](proposal.json) separates the mathematical operation from its
operands. An immutable coefficient has no activation coordinate. The integer
factor can therefore be applied before the column loop, provided the whole
signed product fits the representation and each consumer retains its own
ordered reduction. This is a use of the term and datum distinction in
Arithmetic Interfaces v1.0.0 (`uor://afflom/prisms/arithmetic-interfaces`). The
[numerical bounds](../residual/residual.json) come from the actual codec.

## Execution

The [receiver](../../tools/column-loan/admit.mjs) binds the approved graph to
the browser release, operand laws, scope and observation requirements.
[Console validation](admission.json) and [withdrawal checks](permission.json)
authorize a comparison. The [compiler](../../tools/column-loan/lower.mjs)
composes the verified coefficient and use relations. The constructor retains
its array and lends a read-only view to the entire shared column loop.
The loan ends before the next block. The singleton path still consumes the
encoded input directly. The original caller determines the strip geometry,
routing, direct execution and independent output positions.

## Cost of a shared view

The [traffic calculation](../obligations/column-loan.mjs) counts construction,
both sides of publication and one read per consuming activation. It can be
replayed against the [earlier width histogram](../residual/exposure-prefill.json).
That workload disclosed 22,522,798 shared blocks and 124,515,142 uses.

| Logical work for that fixed schedule | Released | Borrowed |
| --- | ---: | ---: |
| Group payload per block | 384 B | 512 B |
| Construction writes | 8,648,754,432 B | 11,531,672,576 B |
| Publication reads and writes | 17,297,508,864 B | 0 B |
| Consumer reads | 47,813,814,528 B | 63,751,752,704 B |
| Total group payload accesses | 73,760,077,824 B | 75,283,425,280 B |
| Integer scale products | 7,968,969,088 | 5,765,836,288 |
| Activation-dependent products | 31,875,876,352 | 31,875,876,352 |

These are logical spans for the shared compact path. Physical cache traffic,
register spills and time require separate evidence. The provider may select
different programs on a new run. The earlier generation trace had no shared
blocks. This calculation predicts no savings for that trace.

## Linked execution and selection

The first build still emitted a 512-byte copy from the array constructor.
The linked check rejected it before timing. The compiler now enumerates the
finite group coordinates in the constructor while leaving the consumer
domain open. Both [compact functions](compact.wat) have zero block copies
and reserve 832 bytes of WASM stack, down from 1,104. Their unrolled
producers have 32 vector store sites. A static site count cannot establish
physical traffic.

All [231 comparisons](rows.json) matched the direct reference across
9,225,216 outputs. The [singleton](scales.json) and [shared](shared.json)
checks each exercised 190,464 accepted scale cases and 12 rejections.
The candidate ran faster in 198 of 228 isolated shared cases, giving
each geometry and width equal weight.

The [protocol](protocol.json) bound both binaries before the first timed
launch. Forward ran the candidate first, reverse ran the released build
first. The prefill probe evaluated 48 uncached positions. Every streaming
run evaluated 75 uncached positions and generated the same 13-token answer.
Times below are seconds. The clock identifiers in the records use milliseconds.
Wall time includes startup.

| Order | Probe | Clock | Released (s) | Borrowed (s) |
| --- | --- | --- | ---: | ---: |
| forward | prefill | elapsedMs | 28.382 | 33.507 |
| forward | prefill | wallMs | 47.023 | 62.782 |
| forward | stream | elapsedMs | 56.012 | 52.602 |
| forward | stream | wallMs | 70.702 | 70.929 |
| forward | stream | firstMs | 39.044 | 35.303 |
| forward | stream | afterFirstMs | 16.968 | 17.299 |
| reverse | prefill | elapsedMs | 32.385 | 27.025 |
| reverse | prefill | wallMs | 50.823 | 55.368 |
| reverse | stream | elapsedMs | 70.373 | 46.939 |
| reverse | stream | wallMs | 86.028 | 65.136 |
| reverse | stream | firstMs | 46.267 | 29.960 |
| reverse | stream | afterFirstMs | 24.106 | 16.979 |
| combined | prefill | elapsedMs | 30.384 | 30.266 |
| combined | prefill | wallMs | 48.923 | 59.075 |
| combined | stream | elapsedMs | 63.192 | 49.770 |
| combined | stream | wallMs | 78.365 | 68.033 |
| combined | stream | firstMs | 42.655 | 32.631 |
| combined | stream | afterFirstMs | 20.537 | 17.139 |

The [decision](decision.json) retains the released program. 6 comparisons
missed the existing admission conditions. Time to first text improved in
both orders, while prefill wall time increased in both orders. The second
process had the shorter prefill execution in both pairs. With two trials
per arm and varying host load, these observations cannot isolate the
effect of the arithmetic change. Prefill reader demand remained
4,743,311,484 bytes and routed work remained 47,135,588,352 MACs.
The [Console receipt](equivalence.json) seals the observations and decision.

## Reproduction

Run `bash tools/column-loan/qualify.sh <prepared-Wllama-tree> <verified-model-directory> <empty-scratch-directory>`
from the repository with the pinned toolchain. The [verifier](../../tools/column-loan/verify.mjs)
checks the released image, authenticated operands, linked instructions,
ordered outputs and failure effects before timing. Each timed observation
uses a fresh Chromium process and the local checkpoint. Network discovery
and initial download are outside these measurements. Use
`node tools/column-loan/review.mjs` to replay the published evidence.
