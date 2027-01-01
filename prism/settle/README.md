# Resolve pending reads when proof workers become free

The [preceding comparison](../view-owner/README.md) measured a split in readiness. During prompt evaluation, available workers could open and verify many disclosed operands before the consuming numerical operation. During generation that comparison had no advance proofs, although 2,514 verifications per run later used a peer. Capacity can change between disclosure and use.

## Ownership

The [browser lowering](../../tools/settle/lower.mjs) checks the acquisition, proof and publication dependencies in the shared [operand graph](../obligations/README.md). It extends the previous [read owner](../../tools/view-owner/lower.mjs) to the consuming gather after the previous readers drain. The actual in-flight set, immutable source generation, proof history and idle ports determine which work can begin.

* An issued read retains its original ticket. A changed grant or selection drains incompatible work before the next read.
* A valid proof in the same immutable grant requires no new hashing. The owner still needs the bytes if they are absent.
* Each remaining unresolved leaf can acquire an idle proof port. The port reads and verifies the authorized range in one job. The provider checks the nonce, coordinate, extent and payload. The receiving view uses the transferred buffer directly. Placement into the numerical heap stays with the gather owner.
* A busy port cannot take a second job. Independent reads can run on the owner under the same grant. Failure rejects the outstanding job without retry. The consumer cannot see a descriptor until every required proof has settled.

Proof workers are trusted members of the same provider and can access the tensor Blob containing the coordinate. They retain no per-job reference in a persistent table. The browser controls reclamation of its own handles. The change does not grant another worker, reserve an extra transport buffer or change the lifetime of published numerical operands. The same ordered WASM contractions still serve all selected activation columns.

## Measurements

[OpenTelemetry accounting](../../tools/settle/observe.mjs) partitions peer receipts into advance and demand proofs. Neither is a proof over bytes already placed into the shared heap. The provider counts these separately, in jobs and bytes. It also records computation, residency, restoration, request latency and launch costs independently. Each late read must belong to the previously unissued portion. The accounting checks both quantities without assuming a common stride across tensors.

[Port tests](../../test/browser-settle.test.mjs) replay the earlier suite and check admission after a release, failure isolation, busy peers, immutable evidence and disjoint physical claims. [Receipt tests](../../test/browser-settle-receipt.test.mjs) rebuild the candidate and selected browser image and verify the Console graph.

Reproduce with `bash tools/settle/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH`. This compares fresh Chromium processes with the existing local checkpoint in both orders. The same numerical WASM, returned token IDs, top scores, usage and logical projection demand must match the reference. The release decision uses complete elapsed times from the uninstrumented [prompt](prefill.json) and [generation](generation.json) runs. The separate [control](control.json) and [candidate](candidate.json) probes measure delays at the last outstanding dependency. Their overlapping service durations cannot be added to request latency. Run `node tools/settle/verify.mjs prism/settle` to check the archived evidence.

## Confirmation protocol

The initial 16 launches evaluated the prompt workload first in both blocks. Prompt inference averaged 25.61 s on the control and 21.75 s on the candidate. Generation averaged 14.67 s and 14.78 s respectively. The candidate lost the initial generation comparison on both clocks, despite winning three of its four adjacent pairs.

Before collecting more observations, we registered the [original comparison and confirmation rule](protocol.json) with Prism. The [confirmation](confirmation) runs generation first in both blocks with the same images and inputs. The [selection](selection.json) records three results. The original result is preserved. Independent confirmation and the complete set of launches must each satisfy the existing [latency rule](../../tools/joins/promote.mjs) across both workloads and both clocks. The comparison excludes no launch for contention. Reusing a record in place of a fresh launch is an error. The protocol was chosen after the first comparison. The second comparison is its independent check.

## Diagnostic observations

The prompt probes recorded 11,067 reads per image and 21,174 versus 11,067 constructed source views. Of the candidate reads, 8,898 started on a proof worker in advance and another 833 started on a worker after the barrier. Advance dispatch occupied 2.40 s on the control and 1.44 s on the candidate. Total final waits over the prompt fell from 1.60 to 1.02 s.

During generation, 2,391 reads started on released ports in the diagnostic run. Of 937 nonempty gathers, 524 received their final result from one of these ports. These completions contributed 350 ms of the 542 ms of final waiting. Owner contribution fell from 338 to 131 ms, but total final waiting increased from 404 ms. This is evidence for measuring complete publication intervals. The probes do not price the ordinary worker or establish a universal scheduling advantage.

The separate [stream](stream.json) delivered content after 34.04 s and finished after 49.92 s. It returned the reference function with Markdown fences, violating the request for a bare expression. The [withdrawal](withdraw.json) test cancelled active and queued work and checked an independent survivor. The [lifecycle](lifecycle.json) includes exact replay with zero new reads and a one-position extension. These are worker observations with local checkpoint files. They exclude public download, browser rendering and the cost of establishing the original local checkpoint.

## Selected browser image

The candidate passed the independent confirmation and the full comparison. Times below are seconds. Each combined mean includes eight fresh Chromium launches per image per workload, including the original generation regression.

| Clock | Confirmation control | Confirmation candidate | Combined control | Combined candidate |
| --- | ---: | ---: | ---: | ---: |
| 48-position inference | 37.66 | 30.55 | 31.64 | 26.15 |
| 48-position whole launch | 48.46 | 41.29 | 41.14 | 35.72 |
| Eight-token inference | 15.94 | 14.93 | 15.30 | 14.86 |
| Eight-token whole launch | 25.44 | 25.08 | 24.58 | 24.46 |

Prompt inference improved by 17.3% in these observations. Generation improved by 2.9%. The 0.12 s difference on the whole generation launch is small relative to the observed variation. These comparisons use one host and repeated public inputs. They do not establish a universal speedup.

Every fresh prompt read 4,743,311,484 bytes, including 40,669,308 proof bytes, with no repeated operand reads. Each required 47,135,588,352 routed multiply-accumulates across 44,952 columns. The 833 demand jobs covered 353,296,384 bytes per prompt. Generation averaged 2,669 demand jobs covering 1,129,535,488 bytes per launch. Average generation transport wait rose from 3.43 s to 3.53 s even as average request time fell. A wait metric on its own would rank the plans differently.

The transport reservation was 3,604,480 bytes on both images. Peak accounted runtime storage in the prompt comparison was 2,921,600,336 bytes on the control and 2,921,600,376 bytes on the candidate. These measures are not total process memory. Reader counters are not disk counters.

The [previous inputs](predecessor.json) and [previous Pages objects](assets.json) retain their Git identities. The release tests verify the previous receipts against their original inputs, hash the archived assets, recover the earlier worker and verify the current Pages bundle separately. The new [worker](../worker.json) uses the same numerical WASM as the prior release.
