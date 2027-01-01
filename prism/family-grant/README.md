# First-use browser projection grants

**Keep the published worker.** The [selection](prices.json) covers 32 fresh Chromium launches on one shared host with the local checkpoint. Generation improved in the pooled result. The independent block did not reproduce the improvement, and prompt latency increased. The [initial receipt](protocol.json) fixes the first block and comparison protocol. The [final receipt](equivalence.json) binds both blocks, numerical checks, cancellation, streaming and the decision.

| Measurement | Released | Candidate |
| --- | ---: | ---: |
| Prompt inference | 20.980 s | 21.775 s |
| Prompt wall time | 29.520 s | 30.426 s |
| Generation inference | 14.048 s | 12.253 s |
| Generation wall time | 23.006 s | 21.064 s |
| Independent generation inference | 12.005 s | 12.096 s |

Prompt trials cover 48 fresh positions and one generated token. Generation trials cover one fresh position and eight generated tokens. Wall time includes launch and teardown. The tests exclude checkpoint discovery, initial download and UI rendering.

## Derivation and lifetime

The [typed relation](../obligations/family-grant.mjs) derives eligibility for an unopened successor from the source, authority, common indexed transformation and declared order. The [page and worker bindings](../../tools/family-grant/lower.mjs) specialize the existing worker. They use the same Console-derived transport and verification dependencies. The arithmetic module, numerical ordering and reader barrier stay unchanged.

The page resolves the ordered family within the current immutable Blob index. It transfers each dedicated dictionary buffer once, using the existing transfer list. A dictionary grant includes its own sliced Blob, origin, stride, extent, ordinal, authority and seal. The [descriptor binding](../../tools/family-grant/views.mjs) covers the original offsets, source name and ordered descriptor set. Only the requested projection gets a selection. Further selections need their own matching receipts. A matching address in another source does not extend a grant. No unused dictionary authorizes a numerical read.

Existing dictionary capacity covers the admitted catalog. OpenTelemetry counts grant batches, related grants and first selections separately from dictionary reuse. The difference between cumulative transfers and first selections measures grants awaiting first selection across the provider lifetime. The transport planner still requires capacity before issuing a read. Each leaf requires its own verification or existing proof tied to that source. Invalid batches fail admission. On cancellation pending work must drain before reuse.

## Physical result

The active checkpoint exposed 120 dictionaries in 84 batches. Reconstructing the browser shard boundaries from the GGUF headers placed gate and up in one file for 36 of 40 active families. The four other pairs crossed file boundaries. Each down projection was in a separate file from its gate. That explains the 36 related grants. These observations are specific to this layout.

On the fresh prompt 108,724,224 bytes joined across projection boundaries, compared with zero in the released worker. Demand proofs on peers went from 833 to 602. Advance proofs held at 8,898. Checks on already placed views increased from 748.4 to 1,015.8 on average. Mean transport wait increased from 3.77 to 4.36 seconds. Moving work earlier changed where verification ran. It did not eliminate the underlying work.

Both workers read 4,743,311,484 bytes and requested 47,135,588,352 logical multiply-accumulates across 44,952 columns. Peak transport occupancy was 3,604,480 bytes. Peak runtime occupancy was about 2.92 GB in both cases. Generation reader traffic increased from 1.493 to 1.513 GB on average. Reader traffic may hit OS caches. Provider peaks can overlap and exclude browser internals.

The nine lifecycle cases preserved ordered operand identities, scores and token usage. Exact replay required no new source traffic. The coding stream produced the reference tripling function with extra Markdown fences. That is a formatting discrepancy against the requested bare expression.

## Replay

Run `node --test test/browser-family-grant*.test.mjs` and `node tools/family-grant/verify.mjs prism/family-grant public` from the checkout. Public replay checks the compiler and comparison decision. Reproducing the request traces requires the prepared Wllama source, local checkpoint, Chromium and Console access. Run `bash tools/family-grant/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` to collect fresh evidence.
