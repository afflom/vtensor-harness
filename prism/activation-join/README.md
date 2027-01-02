# Browser preparation and receiver settlement

The browser [proposal](proposal.json) distinguishes the operation from the
data it consumes, following Arithmetic Interfaces v1.0.0. The coordinates
of the image and related projection families permit preparation. Consuming
a prepared operand also requires evidence that its receiver has verified
the fixed bytes. Each activation retains its own ordered reduction.

The [receiver](../../tools/activation-join/admit.mjs) binds the proposal to
the browser platform's numerical, image and lifetime contracts. Prism
Console [validated all twelve facets](admission.json). The [permission
record](permission.json) covers the dependencies of the comparison.
The [protocol](protocol.json) binds the comparison before timing.
The [worker receipt](worker.json) precedes the application runs.

## How the compiler composes the operations

1. [Volume views and projection grants](../volume-grant/README.md) resolve
   coordinates without creating every slice at startup. The existing
   provider issues related reads under its own capacity and releases each
   through a join or withdrawal.
2. [Receiver verification](../cover/README.md) moves exactly 2,129,465,856
   of 2,174,280,000 fixed bytes under existing frame verification. The
   remaining 44,814,144 bytes retain a separate preflight obligation.
   The 80-byte coverage map records issuance. Only successful receiver
   settlement authorizes use. Each build still reads 2,162,275,860 loader
   bytes. The change in preflight work cannot be deducted from inference
   reads.
3. The linked [shared-column implementation](../column-loan/README.md)
   lends the coefficient constructor's array across compatible activation
   columns. Rebuilding reproduced its binary digest, instruction witness
   and 9,225,216 reference outputs.

The [composer](../../tools/activation-join/site.mjs) locates every
transformation against immutable source coordinates, refuses ambiguous or
overlapping edits and reverses the transformation to check the predecessor.
The [binding](owner.json) identifies the result. The [verifier](../../tools/activation-join/verify.mjs)
checks the WASM against the actual service-worker manifest in each build.
The comparison measures their composition. It cannot assign a gain to an
individual edit.

## Browser checks

The [unsettled reader](missing.json) refused a numerical lease before
loading. [Missing fixed coverage](gap.json) and a [damaged frame](damage.json)
failed verification. The [file lifetime test](held.json) examined mutation,
reopening and removal. [Cancellation](withdraw.json) withdrew an active
consumer and a waiting one. A third request returned the reference scores.
The [causal tests](lifecycle.json) check reuse and independence.

Both arms use fresh Chromium processes and the same shared-memory launch
policy. The worker tests compare cold scores and streamed text. The
application tests use the actual offline folder picker and check that the
requested expression appears in the visible answer, completion occurs,
no external or model requests occur and the image is released. The builds
are served locally. These trials do not measure the public network.

## Selection

The [decision](decision.json) retains the published [shell](../shell/compiled.json).
Neither the [candidate image](candidate.json) nor its WASM is promoted.
The [final receipt](equivalence.json) binds the two independent comparisons.
The existing release rule requires no regression on each required clock
and at least one improvement in each group. It includes the reversed
order and, for chat, omission of each adjacent pair. Eleven worker and
twenty application comparisons failed, including repeated checks of the
same clocks under different groupings.

The table gives arithmetic means in seconds. Worker entries use two
launches per arm for each workload. Each chat entry uses four launches
per arm. The first worker text and the requested expression in the chat
are different observations. A chat row can appear before the expression.

| Interval | Published | Composed |
| --- | ---: | ---: |
| Worker ready for prefill | 18.98 | 12.90 |
| Worker prefill, 48 positions | 34.80 | 32.05 |
| Worker prefill including launch and teardown | 55.04 | 46.11 |
| Worker request to first streamed text | 41.46 | 54.81 |
| Worker first text to completion | 26.73 | 33.66 |
| Worker stream including launch and teardown | 90.15 | 99.53 |
| Chat image activation | 19.57 | 12.19 |
| Chat submission to requested function | 59.24 | 65.34 |
| Chat submission to completion | 70.94 | 76.80 |
| Chat image selection to completion, excluding the submission gap | 90.52 | 88.99 |
| Chat launch through teardown | 95.55 | 94.13 |

In the [first worker stream](forward-candidate-stream.json) the candidate
showed first text after 55.90 s against [40.89 s](forward-control-stream.json).
The [reverse order](reverse-candidate-stream.json) gave 53.72 s against
[42.04 s](reverse-control-stream.json). Both chat orders completed offline.
Submission to completion averaged 64.32 s against 50.40 s in the reversed
chat block. Host load varied during the comparison. These times describe
this machine and workload.

### Physical and numerical accounting

Each prefill read 4,743,311,484 bytes and executed 47,135,588,352 routed
multiply-accumulates across 44,952 columns. Peak pool occupancy remained
1,368,854,192 bytes and retired capacity remained 3,344,965,632 bytes.
Moving fixed verification to a receiving owner reduced startup work.
Fresh inference still demands the same operands in this workload.

Each stream required 85,714,796,544 routed multiply-accumulates. Mean
reader traffic rose from 7,754,199,570 to 7,760,515,602 bytes. Mean
retirements rose from 6,441,713,842 to 6,472,401,390 bytes. Mean transport
wait rose from 12.10 to 14.93 seconds even though all sibling bytes issued
were joined. A joined read alone cannot establish a reduction in latency.

The [review](../../tools/activation-join/review.mjs) derives disjoint
intervals from the nested clocks with the [elapsed-time algebra](../obligations/elapsed.mjs).
Each exclusive entry is the time remaining in its parent after removing
the named child spans. The entries sum to the wall interval in microseconds.
For example, the stream's exclusive elapsed entry starts at first text.
Release decisions use the original unrounded measurements. Keep overlapping
service, physical lifetimes, cumulative retired bytes, reader traffic and
numerical work independent. The usage records give job accounting and
largest process RSS. They cannot measure the whole browser's simultaneous
resident memory or physical disk traffic.

## Replay

Use the review entry point from the repository root. It loads the
historical compiler stages in dependency order and checks the receipts
and measurements without the model. Importing the internal price module
in isolation can register the same historical export twice. For
programmatic access use the review module's `qualify` function and read
`activationJoin` from its result.

```sh
node tools/activation-join/review.mjs
node --test test/browser-activation-join*.test.mjs
```

A new qualification requires a prepared Wllama tree, the browser build
toolchain, the [offline image folder](../offline/README.md), the original
checkpoint inputs for the numerical comparison, an empty scratch directory
and access to Prism Console. The workflow submits operation identifiers,
dependencies and digests. Keep the model and local files on the host.

```sh
bash tools/activation-join/qualify.sh "$WLLAMA" "$BUNDLE/model" "$WORK"
```
