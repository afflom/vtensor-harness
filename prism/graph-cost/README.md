# Browser proposals and graph costs

The browser performance workflow admits a proposed measurement before
compiling the diagnostic module. The public browser worker and the
numerical release stay unchanged. This proposal authorizes observation only.

## Submit a proposal

An author supplies [a target, expressions and an output](proposal.json).
The [receiving policy](../../tools/graph-cost/policy.mjs) declares the
allowed operations and their argument and result types. The caller cannot
introduce an operation, submit a grant or change the output type. For
example, reader bytes and physical occupancy have different input ports.
The same quantity cannot stand in for both. Omitting either dense work or
selected work leaves the comparison incomplete.

The [platform API](../../tools/platform/propose.mjs) projects the reachable
typed computation into the OPL graph of a twelve-facet model. The expression
compiler resolves equivalent subexpressions and preserves ordered inputs.
Renaming an intermediate leaves its identity intact. The model binds the
target, operation signatures, computational graph and scope.

The [Console record](admission.json) includes validation of the original
model, its compiled WASM and independent state transitions. Removing a
required endpoint left the facet mask intact but failed semantic validation.
The guest refused settlement from Planned. The API checks the capability
word and the state transition separately. Neither alone admits a proposal.

The [browser verifier](../../tools/graph-cost/admit.mjs) supplies the actual
evidence. It withdraws each premise, requires the dependent result to become
unavailable and restores it before testing the next premise. The
[proposal checkpoint](permission.json) binds the resulting 17-step DAG.
The checkpoint verifies dependencies. Its queued steps do not prove that
a browser ran or that an optimization succeeded.

## Reproduce

From the repository root run

```sh
node tools/graph-cost/admit.mjs
node tools/graph-cost/verify.mjs
node --test test/browser-{proposal,elapsed,graph-cost}.test.mjs
```

Ordinary replay uses the checked-in Console records. A new proposal
requires its own original validation, compilation, negative vectors and
flow verification. In a new evidence directory, use the platform
`compile(request, contract)` and `bind(request, contract, receipt)` API
with the receiving target's verifier. The browser adapter's `compile`
action refuses to overwrite existing evidence. A production change
requires separate numerical and paired timing evidence.

For a fresh browser qualification use

```sh
bash tools/graph-cost/qualify.sh "$PREPARED_WLLAMA" "$EMPTY" "$OFFLINE_MODEL"
```

Use the pinned Emscripten and Rust toolchains, Chromium and the verified
local image. The procedure reconstructs the released WASM byte for byte.
The diagnostic lowering surrounds the existing dispatch, gather and join
sites. It preserves the actual arithmetic and waits for the terminal join.
The [trial checkpoint](protocol.json) binds the observer before measurement.
Each browser launch replays the gate. The [result checkpoint](equivalence.json)
binds both workloads to their observed numerical work and elapsed intervals.

## Interpretation

One graph owner records elapsed microseconds. A fused successor is counted
as absorbed by its producer. The compiler subtracts synchronous gather time
from the enclosing dispatch interval exactly once. The join column counts
the outer graph barrier observed by that owner. Nested barriers, concurrent
hashing, CPU contention and scheduling can still affect dispatch or gather.
A gather can include submission of subsequent work. The interval is not a
measurement of device I/O or CPU utilization.

The work counts are logical matrix multiply-accumulates. Dense coefficient
counts sum the logical weight size at each dense call. They do not measure
bytes read, physical uniqueness or reuse. Reader bytes, peak transport,
pool occupancy and accounted runtime memory remain separate. The diagnostic
adds a counter table per participating thread and emits aggregate events
after graph completion. The graph clock excludes event delivery. The
request clock includes instrumentation. No elapsed diagnostic interval
can by itself authorize a faster execution strategy.

## Qualified observations

These are two fresh local Chromium requests using the 12-worker browser
provider. The [48-position prompt](prefill.json) matched the reference
token scores. The [75-position stream](stream.json) returned the expected
Python expression in 13 tokens. First nonempty text at the worker boundary
took 34.92 s and the complete stream took 52.15 s. The runtime used a local
checkpoint. The clocks exclude model discovery and DOM rendering.

| Exclusive graph owner seconds | Prompt | Through first text | After first text |
| --- | ---: | ---: | ---: |
| Gather | 8.034 | 10.147 | 6.594 |
| Dense dispatch | 4.269 | 7.444 | 4.200 |
| Routed dispatch | 5.177 | 7.412 | 1.164 |
| Other dispatch | 4.047 | 6.541 | 1.287 |
| Outer joins | 1.781 | 2.955 | 3.732 |
| Other graph time | 0.013 | 0.018 | 0.058 |
| Total graph time | 23.321 | 34.517 | 17.036 |

The first text boundary matched the independent ordered demand record at
1,764 expert gathers. Before that point the graph requested 137,417,437,184
dense and 74,641,833,984 routed multiply-accumulates. Afterward the dense
work equaled the logical dense coefficient count, 25,465,831,424. A
proposal to amortize coefficient preparation across activation columns
needs separate evidence for these two phases. Multiple columns create
an opportunity only where a common representation and lifetime exist.

Over the stream the expert reader requested 7,925,350,400 bytes, including
6,190,891,008 distinct bytes. The operand pool reached 1,368,935,696 bytes.
Each observation table occupied 15,680 bytes. Neither memory figure measures
total process residency. The clock differences between the two requests
are workload observations, with no comparison of competing implementations.
