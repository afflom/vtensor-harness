# Browser trial of the cost of evicting prepared operands

**The existing browser worker remains selected.** The alternative delayed
first output in both trial orders. Each entry below is the mean of two local
Chromium worker measurements with the same public checkpoint fixture,
one in each order. These are separate runs from the diagnostic observer.
The host also ran other workloads. The table describes those runs only.

| Endpoint in seconds | Released | Candidate |
| --- | ---: | ---: |
| Prompt evaluation | 31.46 | 25.15 |
| Stream to first output | 49.50 | 54.42 |
| Remaining stream | 36.33 | 29.78 |
| Complete stream | 85.84 | 84.21 |

The comparison checks the prompt score record, streamed text, actual
uncached demand, integrity failures and lifecycle. First output is measured
at the worker boundary. The trial does not measure page rendering or model
discovery. The gate requires no endpoint regression in either order or the
combined comparison. See [the decision](decision.json) for the complete
clocks, failed conditions and selected identity.

## What the trace supports

The candidate prices the first service lost when a prepared representation
is displaced. Reload cost is learned from gathers with no fresh verification
at the same stride. The cheaper admissible service after reload is direct
execution or publication including execution. Only the excess over borrowing
the retained representation is charged. This changes optional preparation
bids. It cannot change ownership or proof requirements.

The separate observer leaves the released decisions in control. It records
anonymous lifetime events in [events.json.gz](events.json.gz). Of 1,651,834,880
repeated local reader bytes, 146,055,168 followed direct displacement by
optional preparation. Event order alone cannot establish what a different
policy would have read. Reader bytes also differ from physical disk traffic.

The [offline calculation](bounds.json) spans each of 14,568 distinct encoded
operands from its first gather through one gather after its last. It preserves
the other claims at their observed intra-gather peaks and replaces prepared
expert storage with one encoded source per live identity. This uses
1,359,088,912 bytes at peak against 1,368,935,696 observed pool bytes.
The 9,846,784-byte difference is aggregate headroom for a completely disclosed
trace. Future routes, allocator placement, alignment, computation cost and
concurrent owners must be established for a live plan. This calculation
neither reserves memory nor predicts a speedup.

## Replay

From the repository root run

```sh
node tools/debt/verify.mjs prism/debt
node tools/debt/bound.mjs prism/debt
node --test test/browser-debt.test.mjs test/browser-platform*.test.mjs
```

To issue a new comparison after platform review, use
`bash tools/debt/qualify.sh "$PREPARED_WLLAMA" "$EMPTY" "$OFFLINE_MODEL"`.
Use an empty scratch directory and the prepared release source and model
directory. The procedure requires Chromium and Prism Console. It binds the
observer, candidate and comparison protocol before timing. Retain each
trial separately. The diagnostic trace and the timed workers are distinct.
