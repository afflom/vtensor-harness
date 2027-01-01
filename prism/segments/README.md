# Verified embedding segments

The browser now authenticates indexed embedding rows at their first use. The [compiler](../../tools/segments/catalog.mjs) imports the admitted tensor graph, selects the row-indexed operands, and splits their original shard intervals out of the fixed verification stream. It consumes the same ordered bytes for the existing fixed digest and the new partition. Publication requires the original digest and checkpoint metadata to agree.

The [catalog](catalog.json) commits to the checkpoint, operand dictionary, verification program, ordered coordinates, remaining fixed ranges and segment digests. The browser loader and reader bind the same catalog address. This release trusts the site and its generated catalog. The original linear digest alone cannot authenticate an arbitrary slice. The model files themselves remain untrusted until the corresponding checks pass.

Each verifier input holds as many integral rows as it can consume. A request resolves its group once and returns independently owned row buffers in the requested order. A verified resident group can satisfy another read. The reader refuses untyped access and denies all further transfers after a failed verification. The [Chromium integrity test](refusal.json) covers adjacent groups, the partial final group, a missing binding and corruption of an unrequested neighboring row.

## Paired measurement

The [four fresh Chromium sessions](pairs.json) used the same 12 workers, WASM, checkpoint files and 48 uncached prompt positions. Both orders matched all recorded reference token IDs and scores. Times are seconds.

| Trial | Startup verification | Ready | Prompt through one token | Total wall time |
| --- | ---: | ---: | ---: | ---: |
| Indexed first | 3.11 | 12.57 | 33.94 | 47.43 |
| Previous second | 4.77 | 14.94 | 35.95 | 51.43 |
| Previous first | 5.14 | 15.27 | 36.89 | 52.70 |
| Indexed second | 3.56 | 13.29 | 33.92 | 47.75 |

Startup verification fell from 5,054,344,512 to 2,174,280,000 bytes. The separate loader still read 2,162,275,860 bytes. The new prompt verified 662 groups totaling 40,669,308 bytes. Inference source traffic rose from 4,702,654,128 to 4,743,311,484 bytes. The net reduction across those stages was 2,839,407,156 bytes. These are logical browser counters. Physical disk activity and network traffic were outside the fixture.

The index adds 1,500,192 digest bytes encoded as 2,000,256 Base64 characters to the reader. The provider reserves 4,000,512 additional bytes for the string, separately from the existing verifier and transport budgets. OpenTelemetry distinguishes groups, verified bytes, hits and dispatched bytes. Dispatch counts describe planned reads and cannot identify physical device I/O.

The [nine-case suite](lifecycle.json) reproduced the reference usage, scores and view derivations. Its final prompt took 149.66 seconds under memory pressure. The paired runs used fresh browser processes with local checkpoint files and exclude Pages discovery and model downloads. These timings cannot establish sustained throughput or predict latency on another host. Linux still verifies its mapped checkpoint under its own contract.

## Reproduction

Run `bash tools/segments/reproduce.sh "$browser_tree" "$fresh_work_directory"` with the verified factor WASM tree and local shards. This checks regeneration of the index, exercises the candidate and control, rebuilds the site and requests a Console receipt. Run `node tools/segments/verify.mjs prism/segments` to verify the published [eight-step receipt](equivalence.json) and local Pages artifacts. The [prior inputs](predecessor.json) require the original Git blobs.
