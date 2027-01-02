# Browser operand lifetime and proposal review

The [request](proposal.json) asks for a controlled comparison of a
change in ownership. The [browser policy](../../tools/scoped-operand/policy.mjs)
supplies the operations, argument types and scope. The [Console guest](admission.json)
and [flow receipt](permission.json) cover a trial. Only the comparison
can select a binary. No runtime code contacts Console during inference.

## Boundaries of the claim

The control prepares a block of grouped coefficients and minima. Its only
consumer reads the block for each live activation in the current column
strip. Returning ownership created four static bulk-copy sites in the
linked Q4_K, Q5_K and Q6_K programs.

The [lowering](../../tools/scoped-operand/lower.mjs) takes the published
interleave compiler and the complete visitor as inputs. It moves the
existing loop over consumers into the constructor's success continuation.
The constructor lends references to its private arrays. Its fallible reads
finish before the first use. A failed constructor traps at the original
boundary. Output writes still follow the ordered fold. No consumer can
retain a reference beyond the callback. There is no borrow of a mutable
checkpoint range across a worker handoff.

The [linked inspection](linked.json) found no bulk copies, growth or calls
other than panic handlers in these three functions. The SIMD dot and
shuffle site counts stayed unchanged. This says nothing about register
spills, physical DRAM traffic or expert reader traffic. The new module's
digest differs from the prior [destination](../coefficient-grant/README.md)
and [streaming](../coefficient-stream/README.md) variants. Reusing one of
those digests cannot establish a new comparison.

## Measured scope

[Exposure](../../tools/platform/exposure.mjs) takes the union of affected
operation and clock pairs from the [earlier diagnostic](../graph-cost/README.md).
It uses the same interval compiler for the remainder. An interval claimed
twice contributes once. A missing operation across all phases, inconsistent
clock totals or an incompatible reference invalidates the claim.

| Diagnostic phase | Affected dispatch (s) | All graph time (s) | Share |
| --- | ---: | ---: | ---: |
| 48 input positions | 2.777 | 23.321 | 11.9% |
| Through first content | 5.077 | 34.517 | 14.7% |
| Following first content | 3.659 | 17.036 | 21.5% |

Dispatch includes useful arithmetic. Removing a copy affects only part
of that interval. Synchronization and other clocks can change between runs.
The [review receipt](review.json) binds the diagnostic and the uninstrumented
comparison to the same released ancestor. It rejects substitution of the
observer as a candidate. The next peer review consumes both records.

## Numerical verification

The [independent sweep](oracle.json) compared 66,048 activation cases and
327,680 binary16 cases, including invalid scales and short inputs. It checks
that a successful construction invokes exactly one callback and a rejected
one invokes none. The [linked row trial](rows.json) covered 13 distinct
shapes from the verified local checkpoint. All 294,929 single-column and
1,976 shared-column outputs matched, including the first strip overflow.
The sum of single-column matrix means in Node went from 491.08 to 454.79 ms.
This measurement excludes the rest of inference.

## Chromium comparison

**Keep the published module.** Both orders improved the shorter prompt.
Both delayed the first nonblank text in the stream. A faster isolated kernel
does not qualify a slower first response. The [decision](decision.json)
requires no regression on any registered endpoint in either order and
at least one improvement per comparison, including the combined comparison.

Each observation used fresh Chromium, 12 workers, no cached prompt positions
and the same [local model image](grant.json). First content is a worker event.
These timings exclude network delivery and DOM rendering. The wall clock
includes launch and teardown. All times below are seconds.

| Observation | Released first pair | Borrow first pair | Released reverse | Borrow reverse |
| --- | ---: | ---: | ---: | ---: |
| 48 positions through one output | 19.64 | 17.62 | 20.54 | 17.68 |
| Same request including launch | 32.60 | 33.01 | 34.11 | 31.03 |
| Stream through first text | 29.91 | 32.70 | 27.61 | 28.12 |
| Complete stream with 75 positions and 13 outputs | 43.14 | 47.27 | 44.54 | 42.75 |
| Same stream including launch | 56.71 | 63.85 | 56.25 | 58.33 |

The mean short prompt took 20.09 s on the release and 17.65 s with the
borrow. Both requested 4,743,311,484 reader bytes and 47,135,588,352 routed
multiply-accumulates. Mean first content took 28.76 and 30.41 s respectively.
After first content the remaining generation took 15.08 and 14.60 s. Mean
stream reader traffic was 7,850,877,458 and 7,882,916,370 bytes. Each
stream used 85,714,796,544 routed multiply-accumulates. The stream operand
pool reached 1,368,935,696 bytes and the transport peak was 3,604,480 bytes.
Runtime peaks were about 2.92 GB. These lifetimes can overlap.

The [measurement protocol](protocol.json) was sealed before launching the
comparison. The [result](equivalence.json) includes the exact prompt scores,
streamed text, [continuation](check-candidate-lifecycle.json), [corruption](check-candidate-damage.json)
and [missing data](check-candidate-gap.json) checks. Two observations per
implementation and task cannot isolate the cause of the streaming regression.
Load and reader traffic varied. No inference path was switched.

## Replay

From the repository root, use the following commands to verify the existing
evidence without model access or a network connection.

```sh
node tools/scoped-operand/admit.mjs
node tools/scoped-operand/review.mjs
node --test test/browser-{exposure,scoped-operand,scoped-trial}.test.mjs
```

To make an independent measurement, supply the prepared Wllama tree, verified
offline model directory and an empty scratch directory. The build recreates
the control, requires byte equality, compiles the scoped program and checks
all linked shapes before requesting the comparison grant. Console receives
dependency graphs and digests. The local checkpoint stays on the host.

```sh
bash tools/scoped-operand/qualify.sh "$WLLAMA" "$PACKAGE" "$WORK"
node tools/scoped-operand/verify.mjs "$WORK/results"
```
