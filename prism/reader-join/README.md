# Browser operand publication

The [browser proposal](proposal.json) asks which consumers must finish before
Prism can acquire the next group of weights. The [Console validation](admission.json)
covers twelve facets. The [permission](permission.json) records the dependency
check and the result of withdrawing each required input. These checks authorize
a trial. The [paired decision](decision.json) determines which executable to use.

## Ownership

The arithmetic interface separates an operation from its binding. Here, the
[lease calculation](../obligations/reader-join.mjs) takes a set of sites and
each operation's read and exclusive claims. The compiled Console difference
operation partitions each site by conflict, shared read, independent use or
absence. This is a set calculation. Disjoint weight addresses alone say
nothing about whether two numerical contributions are interchangeable.

The [browser lowering](../../tools/reader-join/lower.mjs) binds those sites to
the exact release source, route relation, scratch layout and descriptor
accesses. A different layout needs a new binding. The release already checks
the page table against the end of the activation and counters in memory.

* Activation preparation and the first acquisition share a read of the
  immutable route. The first acquisition has no preceding reader to drain.
* Replacing a group conflicts with the old descriptor and its borrowed weights.
  Each peer snapshots the generation before announcing completion. The last
  peer wakes the owner. The owner checks the count before sleeping, and the
  atomic wait checks it again. Already completed peers stay parked until the
  owner finishes acquisition and advances the generation.
* Publication still joins all setup writers before any consumer reads. With
  one worker the set of peers is empty. Ordinary nonpaged execution keeps its
  original barrier. The original graph join still protects the last group.

On the observed stream, 1,560 projections and 3,084 acquisitions implied
7,728 full-team joins. The candidate uses 3,084 publications and 1,524
owner drains. It needs no second buffer. The [worker witness](witness.json)
runs the emitted synchronization with publication checks replacing acquisition.
It exercises the observed route on one, two and twelve workers. The browser
comparison separately executes the actual reads and contractions.

## Measured decision

**Keep the deployed WASM.** The candidate improved time to first text in
both orders but failed the paired release rule. The first prompt trial
regressed and reverse-order generation took longer after the first text.
Two pairs on a shared host cannot establish a stable speedup.

| Order | Clock in seconds | Released | Candidate |
| --- | --- | ---: | ---: |
| forward | Prompt | 33.523 | 67.282 |
| forward | First worker content | 74.119 | 42.421 |
| forward | Stream complete | 103.640 | 72.932 |
| reverse | Prompt | 37.007 | 24.420 |
| reverse | First worker content | 32.612 | 31.435 |
| reverse | Stream complete | 46.717 | 46.789 |

Forward ran the candidate first. Reverse ran the release first. These
clocks exclude model loading. Wall time including launch and the remaining
stream interval also participate in selection. In the two prompt pairs,
transport wait changed from 5.83 to 15.86 seconds and from 6.80 to 4.62
seconds respectively. These clocks overlap other work. The observations
cannot assign the full timing difference to the barrier.

Every prompt trial read 4,743,311,484 bytes, performed 47,135,588,352
logical routed multiply-accumulates and reached 1,368,854,192 bytes of
operand pool occupancy. Reader traffic is distinct from device traffic.
The five reported token scores agreed. All streams returned the same
13 tokens including Markdown fences around the requested expression.
The model did not satisfy the bare-expression format.

## Verification

Run from the repository root.

```sh
node tools/reader-join/review.mjs
node tools/reader-join/installed.mjs
node --test test/browser-reader-join*.test.mjs
bash tools/reader-join/qualify.sh "$PREPARED_WLLAMA" "$EMPTY" "$OFFLINE_MODEL"
node tools/platform/pages.mjs "$PREPARED_WLLAMA" "$OFFLINE_MODEL" "$RESULT" https://afflom.github.io/vtensor-harness/
```

The first three commands replay the checked-in evidence. Fresh qualification
requires the pinned build tools, Chromium, the verified model directory and
Console access. The [protocol](protocol.json) binds the exact builds, worker
schedule and comparison before measurement. The [result](equivalence.json)
covers scores, stream contents, state reuse, corrupt and absent data, and
the measured costs in both orders.

The Pages check uses a fresh browser profile and the real folder picker.
It compares the local release with the deployed files, checks the contents
of the installed cache against the shell receipt and verifies the numerical
program against the decision. It switches offline before selecting the
folder. It checks the visible expression, completion and storage cleanup.
The signature clock measures appearance of the requested expression, which
may be later than the first nonempty text. Checking for the expression does
not establish that a response contains only that expression.

## Selected build on GitHub Pages

The [live browser observation](pages.json) matched all 296 installed cache
entries and the numerical executable selected above. Chromium opened the
verified model folder offline. Activation took 22.92 seconds. The requested
expression appeared 73.10 seconds after submission and generation completed
at 84.28 seconds. No model requests or external requests occurred. The
[installation receipt](installed.json) joins this observation with the
selection and application records. This is a single UI observation of the
released build. It does not measure remote model download or qualify the
candidate for delivery.
