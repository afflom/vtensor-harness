# Browser verification and processor contention

**Release decision. Keep the current browser worker.** Earlier verification improved mean generation latency, but the candidate regressed on the fresh prompt. The release rule requires both clocks to pass independently on both workloads and when each adjacent pair is omitted. The [public observations](prices.json) replay this decision without a checkpoint.

## What the compiler establishes

The [typed support](../obligations/proof-grant.mjs) pairs unverified, disclosed leaves that hold transport credit with idle verifier ports that already own scratch. A processor reserved for numerical work contributes contention to the price. It does not remove an idle port from the graph. A closed source, absent authorization, verified leaf or occupied port cannot grant another proof. The [browser binding](../../tools/proof-grant/lower.mjs) uses the Console cut and leaf independence relation. It preserves the existing verifier service, publication barrier and ordered numerical program.

The browser prices reading ahead, verifying ahead and resolving at demand over the observed interval to the next matching projection. A changed source or ordered selection cannot settle an earlier interval. Withdrawal drains outstanding replies. Counts above the spare processor count measure exposure to contention. They do not establish simultaneous physical CPU execution.

## What Chromium measured

There were 32 uncached launches with a local checkpoint, 12 numerical workers and seven proof ports. Each workload has eight pairs, in both worker orders and two workload orders. Both builds used the same arithmetic WASM and matched the reference scores and usage. Wall time includes startup. These measurements exclude remote model discovery and download.

| Workload | Released inference | Candidate inference | Released wall | Candidate wall |
| --- | ---: | ---: | ---: | ---: |
| One input position, eight generated | 12.257 s | 11.246 s | 21.088 s | 19.541 s |
| 48 input positions, one generated | 21.130 s | 23.198 s | 29.484 s | 32.610 s |

Generation improved in four of eight pairs. The candidate issued an average of 515,879,936 bytes to proof workers ahead of the next projection. Verification dispatched to peers on demand fell from 1,167,178,752 to 797,344,768 bytes. Reader traffic rose from 1,499,238,662 to 1,504,200,966 bytes. Each run requested 8,053,063,680 logical multiply-accumulates.

Neither worker issued cross-projection proofs on the fresh prompt. Both read 4,743,311,484 bytes, including 4,702,642,176 first-encounter operand bytes, and requested 47,135,588,352 logical multiply-accumulates over 44,952 routed columns. The measured prompt regression survives every single pair omission. Its cause remains unresolved. The peak transport reservation was 3,604,480 bytes and peak reported runtime occupancy was about 2.92 GB. These counters can overlap and exclude browser internals. Reader requests can hit operating system caches.

The separate coding stream produced visible text at 44.59 s and finished at 73.37 s after activation. The function matched the reference, including Markdown fences despite a bare-expression request. The lifecycle and cancellation probes checked numerical continuity, drain and recovery.

## Verification

The [protocol receipt](protocol.json) commits the first block and reversal before confirmation. The [final receipt](equivalence.json) binds the [dependency graph](graph.json), source, measurements and delivered worker. Console validates the graph commitments. The local verifier checks the numerical and physical evidence.

Run `node --test test/browser-proof-grant*.test.mjs` and `node tools/proof-grant/verify.mjs prism/proof-grant public` at this revision. A full rerun with the prepared Wllama tree, repository toolchain, local checkpoint, Chromium and Console access uses `bash tools/proof-grant/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`.
