# Browser views follow physical reads

An outstanding read already owns its source view. Requesting the verified operand later requires a reference to that work. Creating another Blob slice for that reference adds synchronous work on the numerical owner's path even if the browser never reads the slice.

## How to reproduce

Run `bash tools/critical/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` with the existing local checkpoint. It reconstructs the deployed predecessor, compares fresh launches in both orders, checks the conversation lifecycle, and runs separate clock builds. Only a successful decision can reach packaging. Verify the archived receipt with `node tools/critical/verify.mjs prism/critical`.

## Dependency and authority

The [lowering](../../tools/critical/lower.mjs) instantiates the shared demand compiler over leaf and incidence axes. A coordinate and a transport owner determine the unresolved read. Verification follows acquisition. The publication barrier covers every selected leaf. Each authorized incidence needs the completed barrier, the correct private view and the preceding reader drain. Activation columns keep their original order and use the same numerical WASM.

The grant object carries an immutable source, base, extent, catalog and verification history. A different grant cannot redeem the receipt even for the same payload. The caller checks the generation and all issued coordinates before consumption. A changed selection drains the old work. The reader checks the stride, joins the unique promise and propagates a failed read or proof. Only an unresolved read constructs a new physical view. No pool space, workers or proof exemptions are added.

The [tests](../../test/browser-critical.test.mjs) count calls to Blob.slice and Blob.arrayBuffer independently of the worker. They cover matching and mismatched coordinates, equal payloads in different grants, shared incidence, withdrawal, a failed read and a corrupt proof. The [release checks](../../test/browser-critical-receipt.test.mjs) reconcile actual reads, opened views, byte volume, publication and consumer release.

## Reading the clocks

The [control probe](control.json) and [candidate probe](candidate.json) each use a separately compiled worker with extra observation points. The owner records the final accepted leaf of each nonempty gather. The waiting interval starts when the penultimate leaf completes, or at dispatch for a singleton, and ends at the final acceptance. The split at the final leaf's arrival is clamped to that interval. It distinguishes time before arrival from time after arrival, which includes placement, proof completion and callback scheduling. It cannot attribute that entire interval to the CPU time of a worker.

Each gather contributes one final wait. The later checks never add overlapping leaf durations, placement times, hashing or transport waits to request time. The probes explain where to investigate. Only the [uninstrumented prompt comparison](prefill.json) and [generation comparison](generation.json) enter the [release decision](selection.json). The local checkpoint excludes the public download. Reader traffic measures requests to storage, independently of the operating system file cache. Accounted runtime and transport peaks can overlap.

## Fresh browser results

The candidate consumed one source view per requested read in every timed launch. With the 48-position input, 10,107 of 11,067 reads were joined from existing work. Only 960 needed a demand-time view. The control probe created 21,174 views in total, including the same 10,107 twice. The candidate removes 47.7% of these view constructions. The control spent 1.36 s constructing all demand-time slices in its probe. That interval does not directly measure the benefit of the change.

Checkpoint reads stayed at 4,743,311,484 B for this prompt. Both workers resolved 44,952 activation columns through 11,067 routed products and 47,135,588,352 multiply-accumulates. The optimization removes an unnecessary physical view without changing which numerical operands must be evaluated.

| Four fresh launches per worker | Control mean | Candidate mean |
| --- | ---: | ---: |
| Prompt inference | 43.44 s | 23.23 s |
| Prompt whole launch | 51.98 s | 31.22 s |
| Generation inference | 13.75 s | 26.83 s |
| Generation whole launch | 22.81 s | 42.96 s |

**The incumbent stays deployed.** The paired comparison encountered contention spanning the workload boundary. The last control prompt took 99.98 s and the following candidate generation took 71.96 s. Both are included. Neither difference in means is a reliable estimate of an intrinsic speed change.

The candidate won three of four adjacent inference pairs on each workload. Omitting the last prompt pair would give 24.59 s versus 23.53 s. Omitting the first generation pair would give 12.20 s versus 11.79 s and reverse the generation decision. The selection record stores every adjacent delta and every leave-one-pair-out mean. These sensitivity checks cannot override the release gate.

## Lifecycle and delivery

Exact replay opened no new views. Extension used one cached position and evaluated one new position. The retained prompt reused 9,308 outstanding reads across 9,640 newly opened views. The previous history supplied verified evidence for prior operands. [Cancellation](withdraw.json) preserved the next accepted result.

The separate [stream](stream.json) delivered first content after 30.06 s and completed after 46.22 s. The function triples its argument. Wrapping it in Markdown still violates the request for a bare expression. These checks cover the returned text, token IDs and reported top scores. They do not cover every logit or prove fulfillment on the public website.

## What delayed the last dependency

In the candidate prompt probe, constructing demand-time slices occupied 132 ms and constructing advance slices occupied 1,386 ms. The final waits across all 1,443 nonempty gathers totaled 722 ms. Of this, 237 ms preceded arrival and 485 ms followed it. A peer supplied the last result in 1,230 gathers accounting for 600 ms of final waits. These are overlapping classifications of the same waits.

The generation probe shows why counting last completions alone can mislead a scheduler. Peers finished last 753 times but accounted for just 30 ms of final waits. The owner finished last 132 times and accounted for 174 ms. Compare the remaining time until publication under each admissible placement, including costs paid before dispatch and any displacement of live operands. The single probe per image cannot establish a placement policy.
