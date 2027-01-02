# Browser placement at the verification boundary

**Keep the published worker.** Moving the final copy to the verifier reduced mean generation latency. Fresh prompt processing regressed in both trial orders. The [decision](selection.json) rejects a release-wide change. The [Console receipt](equivalence.json) binds this result to the emitted worker, its lifecycle and the timing observations.

## What can move

The [indexed relation](../obligations/destination.mjs) separates authority to read from authority to write. A disclosed immutable leaf can be read before a numerical consumer is ready. Writing needs a current, pinned, unpublished destination after previous readers drain. A leaf with an outstanding ticket keeps its original owner. A witnessed leaf requires no new hash in the same immutable grant.

The [lowering](../../tools/destination/lower.mjs) gives a free verifier the reserved range only for an unissued, unwitnessed demand. It opens the Blob range, writes the destination once and hashes the **destination** with the existing SIMD verifier. The reply carries a nonce, source coordinate, destination offset, extent, digest and separate durations. The owner validates these before admitting the result. All compatible columns consume the same publication. Column arithmetic, column order, admission capacity and the numerical WASM stay unchanged.

The peer is part of the trusted execution provider. A typed view into shared memory is not an isolation boundary. Only the granted interval may be written. Failure on one port leaves other outstanding writers pending until their own terminal events. A permanently silent worker would require provider-level recovery. The tests cover failure while another writer is active, forged receipts and a corrupt destination. They do not prove browser process survival after resource exhaustion.

Neon challenged the source-only hash in the exploratory version. The measured candidate orders the write before the proof. The exploratory runs are excluded from the comparison because their dependencies differ. A test deliberately changes the stored bytes before hashing and checks that no placement commits.

## Latency on this provider

Each cell is a mean in seconds for fresh Chromium workers with 12 numerical workers and the same local checkpoint. Inference starts after activation. Wall time includes activation and teardown. The browser probes exclude Pages discovery, UI rendering and downloading the model.

| Workload | Order | Release inference | Candidate inference | Release wall | Candidate wall |
| --- | --- | ---: | ---: | ---: | ---: |
| 48 input positions, one generated | Initial | 23.19 | 23.91 | 32.13 | 32.93 |
| Same | Reversed | 19.35 | 19.61 | 26.95 | 27.53 |
| Same | Combined | 21.27 | 21.76 | 29.54 | 30.23 |
| One input position, eight generated | Initial | 15.15 | 14.41 | 26.42 | 23.72 |
| Same | Reversed | 13.09 | 12.15 | 22.25 | 20.84 |
| Same | Combined | 14.12 | 13.28 | 24.34 | 22.28 |

The [first seal](protocol.json) commits the initial eight runs and the reversal procedure. The second eight reverse both workload order and which worker starts. The decision checks the second block, both blocks together and each omitted adjacent pair. All launches remain in the evidence, including slower ones. Host load and file cache conditions varied. A mean observed advantage cannot establish a portable dispatch rule.

## Physical and numerical accounting

[Per-stage counts and ranges](balance.json) come from the [accounting pass](../../tools/destination/account.mjs). Direct placement moves an existing copy. It avoids returning a full transferable buffer. A transferred buffer can change ownership without copying its bytes. Neither approach removes the Blob read, its ArrayBuffer, or the SIMD verifier's private scratch.

| Mean per request | Prompt release | Prompt candidate | Generation release | Generation candidate |
| --- | ---: | ---: | ---: | ---: |
| Checkpoint reader MB | 4,743.31 | 4,743.31 | 1,490.88 | 1,501.85 |
| Expert MB placed by verifier | 0 | 353.30 | 0 | 1,151.85 |
| Expert MB returned by verifier | 4,134.71 | 3,781.41 | 1,109.68 | 0 |
| Owner placement ms | 1,295 | 1,243 | 594 | 109 |
| Peer placement ms | 0 | 125 | 0 | 515 |
| Routed MACs | 47,135,588,352 | 47,135,588,352 | 8,053,063,680 | 8,053,063,680 |

Owner, peer, read and verification intervals can overlap. Do not sum them to estimate latency. Peak accounted runtime was at most 2,921,844,800 bytes and transport peaked at 3,604,480 bytes. These counters can overlap and exclude browser internals. Reader traffic may hit the OS page cache.

Of the 4,702,642,176 prompt expert bytes, 4,295,270,400 had already been issued before the consuming grant. Only 407,371,776 were still unissued. Even eliminating every outstanding peer return at this stage leaves the advance traffic untouched. The next placement decision needs evidence of a safe earlier destination, what it displaces while pinned and when the preceding numerical reader finishes. The nominally free capacity of another run cannot grant that destination.

The [nine lifecycle cases](lifecycle.json) matched the baseline's operand identities, usage and reported scores. Exact replay had zero expert reads and zero routed arithmetic. [Withdrawal](withdraw.json) retained the independent survivor. The [75-position stream](stream.json) returned the correct expression inside Markdown fences. That still violates the requested bare-expression format.

## Reproduction

From a full checkout with the browser toolchain and [prepared Wllama sources](../volume/README.md), run

```sh
node --test test/browser-destination*.test.mjs
node tools/destination/verify.mjs prism/destination
bash tools/destination/qualify.sh "$WLLAMA" "$EMPTY_WORK"
```

The first two commands replay the published evidence. The last executes new trials and needs the local checkpoint, browser dependencies and Console access. Only closed operation IDs, dependency edges, credits and content digests go to Console. Keep fresh local traces outside the repository.
