# Reusing transport capacity before numerical publication

The released browser already shares a prepared coefficient block across
compatible activation columns. The remaining question for this experiment
is when the worker can begin reading the next disclosed operand. Waiting
for the entire current descriptor couples acquisition to a later join.

## Derivation

The [proposal](proposal.json) separates the authorized coordinates from
transport availability. The [Console model](admission.json) and
[withdrawal checks](permission.json) bind both to the same browser reader.
The [compiler](../obligations/transport-credit.mjs) projects the independent
leaf axis from the verified acquisition, proof and publication graph.
It requires a single proof consumer of the acquired bytes and a complete
join before publication. The verifier reconciles this expression with the
[measured program](owner.json) and [protocol](protocol.json).

For a single source generation the route supplies the width of one leaf
and the authorized window in bytes. Each acquisition owns a transport
claim until placement and verification have both succeeded. A read that
has already returned to the owner but still awaits consumption keeps its
claim. In any intermediate state the worker subtracts two quantities
from the transport grant.

* The outstanding leaves of the current group, priced in bytes.
* The issued leaves of the next group, also priced in bytes.

The worker intersects the remaining whole-leaf capacity with available
proof ports after reserving the still-unassigned checks of the current
group. It excludes every active, in-flight, already resident or duplicate
payload from the new work. A complete group still dispatches its outstanding
successor work through the established acquisition operation. The existing
cross-projection price comparison is unchanged.

An early acquisition receives no numerical pointer. A placed leaf retains
its pinned offer until the existing numerical read barrier releases it.
Returning transport capacity does not return pool capacity. The new jobs
hold only the current immutable source generation and the next disclosed
coordinates. No future activation, route prediction or cached answer enters
the schedule. A failed group drains unpublished transfers.

## Replay

```sh
node tools/transport-credit/review.mjs
node --test test/browser-transport-credit*.test.mjs
bash tools/transport-credit/qualify.sh "$PREPARED_WLLAMA" "$EMPTY" "$OFFLINE_MODEL"
```

The first two commands replay the published comparison. Fresh qualification
reconstructs both workers, verifies the local checkpoint, obtains a new
Console receipt and launches a fresh Chromium instance per workload and arm.
The underlying WASM and ordered numerical operations remain identical.
The whole-request clocks include different portions of startup and execution.
The first-content clock measures worker output. It excludes DOM rendering
and remote discovery.

The counters `vtensor.transport.recycled_jobs` and
`vtensor.transport.recycled_bytes` measure a subset of the existing issued
work. An early issue establishes neither completed I/O nor a latency saving.
`vtensor.transport.live_peak_bytes` is a high-water mark of logical source
buffer claims in this worker. It excludes the numerical heap, browser OS
cache and garbage collection. The larger provider reservation also covers
ring storage. Summed proof service and transport wait may overlap.

## Measured decision

Keep the released worker. The [paired comparison](decision.json) records
the selection and the [Console receipt](equivalence.json) binds the inputs
to that decision. Each cell below gives control and candidate seconds,
respectively. Forward ran the candidate first. Reverse ran the control
first. The 48-position prompt and 75-position stream are separate fresh
requests with zero cached positions.

| Order | Prompt | First stream content | Complete stream | Stream including startup |
| --- | ---: | ---: | ---: | ---: |
| Forward | 25.51 / 28.07 | 37.42 / 35.91 | 60.80 / 52.59 | 78.49 / 68.64 |
| Reverse | 30.79 / 37.98 | 68.95 / 84.38 | 115.87 / 132.53 | 144.14 / 172.96 |

The candidate advanced 3,264,290,816 and 3,260,030,976 of the
4,295,270,400 issued prompt bytes. Peak live claims reached 3,604,480
bytes within a 7,208,960-byte transport reservation. Both prompt pairs
showed higher transport wait, from 4.59 to 5.08 seconds and from 5.39 to
6.36 seconds. Every prompt still read 4,743,311,484 bytes, performed
47,135,588,352 routed multiply-accumulates over 44,952 columns, and
reached 1,368,854,192 bytes of operand pool occupancy.

Recorded prompt scores and streamed text matched their references.
Timing varied substantially between the two orders even for the control.
These observations establish that the worker advanced acquisition under
its grant. They do not establish a speedup or isolate the cause of the
variation. Compare the time to the consumer's result before reusing this
schedule. Never count the bytes issued earlier as bytes avoided.
