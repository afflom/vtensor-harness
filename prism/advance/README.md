# Early placement in the browser

**Retain the current worker.** Verifiers can populate private final ranges while the preceding numerical reader is still active. This eliminates some buffer returns. The reversed fresh prompt trial regressed, so the [release selector](selection.json) rejected this change. The experimental worker is reproducible from this tree. The [Pages application](https://afflom.github.io/vtensor-harness/) still uses the measured control.

## Which memory can be written

[The previous experiment](../destination/README.md) admitted direct writes after the reader barrier. The [new relation](../obligations/advance.mjs) composes that authorization with the provider's interval and byte constraints. The browser already knows the source generation, ordered route, payload identities, proof status, transport credit and free verifier ports. None of these by itself grants a writable destination.

1. A free interval or available growth must fit the simultaneous physical budget. With neither available, query the existing allocator's zero-obligation selection. This experiment accepts a replacement only for one equal-sized, completed immutable extent in the exhausted set. A pin, active reuse protection or disclosed future demand prevents its reclamation.
2. The [compiler](../../tools/advance/lower.mjs) binds the chosen slot to an unpublished writer. An ordinary numerical release cannot unpin it or count a write as a read. The verifier reads the Blob, copies into shared memory and hashes the destination. It returns a receipt. If there is no eligible slot, the previously admitted read has only transportation authority. It conveys no write permission.
3. The successor matches the source, payload address, byte range and ticket. It adopts the same charged offer. Publication requires the proof and the current consumer's numerical lease. Withdrawal waits for pending writers before freeing their intervals. Invalid proofs reject the operation.

The [tests](../../test/browser-advance.test.mjs) exercise the modules passed to the browser bundler. They check the compiled eligibility relation, a live predecessor, a changed source, corrupted acknowledgements and competing future reads. The [Console receipt](equivalence.json) binds the generated provider and the observed evidence. The timing measurements come from Chromium.

## What changed

The [lifecycle](lifecycle.json) includes a 48-position prompt evaluated after other requests. The first free-space-only pilot could place none of its 7,752 concurrent proofs early. The completed-extent rule placed 3,341 directly, covering 1,415,815,168 bytes. Of those, 1,413,406,720 bytes used reclaimed extents. The pilot informed the design and is excluded from release pricing.

A fresh profile has a different starting state. It placed 1,109,852,160 bytes early, of which just 6,021,120 used reclaimed extents. Both workers evaluated 44,952 routed columns and 47,135,588,352 logical multiply-accumulates in each fresh prompt trial. The reader still requested 4,743,311,484 bytes. Local reader traffic can hit the OS cache.

| Mean per request | Fresh prompt control | Fresh prompt candidate | Generation control | Generation candidate |
| --- | ---: | ---: | ---: | ---: |
| Inference seconds | 22.844 | 23.661 | 13.358 | 12.251 |
| Launch through completion seconds | 32.494 | 32.480 | 22.181 | 20.722 |
| Local reader MB | 4,743.31 | 4,743.31 | 1,471.59 | 1,483.94 |
| Peer returns MB | 4,134.71 | 2,671.56 | 1,157.96 | 0 |
| Direct placement before join MB | 0 | 1,109.85 | 0 | 0 |
| Direct placement after join MB | 0 | 353.30 | 0 | 1,186.02 |
| Owner copy ms | 1,343 | 705 | 617 | 103 |
| Peer copy ms | 0 | 856 | 0 | 583 |

Four launches per worker and workload contributed to these means. The [first block](protocol-graph.json) and its [verified confirmation protocol](protocol.json) preceded the second block in reverse order. Each launch checks the released usage, scores and routed work. The [balance](balance.json) accounts separately for owner and peer placement, transport and runtime occupancy. The copy intervals overlap with other work. Adding them would overstate latency. Peak accounted bytes exclude browser internals.

In the reversed block the candidate took 26.47 seconds to process the fresh prompt versus 23.05 for control. Across both orders prompt processing was 3.6% slower. Generation took 8.3% less time, but it issued no early proofs. Its only direct placements were after the join. The trial cannot attribute that improvement to early placement. A peer still copied each direct leaf from a Blob read, and transferring an ArrayBuffer back to the owner could previously move ownership without copying its contents.

The [withdrawal check](withdraw.json) preserved the surviving request. Exact replay required zero source bytes and zero routed arithmetic. The [stream](stream.json) returned the requested expression inside Markdown fences, which violated the bare-expression format.

## Reproduction

From a checkout with browser build dependencies installed, replay the evidence with

```sh
node --test test/browser-advance*.test.mjs
node tools/advance/verify.mjs prism/advance
```

For new trials, use the [prepared Wllama tree](../volume/README.md), local checkpoint, browser dependencies and Console access. Supply a new empty working directory outside the repository.

```sh
bash tools/advance/qualify.sh "$WLLAMA" "$WORK"
```

To run the released UI without fetching checkpoint shards, [open the browser package](../package-source/README.md). The weight reader and local package verification are separate from this execution experiment.
