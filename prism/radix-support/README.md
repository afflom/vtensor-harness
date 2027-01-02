# Ordered support of exact browser reductions

A product writes a signed partial sum at a coordinate derived from the
exponents of its operands. The consumer merges the partial sums at their
original offsets before propagating carry. For a chunk that starts with
zero cells, every coordinate outside the image of those writes contributes
zero. Computing the image at the producer makes a scan of all cells
unnecessary. It costs a membership update per product.

## Binding and ordering

The [proposal](proposal.json) separates the operation from its physical
binding. [Console validation](admission.json) and [withdrawal checks](permission.json)
admit a comparison. The [target](../../tools/radix-support/admit.mjs)
binds it to the release, checked producer, exact accumulator layout,
ordered consumer, failure effects and timing evidence.

The [compiler](../obligations/radix-support.mjs) derives the membership
word from the finite image. For the current binary32 reducer the adjusted
exponent sum runs from 0 through 506. Division by the subword width of
8 yields 64 possible destinations. The membership word therefore needs
64 bits even on a 32-bit browser target. No model dimension or activation
distribution supplies this width.

The [lowering](../../tools/radix-support/lower.mjs) uses the exact index of
each successful cell update. Repeated writes set the same bit. Extracting
the least set bit and removing it visits each written coordinate once,
in increasing order. Quotient and remainder by the original group size
give its bin and ordinal. The original signed widening, shift and addition
act on the final cell value. A written cell whose sum cancels still
participates. An unwritten cell never requires a merge.

Each chunk starts with fresh cells and empty membership. The direct
short reduction, validation order, recurrent state writes, full carry
chain, sign handling and final rounding remain intact. No membership
crosses an activation, a chunk or a consumer. The extra word is local
to the reduction. Its lifetime does not authorize a new operand lease.

## Reproduction

Run these commands from the repository root for the archived evidence.

```sh
node tools/radix-support/review.mjs
node --test test/browser-radix-*.test.mjs
```

For new measurements use a prepared browser build tree, an offline
checkpoint folder and an empty work directory. The second command
instruments the work tree after the release decision.

```sh
bash tools/radix-support/qualify.sh "$WLLAMA" "$MODEL" "$WORK"
bash tools/radix-support/diagnose.sh "$WORK" "$MODEL"
```

The [shared browser comparison](../../tools/platform/numerical-trial.mjs)
checks module digests and binds the workload and both launch orders before
timing. The measurements use fresh Chromium processes with the local
checkpoint. First content is measured at the worker. These runs exclude
website discovery and DOM rendering. Wall time includes startup and
teardown. The [separate observer](../../tools/radix-support/meter.mjs)
reports aggregate counts only. Its timing has no vote in the decision.

## Measured decision

Keep the existing browser executable. The [sealed comparison](decision.json)
missed the first-content and completion clocks in the forward stream.
Both prompt pairs were faster. Each entry shows the released worker and
the candidate in seconds. Forward ran the candidate first, reverse ran
the control first.

| Order | Prompt | First stream content | Stream complete | Stream with startup |
| --- | ---: | ---: | ---: | ---: |
| Forward | 21.29 / 20.24 | 43.39 / 45.48 | 72.44 / 73.73 | 89.07 / 87.91 |
| Reverse | 46.52 / 37.55 | 56.56 / 30.26 | 75.52 / 46.41 | 101.38 / 64.79 |

The control prompt time more than doubled between orders. Prompt transport
wait went from 4.01 to 9.64 seconds for the control. The candidate also
saw changing load and transport time. Every prompt read 4,743,311,484 bytes,
executed 47,135,588,352 routed multiply-accumulates and used at most
1,368,854,192 operand pool bytes. Retirements totalled 3,344,965,632 bytes
per prompt. Pool peak and cumulative retirement measure different things.

In the earlier [exclusive graph trace](../graph-cost/README.md), all
recurrent and index dispatch combined accounted for 1.737 of 23.321 seconds
during prefill, 2.933 of 34.517 seconds through first content, and 0.420
of 17.036 seconds after it. The merge occupies part of those intervals.
They exclude outer joins. Their durations are specific to that trace.
The larger elapsed differences in the new trials cannot be credited to
this arithmetic alone.

The [linked checks](linked.json) matched 72 state, output and scratch cases.
The [arithmetic comparison](edges.json) covered 76,223 cases and the
[rejection check](rejection.json) covered 216 failures. A separate
[mixed-coordinate check](mixed.json) reaches every cell, cancels signed
pairs, crosses chunk boundaries and rejects a nonfinite factor paired with
zero. The [compiled function](inspection.json) has three static i64.ctz
sites. Static sites do not count dynamic work.

## Work saved and work introduced

The [observer receipt](exposure.json) reconciles the [write counts](demand.json)
with the [prior scan](../occupied/demand.json) on both fresh workloads.
It requires identical products and final nonzero counts. Zero final values
include zero products as well as cancellations.

| Operation | Prompt | Full stream |
| --- | ---: | ---: |
| Cell products and membership updates | 1,511,362,560 | 2,741,514,240 |
| Original wide merge additions | 755,681,280 | 1,370,757,120 |
| Visited cells | 35,889,060 | 65,221,674 |
| Visited cells with value zero | 318,545 | 322,819 |
| Wide merge additions omitted | 719,792,220 | 1,305,535,446 |

The reduction omitted about 95.2% of the original wide merge additions
on each workload. It still performed every checked product. Each visited
cell also required extracting and removing a set bit. These are logical
operation counts, independent of JIT instructions and reader traffic.
The [protocol](protocol.json) and [timed evidence](equivalence.json)
exclude the instrumented module from both execution choices.
