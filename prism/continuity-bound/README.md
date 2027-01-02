# How much does perfect knowledge of future uses buy the browser?

Prism ran a real uncached streaming request with the [released arithmetic
module](../linear-use/README.md) and local image. With the entire equality
pattern of the request disclosed, the experimental worker acquired every
expert once. Both workers produced the same requested Python expression
and used 75 input positions and 13 generated tokens.

**The deployed worker remains selected.** The experiment uses information
that is unavailable for an unfamiliar request. The measurements also fail
the existing performance conditions.

## A physical test of the occupancy bound

The [compiler](../obligations/final-use.mjs) replaces each operand identity
with its ordinal of first appearance and counts consumers. A renamed graph
has the same representation. The profile contains widths and equivalence
classes. It cannot name a tensor, select an expert, grant access, supply a
weight or produce a numerical answer.

The worker still runs the original model, router, content checks and
numerical kernel. The [consumer](../../tools/continuity-bound/consumer.mjs)
checks actual pinned views against the class sequence. A changed alias,
missing view or relocated representation aborts the experiment. The existing
reader barrier settles the last reference. Shared activation columns use
the original numerical implementation. This experiment confines persistent
expert storage to encoded operands, so it also forgoes optional rank
publication. A latency difference cannot be attributed to transport alone.

For equal-width intervals, one slot per simultaneous live operand is both
necessary and sufficient. On a new demand the allocator takes a released
span of the same width or grows within its actual grant. Every slot already
occupied at that point has a consumer overlapping the new one. The width
classes and their maximum simultaneous counts follow from the disclosure.
The allocator reserves no fixed number of slots and moves no live operand.
This is a sufficient placement for this execution. It does not prove a
minimum across all layouts, alignments or representations.

| Quantity | Bytes |
| --- | ---: |
| Logical expert visits | 10,309,804,032 |
| Distinct expert bytes | 6,190,891,008 |
| Peak live claims including other pool users | 1,357,884,688 |
| Original reservation prediction | 1,361,902,206 |
| Observed reservation | 1,361,902,224 |

The [original protocol](initial/protocol.json) failed its reservation check
by 18 bytes. The prior trace retired a competing claim under pressure.
Removing that displacement also removed the evidence for its release.
The [revised calculation](../../tools/continuity-bound/evidence.mjs)
retains those claims until independently discharged. The original source
commitments and both failed forecasts remain available for replay.

The [new protocol](protocol.json) binds the correction before a separate
launch of each worker. These observations compare the actual ordered
operand digests at the first visible content callback and at completion.
Their clocks have no vote. The application shell, network discovery, DOM
rendering, process RSS and device-level disk traffic are outside this
test. Worker metadata and the disclosure itself are outside the measured
operand pool.

## What a user waits for

Both confirmation runs matched the ordered catalog addresses across 3,084
expert gathers. The first nonempty output callback came after 1,764 gathers
in both. The table separates bytes that had no prior proof in this run from
the repeated reads of verified payloads.

| Confirmed interval | First reads, both | Repeat reads, released | Repeat reads, closed |
| --- | ---: | ---: | ---: |
| Through first content | 5,474,967,552 | 277,897,216 | 0 |
| After first content | 715,923,456 | 1,218,699,264 | 0 |

First encounters accounted for 95.2% of released expert reader bytes before
the first callback. Eliminating every repeat could save at most the remaining
4.8% of those bytes. After that callback, 63.0% of expert reader bytes were
repeats. Neither percentage measures elapsed time. Transport can overlap
verification and computation.

The first interval also contained 74,641,833,984 logical routed
multiply-accumulates for 71,184 columns in both runs. Each used 12,885 first
proofs. Giving the allocator exact lifetime information changed none of
those requirements. A first-output optimization should measure which of
these first encounters and numerical products lie on the critical path.

## Exploratory comparison

Each mean covers two launches in opposite orders on a shared host.
The earlier launch order favored the released worker and the reverse order
favored the experiment. The runs establish no repeatable speedup.

| Clock or count | Released | Closed experiment |
| --- | ---: | ---: |
| First nonempty text callback | 35.44 s | 39.09 s |
| Remaining stream | 16.30 s | 16.27 s |
| Complete stream | 51.75 s | 55.36 s |
| Launch through teardown | 68.87 s | 72.51 s |
| Expert reader bytes | 7,805,407,232 | 6,190,891,008 |
| Expert visits | 24,279 | 24,279 |
| First verifications | 14,568 | 14,568 |
| Routed columns | 81,744 | 81,744 |
| Logical routed multiply-accumulates | 85,714,796,544 | 85,714,796,544 |

The [decision](decision.json) keeps the two observations separate from
the four exploratory launches. The scope of numerical evidence is the
streamed expression, usage and routed work with the same numerical image.
This test does not compare every intermediate value or probability.

## Reproduce

Run from the repository root.

```sh
node tools/continuity-bound/verify.mjs prism/continuity-bound
node --test test/browser-final-use.test.mjs test/browser-temporal.test.mjs test/browser-continuity-bound.test.mjs
```

For fresh confirmation use
`bash tools/continuity-bound/qualify.sh "$PREPARED_WLLAMA" "$EMPTY" "$OFFLINE_MODEL"`.
Use the pinned browser sources, Chromium, the verified image folder and an
empty work directory. The command verifies the original measurements,
reconstructs the worker, requests a Prism Console receipt, checks both
executions and issues the new evidence. Only graph dependencies and digests
are sent to Console. The experimental worker is never a Pages artifact.
