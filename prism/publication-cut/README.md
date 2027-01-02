# Which browser operand actually delayed publication?

The [browser reader](../../tools/publication-cut/lower.mjs) now has a
qualification build that distinguishes calculation of a digest, acceptance
of an operand and readiness of the entire operand group. The observer runs
in the real worker on the [released arithmetic binary](owner.json). It
cannot publish a numerical descriptor or select itself for deployment.

On the [fresh stream](stream.json), peers had computed 2,833 digests by
the time their groups were needed before first text. These represented
1,202,462,720 bytes. Making just those leaves immediately usable, while
holding every other acceptance time fixed, would move the group barriers
by only **7.355 ms** across 29.849 s. No advance peer verification ran in
the remaining stream. Optimizing delivery of completed peer checks has
little scope under these observed dependencies.

## Derivation

The [proposal](proposal.json) gives observation and numerical settlement
different inputs. [Console](admission.json) validated the twelve facets
and rejected the damaged graph. The [receiver](../../tools/publication-cut/admit.mjs)
withdraws each dependency independently before issuing the [permission
receipt](permission.json). The [protocol](protocol.json) binds the
worker, code and measurements before launch. The [result](equivalence.json)
covers integrity, execution and accounting.

The [compiler](../obligations/publication-cut.mjs) projects the leaf axis
from the admitted proof graph using the Console guest. It separates the
operation from its addressed inputs as in Arithmetic Interfaces v1.0.0.
A proof can support multiple incidences. Each distinct missing leaf enters
its group's clock once, irrespective of the number of activation columns.

Each team uses one shared unsigned word. An advance peer takes its ordinal
after computing the digest and before transferring the result. The owner
samples the count once at demand. An ordinal below the sample establishes
that the worker reached this point before the sample. The operation has
no permission effect. The original owner still checks the pending message,
coordinate, size and content address, places the bytes, and waits for the
full group. The word is reset only at the next advance after drain.
The [observer](../../tools/publication-cut/observe.mjs) rejects duplicate,
out-of-domain and missing ordinals. All elapsed times use the owner's
clock. No clock synchronization between workers is required.

For group G, let t(i) be the offset from dispatch of missing leaves to
owner acceptance of leaf i, including placement and validation. For an
effect that touches leaves S, the most that advancing just these leaves
to dispatch can change this barrier at fixed other offsets is

```text
max(t(i) for i in G) − max(t(i) for i in G outside S)
```

An empty maximum is zero. The compiler shares intermediate maxima and
evaluates this difference for each group before summing. Two equally late
leaves can each have zero individual exposure even when resolving both
together would remove the whole wait. The [tests](../../test/browser-publication-cut.test.mjs)
compare every generated expression with direct omission on 729 combinations
of absent, tied and ordered offsets.

## Measured intervals

One uncached local Chromium launch per workload used 12 numerical workers
and seven proof peers. The [prompt](prefill.json) matched the recorded
scores. The stream processed 75 positions, produced 13 tokens and returned
the reference function inside Markdown fences. The arithmetic was correct.
The fences violated the bare-expression instruction. First text is a
nonempty worker content callback. The runs exclude discovery and UI rendering.

| Owner seconds | 48-position prompt | Stream to first text | Remaining stream |
| --- | ---: | ---: | ---: |
| Complete interval | 20.809 | 29.849 | 17.594 |
| Dispatch to last acceptance | 4.107 | 5.634 | 4.813 |
| Outside that span | 16.702 | 24.215 | 12.781 |

The rows below are alternative changes to the same observed spans. Each
entry gives milliseconds of exposure, conditional on unchanged other
offsets. Overlapping rows cannot be added.

| Leaves made ready at dispatch | Prompt | To first text | Remaining |
| --- | ---: | ---: | ---: |
| Already computed advance peer checks | 16.660 | 7.355 | 0 |
| Other advance peer checks | 759.225 | 897.985 | 0 |
| Both kinds of advance peer checks | 786.760 | 920.400 | 0 |
| All earlier issues, including owner reads | 3,308.715 | 4,192.585 | 1,021.055 |
| All first encounters | 4,107.260 | 5,145.790 | 1,213.615 |
| All restorations | 0 | 280.210 | 1,417.800 |

The [review](../../tools/publication-cut/review.mjs) computes the common
part of a pair of complementary classes by removing both exclusive tails
from the span. Before first text the advance peer and other dependencies
overlapped for 2.696 s. After first text, restorations and first encounters
overlapped for 2.181 s. This distinction matters when considering changes
that affect both sides of a join.

| Independent counters | Prompt | To first text | Remaining |
| --- | ---: | ---: | ---: |
| Materialized groups | 1,443 | 1,761 | 1,266 |
| Distinct reads within groups | 11,067 | 13,550 | 4,568 |
| Expert bytes | 4,702,642,176 | 5,752,864,768 | 1,934,983,168 |
| Restored expert bytes | 0 | 277,897,216 | 1,219,059,712 |
| Pool retirement bytes | 3,344,965,632 | 4,406,722,560 | 2,123,760,400 |
| Rank displacement bytes | 0 | 0 | 360,874,692 |
| Routed columns | 44,952 | 71,184 | 10,560 |
| Routed logical MACs | 47,135,588,352 | 74,641,833,984 | 11,072,962,560 |

The pool peaked at 1,368,854,192 prompt bytes and 1,368,935,696 stream
bytes. Peak transport was 3,604,480 bytes in each run. Reader traffic,
including other inputs, was 4,743,311,484 and 7,766,299,154 bytes.
These are provider counters. The diagnostic word, timing metadata,
browser objects, process residency and device reads are separate. A
retirement does not establish that it caused a particular restoration.

The [decision](decision.json) retains the published worker. Instrumentation
adds work and changing a schedule can alter contention, later costs and
placement. The fixed-offset differences are neither guaranteed savings
nor upper bounds on a rescheduled computation. Outside time includes
numerical work, setup, issuance, barriers and other work. Compare complete
fresh requests on uninstrumented builds before selecting an alternative.

## Reproduction

Replay the sealed observations without loading the model.

```sh
node tools/publication-cut/review.mjs
node --test test/browser-publication-cut*.test.mjs
```

For a new observation use the prepared Wllama tree, an empty directory,
the [offline image](../offline/README.md), Chromium and Prism Console.
The evidence includes [causal reuse](lifecycle.json), [missing coverage](gap.json)
and [corruption](damage.json). The Console workflow receives operation IDs,
edges and digests. The checkpoint remains local.

```sh
bash tools/publication-cut/qualify.sh "$WLLAMA" "$WORK" "$BUNDLE/model"
```
