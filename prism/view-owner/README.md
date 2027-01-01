# Construct the view at its reader

A disclosed immutable operand has a single physical read and a single proof for that read. The [demand compiler](../../tools/critical/lower.mjs) also gives each numerical incidence an independent authorization and lifetime. [This pass](../../tools/view-owner/lower.mjs) checks that acquisition and verification have the same support, that verification consumes the acquired value, and that no other operation needs the unverified value. It moves construction of the exact source view to that reader. The previous numerical consumer can still have the destination pinned.

## What changes hands

The proof port belongs to the same trusted provider as the caller. When the existing scheduler assigns the read to that port, the caller sends the immutable tensor Blob with a relative offset and byte length. This grants the trusted worker access to the containing tensor. It would be unsuitable for a verifier authorized for just one range. No table retains the source in the peer after the callback. Browser reclamation of internal handles is outside this protocol.

The port checks alignment and bounds before projecting the contiguous range. It reads once, evaluates the existing payload verifier and transfers the verified buffer back. The caller checks the outstanding sequence number, offset, exact size and expected payload. It checks source generation, coordinate and extent before joining. Placement in the numerical heap remains with the original owner. The peer has no pending write to that heap. The same gather barrier holds publication until every required proof succeeds. On withdrawal the caller drains the issued work. A failed job cannot trigger another read.

The [port tests](../../test/browser-view-owner.test.mjs) count actual projection and read calls, check late completion after withdrawal, and inject malformed addresses and replies. The [release tests](../../test/browser-view-owner-receipt.test.mjs) reconcile the ownership split with reader traffic and verify the selected worker.

## Reproduction

Run `bash tools/view-owner/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` from the repository root. The script rebuilds the prior worker, derives the proposal, executes fresh prompts and generation in both orders, and checks replay, extension, cancellation and streaming. It packages the proposal only if the existing end-to-end comparison selects it. Run `node tools/view-owner/verify.mjs prism/view-owner` to check the saved evidence.

The [decision](selection.json) keeps checkpoint traffic, capacity, numerical work and latency separate. Owner and peer counts partition the views that actually supply bytes. The [control](control.json) also constructs unused views. The instrumented clocks measure the complete grant interval including dispatch, with overlapping verification service excluded from any elapsed-time sum. The [candidate](candidate.json) issues a coordinate in place of an already constructed peer view, so compare the entire grant interval across probes. Times inside that interval move between slice and issue. Only ordinary launches enter the selection.

## Browser comparison

The [prompt](prefill.json) and [generation](generation.json) fixtures used the local checkpoint in separate Chromium processes. Each comparison contains four fresh launches per image. Each workload ran in both orders and all observations are included. Host contention varied. These means describe these runs on this provider.

| Mean seconds | Deployed worker | Candidate |
| --- | ---: | ---: |
| 48-position inference | 29.10 | 24.33 |
| 48-position whole launch | 37.93 | 33.12 |
| Eight-token inference | 14.27 | 14.88 |
| Eight-token whole launch | 23.42 | 24.00 |

The candidate won three adjacent prompt pairs and one generation pair on inference time. The deployed worker remains selected because both generation clocks regressed. No measured speedup is attributed to the public site.

Every fresh prompt used 11,067 physical reads. The candidate delegated 8,898 of their source projections, leaving 2,169 with the caller. All initial loads used 658 source runs. Checkpoint reader traffic remained 4,702,642,176 operand bytes and 40,669,308 proof bytes. The exposed transport wait averaged 6.41 s on the deployed worker and 4.93 s on the candidate. The intervals overlap other activity. Both images served 44,952 columns with 11,067 routed products and performed 47,135,588,352 logical multiply-accumulates. Both reported peak transport reservations of 3,604,480 bytes. These counters cannot establish physical disk reads or browser process memory.

## The remaining dependency

None of the eight generation launches issued advance proofs. Each recorded 2,514 shared proofs after placement. Those counts alone do not disclose which reads were already outstanding or how many peers were idle when a new requirement became known.

The [observation pass](../../tools/view-owner/observe.mjs) computes the intersection that the evidence can establish. Of the shared proofs, at most the number of issued reads without an advance proof can have come from early acquisition. The rest required acquisition on demand. The upper bound is the smaller of total shared proofs and total demand reads. The same relation applies to bytes. The [tests](../../test/browser-view-owner.test.mjs) exhaust finite cases and check both extrema.

Across the four candidate generation launches, at least 1,308 on-demand reads and 543,571,968 bytes per launch went through subsequent shared verification. These are lower bounds on work whose scheduling can be investigated, never savings. A decision to start a read on a newly released proof port still requires a valid grant, available transport credit and a measured improvement through publication.

Exact [replay](lifecycle.json) opened no new views. Extending the prompt evaluated one new position, and the repeated extension opened no new views. A retained prompt used 7,752 peer views among 9,625 physical reads. Comparisons cover returned token IDs and reported top scores, with identical numerical WASM. They do not establish equality of every logit.

The [withdrawal test](withdraw.json) checked active cancellation, queued cancellation and the independent survivor. In a separate [stream](stream.json) the first text appeared after 33.03 s and completion took 48.77 s. The lambda triples the input but Markdown fences violate the bare-expression requirement. The run used the local checkpoint and excludes public model discovery and download.

## Diagnostic clocks

In separate prompt probes, time issuing advance work fell from 2,600.5 ms to 1,243.9 ms. Across gathers, the final wait split into 511.6 ms before arrival and 1,115.6 ms after arrival on the control. The corresponding candidate intervals were 386.6 and 428.5 ms. For generation the total final wait went from 379.8 to 391.8 ms. The numerical owner was the last supplier for 326.3 ms of that candidate generation wait. These probes each observed one launch per workload and image. They are excluded from the release comparison.
