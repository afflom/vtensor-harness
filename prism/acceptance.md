# Prism v0.7.48 prerelease

## OpenCode and streamed Chat

A client can close its connection as soon as it sees `[DONE]`. Prism now sends that marker after the worker confirms idle and offers the authorized continuation for reuse. Text continues to stream during generation. The client still controls tool permissions.

The [OpenCode transport test](opencode-transport.json) ran two turns with all 12 tools against the production Chat protocol and a simulated numerical worker. The second request extended the same message prefix. Both turns reached idle and retained a claim. This test measures protocol ordering only.

The [packaged streaming trial](handoff.json) used real inference. After restart the follow-up reused 87 positions and evaluated 25 new ones. Its score digest matched the uninterrupted worker. The checkpoint occupied 68,391,500 bytes. The test covers a short sequence.

The Linux [health response](../README.md#track-a-long-request) now shows CPU ticks, major faults and storage traffic before the first complete graph. OpenTelemetry records changes over the same worker lease.

## Full OpenCode session after publication

OpenCode 2.0.18 ran with the generated tool-enabled configuration against the installed v0.7.48 binary in a separate, idle-priority Linux unit. Its measured budget was 8,085,807,104 bytes. The [original client record](opencode-0.7.48.json) preserves exact text and timings.

| Request | Visible JSON | First visible text | Completed |
| --- | --- | ---: | ---: |
| Map each element to its value plus two | `[5,7,10]` | 3,621.40 s | 3,621.57 s |
| Double the previous answer | `[10,14,20]` | 45.76 s | 45.85 s |

The live health endpoint showed 8,868 input positions with zero cached on the first turn. The second turn reused 8,876 of 8,901 positions. At the 8,192-position boundary the first lease had reported 241,845,370,880 bytes of Linux process reads. The second reported 2,649,513,984 bytes after 38.21 seconds. These are partial process observations. They include paging and cannot identify which weights were read or establish how much traffic was avoidable.

Both replies passed strict JSON and value checks. The original CLI trial exited unsuccessfully after delivery because the reporter queried Chat delivery spans for inference costs. Its missing usage fields remain null. The updated collector tests the physical inference spans through a loopback OTLP export and refuses incomplete measurements. The full session has not been rerun with the corrected collector.

## Fresh input

The [paired 179-position comparison](worker-pair.json) preserved first-token scores. Mean elapsed time was 108.42 seconds on v0.7.47 and 117.74 seconds on this candidate. The candidate was 8.6% slower in this sample. The change addresses lost continuations. Long uncached prompts and large tool arguments can still take tens of minutes.

See the [qualification workflow](qualification.md) for the scope of the checks and the distinction between client protocol fixtures and numerical measurements.

# Prism v0.7.47 prerelease

## Retaining settled sequences across workers

A private provider directory now holds addressed native sequences, their recurrent checkpoints and the exact token-prefix coordinates those checkpoints can restore. A temporary worker offers its sequence before exit. The primary can publish on displacement or graceful reload. Publication requires a successful, cache-authorized evaluation. Eligibility checks include caller scope, model, template, worker representation and prefix. Restore verifies the serialized payload before the private worker opens it. A successful restore leaves the checkpoint available for another compatible branch.

| Measured case | Reused positions | Newly evaluated | Measured time |
| --- | ---: | ---: | ---: |
| [Temporary worker exited, replacement follow-up](lane-recovery.json) | 87 | 25 | 20.00 s request |
| [Independent API restart, follow-up](handoff.json) | 87 | 25 | 19.78 s request |
| [Unseen tool-enabled branch](prefill.json) | 0 | 157 | 89.72 s prefill |
| [Same branch from a restored checkpoint](prefill.json) | 146 | 11 | 6.78 s prefill |

The temporary worker published 68,391,500 bytes. Resolving its successor took 183 ms inside the reported time. Restart startup took another 39.79 s in the API trial. Scores matched [uninterrupted execution](worker-restart.json). [Independent callers](authority-trial.json) started cold and reused their own history. These are fixture observations. The tool-enabled branch uses the worker protocol directly.

## Capacity and progress

For required graph workspace, the provider now accounts for estimated clean inactive file pages under each cgroup limit separately, bounded by host availability. It continues charging optional rank preparation against physical usage. In the [overlap trial](teams.json), the provider split twelve threads six each and returned the same score digests as isolated execution. The two requests took 14.77 s and 5.28 s concurrently and 12.23 s and 1.70 s individually. This establishes admission and numerical isolation. Each worker still performs its own contractions for different activations.

Each active sequence exposes completed graphs, operator and synchronization time, compiled and reused schedules, and time since a graph receipt. Input counters separate tools, instructions and history. Matching serialized bytes and schedules do not count as evaluated positions. A single long graph can still leave these counters unchanged.

### Public API under contention

In a loaded service, an independent request stayed queued for 109 graph receipts. The isolated trial was stopped. A [fresh listener](concurrent.json) later admitted both workers under the same 10,639,601,664-byte cgroup limit with more host memory available. Two simultaneous consumers received separate Responses IDs and the answer `7`. After cancellation of the primary and exit of the temporary worker, the surviving provider answered `8`, reused 73 of 97 positions and reached first visible text in 5.44 seconds. The sampled peak group charge was 9.68 GB. The trial does not establish progress under sustained memory pressure.

In the separate [tool trial](protocol-checks.json), two coincident requests shared one proposal evaluation. The API rejected a crossed call ID. The valid tool-result turn reused 255 positions, processed 14 new positions and returned `5`. Round trip time was 200.92 seconds. This is a protocol fixture. It does not measure an OpenCode session.

## Fresh input

The [paired comparison](worker-pair.json) evaluated 179 fresh positions in both orders with equal first-token scores. v0.7.46 took 80.91 and 87.41 seconds. v0.7.47 took 90.23 and 97.42 seconds, **11.5% slower on average**. Background load and page faults varied. Two observations per version cannot isolate the cause. The continuity work does not establish faster evaluation of new inputs.

# Prism v0.7.46 prerelease

## Independent checkpoint consent

The native API previously passed `cache_prompt=false` on an authority change. That disabled creation of the incoming caller's branch checkpoints. The worker now clears the previous tokens, recurrent and attention state, live frontier and checkpoints through its private queue. Dispatch requires the correct slot and a valid retirement count. A worker without filesystem privileges can erase its own state. The queue still refuses file saving on such a worker. OpenTelemetry records the elapsed retirement span and number of positions without logging credentials or prompt text.

### Two callers on the public API

[Each binary](authority-trial.json) answered a list-length question and a follow-up about unique elements, first for one caller and then for another. Both started cold with 86 fresh positions, then reused 87 and evaluated 25. Both releases returned `4` and `3` with the same score digests as the [worker](worker-restart.json). Exact continuation already worked in this control on v0.7.45.

### Changed turn with tools

The [branch trial](prefill.json) used a physical test batch aligned to the model’s formatted user boundary. A request with retention disabled produced zero branches. The queue retired its 157 positions. The next caller started with zero cached positions and retained one checkpoint. Changing the question reused 146 positions and processed 11. The top five scores matched the independent cold question and the result after restart. Prompt evaluation took 81.46 seconds cold, 5.01 seconds live and 7.49 seconds after restore. This fixture isolates checkpoint eligibility. Production chooses its own batch geometry.

### Fresh input under contention

The [paired workers](worker-pair.json) evaluated 179 uncached positions in alternating order. All four selected the correct letter with identical top-five score digests. The installed service was also processing a long input.

| Build | Elapsed runs | Mean | Mean user CPU | Mean major faults |
| --- | --- | --- | --- | --- |
| v0.7.45 | 86.26 s, 74.75 s | 80.51 s | 226.21 s | 365,769 |
| v0.7.46 | 88.00 s, 81.22 s | 84.61 s | 225.49 s | 740,089 |

The candidate took 5.1% longer on average in this small sample. The runs establish numerical agreement. They do not establish a reduction in cold latency.

### Full-client baseline

The deployed v0.7.45 [browser](protocol-checks.json) downloaded and started in 899.05 seconds. With the verified checkpoint already stored, reopening took 24.86 seconds. The square and cube questions produced first text in 57.16 and 18.12 seconds, completing in 69.09 and 31.10 seconds respectively.

Full OpenCode on v0.7.45 took 30 minutes 34 seconds to answer the first Python expression request. Its follow-up reported zero cached positions. The API and aligned branch tests above do not establish a fix for that full-client case.

# Prism v0.7.45 prerelease

## Fresh prompt evaluation

A fully tool-enabled OpenCode request against v0.7.44 disclosed 8,551 uncached positions. The first boundary exposed 11 positions, followed by a 2,048-position graph. A 120-second user-space CPU profile of the serving library during this request sampled 81,052 instruction locations. The grouped K projection accounted for 19,303 samples and Q8 plus nonlinear IQ4 for 10,827. Recurrent execution accounted for 13,013 samples, tensor decoding for 8,218 and the exponential routine for 6,718. The profile describes one interval on this host. CPU fractions exclude time asleep waiting for data.

The [provider](../native/panels.patch) places a distinct activation at each addressed block coordinate while it encodes the input. A [contraction](../native/panels.rs) reads one weight block and consumes the corresponding input coordinates. A contiguous selection borrows its slice. Sparse selections retain their exact slot addresses. The unit activation axis collapses to a single operand. The schedule checks source identity, extent, ordered addresses and layout before reuse. An overlapping write or graph completion releases the evidence. No copy of a transposed matrix is needed.

The [build check](../native/check-panels.rs) compared 128 output rows per case, each with 2,048 coefficients. It constructed input views and completed the ordered reductions in slot, block, block, slot order. Every output matched bit for bit. The additional selection tests used reordered and repeated addresses. They also checked rejection of missing blocks, invalid slots and incorrect output spans.

| Codec | Slot order, 2,048 inputs | Block order, 2,048 inputs |
| --- | ---: | ---: |
| Q4_K | 162.22 ms | 97.90 ms |
| Q5_K | 548.37 ms | 267.88 ms |
| Q6_K | 351.93 ms | 193.99 ms |
| Q8_0 | 223.81 ms | 133.82 ms |
| IQ4_NL | 225.03 ms | 148.53 ms |

The [raw observations](panel-trial.json) include two runs per order with concurrent host activity and substantial variance. Single-input grouped K took 3–9% longer. These fixture times include creating deterministic inputs and reading weights already in memory. They exclude checkpoint loading, the actual tokenizer, quantizing model activations, attention and delivery.

The release now binds the numerical library's UOR address to the production graph during packaging and startup. The v0.7.44 binary matched its SHA-256 and bundle manifest, while the workflow used an earlier backend address. The [admission test](../test/provider-identity.test.mjs) constructs independently sealed bundles with a missing or different provider and requires rejection.

### Fresh packaged-worker comparison

The [one-token test](ordered-row-trial.json) evaluated 179 uncached positions and answered **F**, with identical top-five scores. The first candidate observation took 100.74 s while OpenCode was processing a large prompt. A previous v0.7.44 observation took 57.80 s under a different workload.

For a closer comparison, the [paired driver](../tools/compare-workers.py) evaluated both builds on this host, then repeated them in reverse order. Both large service requests were active. Other host activity included an independent test suite during the first control. Every worker started fresh. The model, request, answer and reported top-five scores matched in all four [observations](worker-pair.json).

| Native release | Request time, first run | Second run | Mean request time | Mean user CPU | Mean major faults |
| --- | ---: | ---: | ---: | ---: | ---: |
| v0.7.44 | 129.63 s | 104.53 s | 117.08 s | 257.85 s | 865,623 |
| v0.7.45 | 108.34 s | 95.85 s | 102.09 s | 225.86 s | 866,066 |

Mean elapsed time fell 12.8% and user CPU time fell 12.4%. Major faults were almost unchanged. The CPU and fault counts cover the driver and the workers it reaped, including setup. The request timer starts after worker admission. These are two observations per build under contention. They cannot establish a general speedup for a complete conversation.

To repeat with two trusted local source trees, prepare each build and its matching host bundle, then run `python3 tools/compare-workers.py /path/to/earlier /path/to/later`. The driver executes each tree's own numerical fixture. It requires the same input, weights, fresh position count, answer and ranked scores. It reports Linux process counters separately from inference time.

### Verification across checkpoints

The service and decoder use the [same composition rule](../tools/flow-parts.mjs). The [production receipt](production-flow.json) contains the Console's capacity response, the preceding checkpoint and the terminal checkpoint. An import commits to the previous receipt, logical offset and each cross-checkpoint producer and consumer. Reconstructing the plan verifies all 138 logical steps. The [regression test](../test/production.test.mjs) rejects reordered receipts and a changed dependency across the boundary.

### Service and conversation checks

A [changed user turn](prefill.json) reused 146 of 157 prompt positions. Computing the 11 changed positions took 10.25 s with the live worker and 17.12 s after restoration. Recomputing all 157 positions took 87.72 s. All three delivered identical top-five scores. This fixture aligns a physical batch to the turn boundary. A separate [service restart](handoff.json) restored 87 positions from 68,391,500 bytes. Startup took 41.67 s. The 25-position follow-up took 25.41 s and returned the same answer and scores as the live worker.

In the [tool trial](tool-sharing.json), two clients obtained independently bound function proposals through one numerical sequence. A crossed call ID was refused. The correct result returned to the original conversation produced **5**. The full exchange took 190.86 s under load. The [Chat and Responses clients](stream-sharing.json) shared one fresh computation and returned **18**. First visible text took 50.71 s.

The [three-client test](concurrent.json) admitted two active numerical sequences. Both short clients received **7** before cancellation of the longer request and the service returned to idle. First text took 61.15 s. Peak sampled proportional memory was 10.65 GB. The isolated service incurred 378,312 major page faults. The installed v0.7.44 worker was handling two other large requests. The tool round trips, sharing and cancellation checks exercise the local API. They do not establish usable latency for a full coding harness.

### Browser and client scope

The [deployed v0.7.44 control](protocol-checks.json) opened the public site in Chromium using storage populated by the v0.7.43 site's own download. Readiness took 23.53 s. The Python square expression appeared after 55.60 s and completed at 62.99 s. The cube follow-up appeared after 19.13 s and completed at 25.52 s. Both answers passed the expression checks. The displayed counts imply 83 reused positions on the second turn.

The new block layout executes in the native backend. The browser gets the updated application binding and Linux download. The [numerical comparison](verification.json) uses local checkpoint files in Chromium. It measures a different path from the deployed browser control.

Linux took 36.40 s for 48 prompt positions and one generated token. Chromium took 95.91 s. Their ranked scores matched. The eight-token control measured 0.330 and 0.130 tokens/s respectively under concurrent service demand. The [257-position context test](context-comparison.json) matched ranked predictions across the allocation boundary and stayed within the measured grants. It does not establish sustained stability at the full logical context.

The separate [coefficient decoder comparison](trunk-native.json) still differs from native on one of five top choices. Its [portable restart](../decoder/prism/linked-text.json) checks continuation within its own numerical domain. Neither the browser nor portable test establishes interchangeability of numerical domains.

### Unmodified coding clients on v0.7.44

A fresh, tool-enabled OpenCode CLI run requested a Python expression for the square of x. It returned `x ** 2` and exited successfully after **79 minutes 1 second** (00:34:08 to 01:53:09 UTC on 29 December 2026). The installed worker reported 8,551 positions and no cached prefix. The run overlapped candidate qualification and another 8,728-position request. It establishes one correct answer through the CLI. It does not measure first visible text in the GUI or v0.7.45 performance.

The unmodified Codex client requested hosted web search. Admission failed with HTTP 400 before generation. Prism has no verified hosted search realization. The client tool inventory and approval policy stayed intact.

# Prism v0.7.44 prerelease

## Sharing a proposal while preserving independent actions

Two Responses clients submitted the same question with the same required function, `byte_length`, and a common authority. Each requested the UTF-8 length of `café`. Both started with an empty prompt cache. The [driver](../tools/check-responses.mjs) compared the arguments and checked that the response, item and call identifiers were distinct. It submitted the second call ID to the first continuation and required a 400 rejection. The client then measured the bytes locally and returned that result to the matching first conversation. Both releases answered **5**. No tool ran inside the provider.

| [Observed work](tool-sharing.json) | v0.7.43 | v0.7.44 |
| --- | ---: | ---: |
| Active numerical sequences during the pair | 2 | 1 |
| Fresh positions per logical proposal | 229 | 229 |
| Generated positions per logical proposal | 27 | 27 |
| First argument received by both clients | 108.66 s | 61.93 s |
| Both proposals complete | 131.19 s | 78.30 s |
| Through one complete tool round trip | 137.66 s | 83.72 s |
| Follow-up positions reused / newly evaluated | 255 / 14 | 255 / 14 |

One run per application on a shared Linux host. The installed control and isolated candidate were measured at different times, after startup. Other work included local build activity. The 39.2% reduction in observed round-trip time describes this pair only. The two logical usage records on the candidate refer to a single physical execution. The [subscriber trace](../src/telemetry.mjs) records verification, delivered calls and shared positions without adding another numerical grant or recording request contents.

The [resolver](../src/native/demand.mjs) requires the same authority, end-user partition, ordered operands, tools, template, controls and admitted greedy sampling semantics. A progress-only frame can be replaced. A generated token or proposal closes the join. Each subscriber owns a call binding, a verifier, a delivery stream and its cancellation. A disconnected subscriber releases its outstanding transport dependency. Results, approvals and execution remain with the individual harness. Stochastic requests and unfamiliar controls stay independent.

A competing allocation can prevent admission even when another sequence is ready. During qualification a waiting request remained queued past the end of prefill as the running request generated. [Completed vTensor graph receipts](../src/host/llama-server.mjs) now cause the [scheduler](../src/native/sequences.mjs) to obtain a new quote when work is waiting. This includes periods without visible protocol output. No timer or fixed batch boundary is required. [Regression tests](../test/sequences.test.mjs) exercise refusal, subsequent capacity release, reader cancellation and grant return. [Protocol tests](../test/responses.test.mjs) check divergence after the same proposal and rejection of malformed or cross-bound results.

The [three-client qualification](concurrent.json) ran while the browser bundle was being rebuilt. Both short requests returned `7` before the longer one finished. The scheduler went from one 12-thread lease to two 6-thread leases. First visible text took 97.02 s. Peak sampled proportional memory was 9.06 GB and the service experienced 2,441,518 major faults. These measurements expose substantial memory contention. After both short replies the driver cancelled the longer test request and verified idle state.

The [fresh numerical fixture](ordered-row-trial.json) returned `F` after 179 uncached input positions. The top-five scores for the one generated token matched. The reference is the published v0.7.43 observation and the new run took 57.80 s. Both use the same numerical code. Host load differed. The isolated weighted-mean comparison is retained from v0.7.43.

The [restart trial](prefill.json) reused 146 of 157 positions when the question changed. Eleven new positions took 3.74 s on the live worker and 4.10 s after restoration, excluding state transfer. The cache-disabled computation took 29.47 s. The ranked scores matched. This fixture aligns a batch to the user turn. A separate [full service handoff](handoff.json) restored 87 positions from 68,391,500 bytes. The new service took 25.02 s to start and another 20.25 s for the 25-position follow-up.

### Public Pages control and numerical comparison

The [deployed v0.7.43 control](protocol-checks.json) was opened in a fresh headless Chromium profile. Download & start fetched the two model files through the site. Initial readiness took 772 s, including download. After closing and reopening Chromium, [the chat test](../tools/check-chat.mjs) measured 53.29 s until ready. It used browser storage without local checkpoint injection.

| Request | First visible answer | Complete | Fresh positions | Reused positions |
| --- | ---: | ---: | ---: | ---: |
| Python square expression | 109.80 s | 128.05 s | 77 | 0 |
| Cube follow-up | 48.19 s | 57.21 s | 21 | 81 |

Both answers passed the expression checks. Reuse is inferred from the exact displayed context count and the input and output counts. The browser ran alongside another context test. These timings describe the published control before release of this candidate.

The [v0.7.44 numerical test](verification.json) separately used the installed checkpoint for both hosts. The same 48 input positions and one output took 30.16 s on Linux and 30.34 s in Chromium. An eight-token control measured 0.786 and 0.684 tokens/s respectively. The ranked scores agreed. These short trials do not establish sustained throughput or full-context stability.

### Scope

This pair establishes reuse of a whole equivalent computation. Different prompts still execute their own projections in separate workers. A fresh request still pays for its entire unresolved prompt. No general acceleration for unrelated activations or full coding sessions follows from this measurement.

# Prism v0.7.43 prerelease

## Sharing work within native attention and routed projections

[The numerical fixture](../tools/check-row.mjs) asks which of 26 samples has the largest mass. It supplies the same 179 input positions to both Linux workers, disables prompt reuse and requests one token for the comparison. Both returned **F**, the correct sample. All five reported token scores matched.

| [Measured work](ordered-row-trial.json) | v0.7.42 | v0.7.43 |
| --- | ---: | ---: |
| Fresh prompt processing | 114.41 s | 85.39 s |
| Call through the first output token, including settlement | 114.49 s | 85.45 s |
| Independent weighted mean, 8,192 observations of width 256 | 121.86 ms | 3.71 ms |

The first two rows are one run per package on the same host while another client was active. Load varied. The 25.4% shorter time is an observation with no estimate of variance. Neither worker was fast enough for interactive use. The test excludes server startup and gives no sustained generation rate or browser timing. The one-token setting belongs to the test.

The last row compares [the pinned Verdant accumulator and its lowering](../tools/measure-mean.rs) within one process, in reference, candidate, candidate, reference order. It reports average thread CPU time. Output words matched. This isolates the reduction and excludes attention selection, score products, weight reads and delivery.

### What the native provider shares

Each visible attention key contributes a score and one value row. The [lowering](../native/mean.patch) retains the generated pivot, exponential, mass and reciprocal. All coordinates share the same choice of which term to scale. [Apply that choice once per row](products/weighted.rs), round the product and addition separately and update each independent coordinate in place. An observation with no value row can still change the normalization. The row width is checked before the update. The accumulator no longer holds a second value row.

For a retained IQ3 block with multiple consumers, the [AVX2 implementation](../tools/packed.patch) reconstructs each signed coefficient group once. Both stored and directly encoded weights enter the [same integer reduction](../native/packed.rs). Each activation retains its own signs and scale, and each output follows its original block order. The temporary view expires after those consumers finish. A singleton can consume registers immediately. This covers activations within a projection. Workers in different processes still execute their own contractions.

The [Console receipt](row-flow.json) checks how these dependencies join. Numerical checks run separately during `bash native/assemble.sh`. The [mean comparison](../native/check-mean.rs) checked 448,557 coordinate visits, including exceptional words, signed zeros, changing maxima, contributions without a value row and invalid widths. The [projection comparison](../tools/check-packed.rs) covered 3,145,728 one-hot outputs across both grids, plus raw, published and resident rows at several widths. None of these checks authorizes sharing state between unrelated conversations.

### Causal reuse

The [first-change fixture](prefill.json) used the same tool definition across two questions. It evaluated 157 positions in 88.36 s for the original, then reused 146 and evaluated 11 in 12.77 s. The cache-disabled control processed all 157 in 53.60 s. A new worker read the saved state and evaluated those same 11 positions in 3.57 s, excluding restore time. The changed-question score digests matched in all three conditions. The fixture aligns a test batch with the user turn. It does not establish the same reuse for every template.

The [nine-position restart fixture](fork-restart.json) reused eight positions after restart. With reuse enabled, evaluating the last position took 3.20 s. A fresh evaluation took 7.77 s. The top-five scores matched.

### Service and browser checks

The [Linux service reload](handoff.json) answered the first question in 53.62 s after startup. The replacement took 38.79 s to start and 30.87 s to answer the follow-up. It reused 87 positions and evaluated 25 new ones. The separate [worker restart](worker-restart.json) reproduced the uninterrupted answer and scores.

The [48-position JavaScript fixture](verification.json) showed a different timing result. The following numbers cover one generated token. Both hosts returned token 71093 and exactly the same five scores as [the earlier release](https://github.com/afflom/vtensor-harness/blob/v0.7.42/prism/verification.json).

| Host | v0.7.42 published | v0.7.43 under concurrent load |
| --- | ---: | ---: |
| Linux | 14.90 s | 35.21 s |
| Local Chromium | 31.13 s | 92.51 s |

The new timings include contention with an 8,727-position client request. The earlier release measurements were taken separately. These are different host conditions. Neither comparison establishes a universal speedup. The Chromium worker read 3,712,573,440 bytes of first encounters and 407,289,856 bytes of returning operands. Its tracker reported 6.56 s hashing. Reader byte counts do not measure physical disk I/O.

The native changes do not alter the WASM numerical kernel. The local Chromium fixture supplies the installed checkpoint to isolate execution. It does not qualify model discovery, download and response completion on the public Pages site. Sustained full-context reasoning and unrestricted Codex and OpenCode tool sessions remain unqualified.

The [browser context experiment](context-comparison.json) evaluated 257 positions in two layouts. Growing from 256 cells took 224.22 s and starting at 512 took 214.10 s. Predictions matched. The managed pools held 1,422,311,712 of 1,425,538,920 bytes and 1,365,877,024 of 1,373,156,160 bytes. Neither run read or wrote a KV backing file. The observations describe one boundary and exclude unmanaged browser memory.

The [separate decoder comparison](trunk-native.json) reproduced all five native rows from v0.7.42. The experimental coefficient decoder agreed on four choices and predicted 198 where the native worker selected 25 on the fifth. These executors have not established interchangeability. In the [replacement trial](replacement.json), a resident hit needed zero bytes read or verified. After eviction, restoration preserved verification but required reading 3,604,480 bytes.

The [two-worker experiment](teams.json) recorded grants of 6 + 6 threads and then 12 for the remaining worker. The two outputs matched their independent controls. Concurrent elapsed times were 48.48 s and 13.22 s. Sequential controls on those already active workers took 16.82 s and 1.58 s. The runs have different residency and contention, and demonstrate progress without establishing acceleration.

### Protocol and comparison evidence

The [structured agent](answer-trial.json) returned the requested JSON integer 5 after 40.84 s and reused the verified result in another 66 ms. [Two streaming clients](stream-sharing.json) shared one computation and received 18 after 36.08 s to first visible output and 42.10 s to completion. In a [three-connection test](concurrent.json), two clients both received 7 while a third request remained active. The driver cancelled the outstanding test request and verified that the service drained. Peak sampled proportional memory was 9.54 GB. The service recorded 523,037 major faults.

The [Responses tool round trip](protocol-checks.json) took 207.45 s. The first function arguments arrived at 158.69 s. The client measured the UTF-8 length of `café`. After the result was supplied, the service reused 255 positions, evaluated 14 new ones and returned 5. These direct client experiments do not establish interactive performance in either coding harness.

The [continuity comparison](continuity.json) verified 163,840 output words across 156 views on Linux and Chromium. Its digest matches v0.7.42. The bare-metal target was compiled without a hardware timing run. The [historical packed comparison](packed-comparison.json) retains its original source digests. [Three archived source texts](packed-source.json) preserve the inputs that changed after that trial and are never executed by the provider.

# Prism v0.7.42 prerelease

## Reuse on the first change of user input

The Linux worker previously needed to see two prompts diverge before it could preserve their shared recurrent state. It can now save a prefix on the first prompt at a boundary the scheduler has already evaluated. No client configuration, artificial prefix or extra decode split is required.

The [worker change](../native/prefill.patch) considers the batch containing a user turn, or the terminal batch when message spans are unavailable. The earlier positions must already have executed. The worker uses synchronized prefill timing, observed checkpoint costs and current host and cgroup headroom. The first eligible observation measures checkpoint construction. Restoration time becomes available only after a restore. A message boundary proposes a place to save state. The original authority, template, exact token comparison and position checks still govern reuse. Disabling the prompt cache leaves zero branch checkpoints in the test. A prompt that fits in one fresh batch has no preceding cut to preserve.

### Measured scope

The [fixture](../tools/check-prefill.mjs) tokenizes the installed chat template with a system instruction and a function definition. It aligns the **test worker** batch to the user boundary and samples one token. It saves state before the second question arrives, then compares that changed question live, with caching disabled and in a replacement worker. The test does not execute a tool. It compares the top five reported choices and log probabilities. It cannot certify all logits, open-ended answer quality or default OpenCode performance.

| Worker prefill | [v0.7.41](prefill-v0.7.41.json) | [v0.7.42](prefill.json) | Newly evaluated positions, before → after |
| --- | ---: | ---: | ---: |
| Initial input | 35.13 s | 45.82 s | 157 → 157 |
| First changed question | 32.43 s | 3.78 s | 157 → 11 |
| Changed question after restart | 46.61 s | 4.08 s | 157 → 11 |
| Cache disabled | 34.88 s | 32.94 s | 157 → 157 |

The worker reused 146 positions in both changed-question runs. The first input was slower in this sample. These single observations include varying host load. They exclude process startup and slot file transfer. The saved slot grew from 70,187,140 to 136,346,540 bytes. The extra 66,159,400 bytes contain the recurrent checkpoint and its metadata. The [existing divergence test](fork-restart.json) also recovered eight of nine positions after restart.

Run `node tools/check-prefill.mjs` with the built native bundle and installed checkpoint. Compare published observations with `node tools/compare-releases.mjs v0.7.41 v0.7.42`. The earlier control was collected with the v0.7.41 bundle for this release.

## Fresh work and integration

The [48-position probe](verification.json) took 14.90 s on Linux and 31.13 s in Chromium. Generation in a separate eight-token probe reached 1.147 and 0.741 tokens per second respectively. Both probes used the same checkpoint. The Chromium coding probe read 4,093,673,472 local bytes. Chromium tests supply local model files and do not exercise public model discovery.

The [context check](context-comparison.json) matched the reported predictions for 257 positions with two physical layouts. It took 100.48 s with a 256-position microbatch and 93.97 s with 512. Both used the local fixture.

| Linux API observation | Result |
| --- | --- |
| [Service reload](handoff.json) | The first answer took 29.31 s after startup. The follow-up took 12.09 s after a separate 20.08 s startup, reusing 87 positions and evaluating 25. |
| [Structured answer](answer-trial.json) | The arithmetic request returned the verified value 5 in 19.84 s. Replaying its receipt cost an additional 8.94 ms. |
| [Live subscribers](stream-sharing.json) | Chat and Responses shared one fresh 81-position sequence. Both received 18, with first text at 17.60 s. |
| [Concurrent requests](concurrent.json) | Two readers received 7 after 99.82 and 99.80 s to first text under load. The other 121-position request was cancelled. |
| [Function call](protocol-checks.json) | A client measured the UTF-8 byte length of `café`. The complete round trip took 125.90 s and answered 5. The first leg evaluated 229 fresh positions. The return leg reused 255 and evaluated 14. |

A preliminary concurrent run delivered first text in 41.18 s but omitted service accounting. The table uses the repeat with measurement from before client launch through idle. The [observer](../tools/observe-service.py) recorded 85 samples in 108.84 s, 290.41 CPU-seconds and 853,628 major page faults. Sampled peaks reached 9.54 GB of proportional resident memory, 10.65 GB of cgroup charges and 1.26 GB of anonymous charges. These measures overlap. They do not establish a memory bound. Reproduce on a dedicated service with `python3 tools/observe-service.py 1 "$unit" "$port" --concurrent`.

The first [independent activation check](teams.json) could not admit simultaneous execution. The same check later obtained two teams of six workers under the live capacity grant. Their ranked predictions matched isolated evaluation. The two concurrent requests took 45.74 s and 10.62 s. In isolation they took 29.59 s and 6.66 s. Other host demand varied. This demonstrates progress under contention and does not establish faster arithmetic.

The native change does not address the cost of an unfamiliar prompt, reduce the number of distinct matrix products, or establish sustained full-context stability. Full tool-enabled Codex and OpenCode acceptance is outstanding. An earlier protocol check or a short fixture is insufficient evidence for either client.

# Prism v0.7.41 prerelease

## Sharing during prompt evaluation

Chat Completions and Responses can subscribe to one authorized deterministic computation while the worker is still processing the prompt. The provider compares the entire ordered conversation, template, authority and generation controls. Top-level control ordering is immaterial. The order inside instructions, schemas, tools and sampler programs is preserved. Enabled tools or stochastic sampling require independent execution.

The [live test](../tools/check-stream-sharing.mjs) attached a Responses stream after a Chat progress event. The provider may replace an assistant-role progress frame containing no generated content. Once content arrives, new subscribers cannot join. Each client retains its own protocol, cancellation and delivery state.

In [one trial](stream-sharing.json) both clients returned `18` for 31 minus 13. The worker reported 81 new input positions, no cached positions, three generated tokens, one active sequence and no queued requests. Responses delivered visible text 32.75 s after the first submission. Both finished by 34.86 s. The [Console checkpoint](computation-flow.json) binds the code, tests and measurements. Its verification covers dependency consistency.

## Numerical and client observations

The comparison point is [v0.7.40](https://github.com/afflom/vtensor-harness/tree/v0.7.40). Each number represents one trial on a machine with other workloads. The handoff trial overlapped a browser test. Host contention, page residency and workload order varied. These observations do not establish a speedup.

| Measurement | v0.7.40 | v0.7.41 |
| --- | ---: | ---: |
| [Fresh native coding probe](verification.json), 48 positions | 35.34 s | 19.43 s |
| Chromium coding probe, same positions | 49.93 s | 32.17 s |
| [First API answer](handoff.json), 86 fresh positions | 36.31 s | 70.46 s |
| Follow-up after restart, 87 reused and 25 fresh | 27.25 s | 17.58 s |

* The [private worker](worker-restart.json) restored 87 positions. The [recurrent fork](fork-restart.json) restored eight of nine positions. Live, restored and uncached top-five predictions agreed for that branch.
* [Two independent activations](teams.json) returned identical numerical outputs to isolation. They took 38.00 s and 9.47 s together versus 31.29 s and 2.84 s separately. They still perform separate contractions.
* [Two concurrent readers](concurrent.json) each received `7` after about 43 s to first text. A different 121-position request was cancelled. The sampler covered only part of the run. Its memory peaks are lower bounds.
* [The agent](answer-trial.json) verified `{"n":5}` after 30.68 s. Replaying the exact receipt took an additional 40.18 ms. The replay bypasses numerical evaluation and says nothing about new inputs.
* [Chromium](context-comparison.json) matched predictions across a 257-position boundary with both physical layouts. The probes use a controlled local checkpoint fixture. This does not establish full-context stability or delivery through public model discovery.

The [client function call](protocol-checks.json) returned the UTF-8 byte length of `café` correctly. The complete round trip took 120.59 s. This check covers a single client-side function.

### Deployed browser and full clients

On the preceding [v0.7.40 deployment](https://github.com/afflom/vtensor-harness/releases/tag/v0.7.40), normal Pages model discovery produced correct square and cube expressions. The first visible answers took 213.18 s and 28.46 s. OpenCode returned no visible answer in nearly eleven minutes, and Codex required an unsupported hosted tool. Full tool-enabled client acceptance and sustained reasoning remain open.

# Prism v0.7.40 prerelease

## Scope and comparison

The [v0.7.39 release](https://github.com/afflom/vtensor-harness/tree/v0.7.39) is the comparison point. The host ran other workloads during these checks, including a long OpenCode request. These are individual observations. They cannot establish an end-to-end speedup.

| API trial | v0.7.39 | v0.7.40 |
| --- | ---: | ---: |
| Fresh answer, 86 input positions | 42.40 s | 36.31 s |
| Follow-up, 87 cached and 25 fresh | 22.08 s | 27.25 s |
| Time to start the replacement service | 43.99 s | 47.81 s |

The [API handoff](handoff.json) and [separate numerical worker](worker-restart.json) agree on the answers `4` and `3` for the list length and distinct element count. Startup includes checkpoint verification and is separate from inference. The provider binds the conversation to the original authority, model, template, ordered messages and tools. A restored candidate still has to match the worker's exact token prefix.

## Divergence after process replacement

[The fork trial](fork-restart.json) establishes an eight-position common prefix from two divergent requests. It saves the live worker, evaluates a third branch, destroys the worker and repeats the third branch after restore. It also evaluates the same branch without using the cache. The complete ranked top-five score records agree in all three runs. This is a one-token numerical fixture. It cannot establish the quality of a conversation.

| Execution | Cached positions | New positions | Prompt time |
| --- | ---: | ---: | ---: |
| Live branch | 8 | 1 | 8.105 s |
| Restored branch | 8 | 1 | 10.376 s |
| Fresh control | 0 | 9 | 12.220 s |

The file used 132,550,044 bytes, of which 66,159,400 held the recurrent branch. The worker reported 1,223 ms for restoring the file. These times exclude worker startup and full model verification. Run `node tools/check-fork-restart.mjs` after building the package and installing the checkpoint.

## Concurrent service and client results

[Two independent numerical requests](teams.json) took 21.36 s and 5.74 s together, versus 12.15 s and 2.61 s in isolation. All scores matched. During overlap the provider granted each evaluation six of the host's twelve threads. Each still executed its own contractions.

[Three HTTP clients](concurrent.json) used an isolated systemd service on this host. Two equivalent deterministic readers shared a calculation while a different 121-position request remained active. Both received `7` with distinct response IDs, after 56.0 s to first text and 59.7 s to completion. The driver then cancelled the longer request and observed idle. Peak aggregate proportional resident memory was 4,768,528,384 bytes. The service incurred 783,669 major faults. This demonstrates concurrent ownership and cancellation. The latency remains impractical for interactive use.

The [installed Responses API](protocol-checks.json) completed a real function call in 175.70 s. The [client](../tools/check-responses.mjs) verified the requested function and its argument, computed the UTF-8 length of `café` and returned the result under the original call ID. The continuation reused 255 positions and processed 14 more. The verified answer `5` appeared after 9.57 s on this second turn. The earlier trial remains in the [v0.7.39 record](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/protocol-checks.json).

The full Codex CLI requested hosted web search. Its WebSocket request received HTTP-style status 400 with an explicit unsupported tool error after about six seconds including client startup. No shell tool ran. OpenCode initially had 8,734 positions outstanding. Its retried request on the preceding candidate still reported zero of 8,728 positions after 22 minutes. The restart to install this build interrupted it. No completed OpenCode answer was observed during this test. A schema witness validates a proposed call or structured result only. It does not verify external effects or open-ended answers.

## Deployed baseline

A fresh Chromium profile downloaded both model files through the v0.7.39 Pages UI. The first run displayed a correct Python square expression, then the test failed to read the context panel. A second run used that browser's own cache. Its first answer text appeared after 87.18 s. The visible result `x ** 2` finished after 114.55 s. The UI reported 77 prompt tokens, 10 generated tokens and 87 positions in use. The second run was interrupted before the follow-up could be verified. These measurements exclude download and startup. The [browser check](../tools/check-chat.mjs) now observes the answer separately from reasoning and reads the exact numerator in the context dialog.

## Matched input and output comparison

| Observation | v0.7.39 | v0.7.40 |
| --- | ---: | ---: |
| Linux pipeline to settled answer (s) | 97.04 | 25.85 |
| Linux coding (48 input, 1 output) (s) | 29.16 | 35.34 |
| Chromium coding (48 input, 1 output) (s) | 98.84 | 49.93 |
| Chromium coding local reads (bytes) | 4107943936 | 4114751488 |
| Chromium coding repeat reads across requests (bytes) | 395370496 | 402178048 |
| Linux generation, 8 tokens (tokens/s) | 0.429 | 0.338 |
| Chromium generation, 8 tokens (tokens/s) | 0.186 | 0.129 |

Single runs on a shared host. Inputs had no cached prompt positions. Host load, resident weights and previous requests can differ. Chromium used local checkpoint files. Timings do not establish a speedup or regression.

Reproduce with `node tools/compare-releases.mjs v0.7.39 v0.7.40`. The [original numerical baseline](dot-native.json) and the [current trajectory](trunk-native.json) keep their distinct provider identities. Their input positions, selected tokens and scores agree.

## Historical v0.7.39 prerelease

## Sharing numerical threads across ready sequences

The [packaged worker trial](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/teams.json) submitted a 48-position coding prompt and an independent single-position input together. Both used fresh evaluation with prompt caching disabled. Each request was then evaluated separately on the same runtime. Each output address covers the content and all five reported alternatives per generated position. The addresses matched for each pair.

| Input positions | Generated positions | Concurrent elapsed | Isolated elapsed |
| ---: | ---: | ---: | ---: |
| 48 | 5 | 42.70 s | 51.71 s |
| 1 | 2 | 8.41 s | 4.91 s |

The primary worker had 12 numerical threads during startup of the second sequence. Each received six during overlap. The longer request regained all 12 after the short request. The longest reduction acknowledgement took 979 ms. Expansion took 0.59 ms. The timing includes acquisition through the last response byte and excludes lease cleanup. Other work ran on the host and the isolated pass followed the concurrent pass. Both ran with reusable immutable operands. This trial demonstrates concurrent progress and score agreement. It does not demonstrate higher throughput or a reduction in weight traversals across workers.

Repeat with `node tools/check-teams.mjs` in a built checkout with the verified checkpoint, runtime archive and enough provider capacity to admit both graphs. The driver refuses a serial run. Its limits on output length and number of scores specify only the comparison fixtures.

## Service and protocol checks

During qualification an earlier build stranded a cancelled graph in `Draining` even though both private request gauges were zero. The revised [native queue](../native/idle.patch) defers the controller’s reclamation task until the worker has joined the graph and released its slot. The [controller](../src/host/llama-server.mjs) checks both counts on the reply. It no longer relies on diagnostic line delivery. The [cancellation driver](../tools/check-cancellation.mjs) now exercises that same path, including a second admission. Two cancelled 2,048-position batches released in 0.92 and 1.38 seconds in the packaged test.

The [installed service check](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/concurrent.json) started a 121-position Chat request, then attached two authorized clients to one identical deterministic Responses demand. Each received `7` with a separate response ID. All 72 input positions were fresh. They shared the live evaluation before output, with no stored answer replay. First text arrived after 57.51 seconds and both completed by 61.78 seconds. The long request was still in prefill. After cancellation the service returned to `Ready` with no remaining leases. Concurrent browser and reference tests affected these timings.

The [service observer](../tools/observe-service.py) recorded 282.06 CPU-seconds over 64.30 elapsed seconds and 684,658 major page faults. The 56 samples peaked at 4.23 GB of proportional resident memory, 3.42 GB charged to the cgroup and 0.69 GB of anonymous charges. These measures overlap. Sampling can miss transient peaks. File-backed weights may be charged outside the service. Faults alone do not establish the number of physical bytes read. Use `node tools/check-concurrent.mjs http://127.0.0.1:8080` on an idle service and run `python3 tools/observe-service.py 1` during execution.

Tool-enabled OpenCode and Codex use the same provider. The OpenCode generator preserves the complete function inventory with approval required. Codex’s catalog exposes the unified shell and the generated profile inherits the client’s tool settings. The full OpenCode request used 8,891 positions. At the time of this report it had not produced an answer. An unmodified Codex client sent a WebSocket request with `stream: true` and included a hosted `web_search` tool. This release refuses that WebSocket shape and does not implement hosted web search. The client timed out on WebSocket and received a tool validation error over HTTP. A tool-enabled Codex round trip has not passed. Results from reduced configurations in historical trials do not count toward full-client acceptance.

The [upstream burst](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/concurrent-protocol.json) ran 17 cases together on a dedicated loopback listener. See `queueBurst` for this release. `teamBurst` records the earlier build that stalled during the separate installed cancellation case. Thirteen passed, including all seven WebSocket cases. The text model refused image input. System prompt, tool calling and multi-turn HTTP requests timed out after approximately 304 seconds each. The last WebSocket recovery completed after 520.39 seconds. No workspace exhaustion was logged. v0.7.38 passed 14 of the 17 cases. The runs carried different concurrent loads, including browser tests and a separate OpenCode session during this run. These results leave an unresolved cost in heavy concurrency.

The native worker reserves its entire graph quote against available memory and estimates private demand for another worker from the primary's live anonymous and swapped pages. Its live footprint can include pages already committed to the graph. With no attribution to prove how much of that quote has materialized, admission can be overly conservative. The scheduler currently splits numerical threads evenly among admitted workers. It does not preempt a lone sequence if a second graph cannot fit.

## Inference checks

[Restarting the native worker](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/worker-restart.json) restored all 87 saved positions and evaluated 25 fresh positions. Independent services and browser trials were active during qualification. The GGML base library changed its build ID and embedded source revision. The [rebuilt library](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/queue-dot.json) and [pinned reference](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/dot-profile.json) preserve separate byte identities. Their five-position encoded and round-trip traces matched exactly. This is evidence for those samples only. Run `bash tools/check-dot.sh "$WLLAMA"` against the current build. Pass the directory containing the pinned reference libraries as a second argument to reproduce the older arithmetic contract. Compare both `encoded` and `roundtrip` in full.

The [coding comparison](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/verification.json) measured 29.16 seconds on Linux and 98.84 seconds in Chromium for one token after 48 fresh positions. The eight-token trial with one fresh input position reported generation at 0.429 tokens/s and 0.186 tokens/s respectively, excluding prefill. Chromium reported 4,107,955,888 source bytes and 488,005,632 avoided source bytes from executable ranks for the coding prompt. [The context check](https://github.com/afflom/vtensor-harness/blob/v0.7.39/prism/context-comparison.json) compared 257 fresh positions across two initial allocations and preserved the ranked result. The browser checks used local shards. They do not test public model discovery or long-duration reasoning.

## Historical v0.7.38 prerelease

## Admission under concurrent demand

The v0.7.37 burst exposed a gap between a positive workspace grant and an executable one. The native provider now asks the graph allocator to quote one causal position before sizing the full physical batch. Each additional worker has to fit that minimum after current private pages and outstanding graph commitments are accounted for. An unresolved request stays in the queue. The provider revisits admission at prompt progress and release boundaries. This does not cap the logical context.

The [upstream burst results](concurrent-protocol.json) cover the same 17 templates on a dedicated listener. Each run extended the upstream test deadline and used an unmodified client transport. Timing and available memory varied under load.

| Observation | v0.7.37 | v0.7.38 |
| --- | ---: | ---: |
| Cases passing concurrently | 10 | 14 |
| WebSocket cases passing | 3 / 7 | 7 / 7 |
| Workspace exhaustion messages during startup | 10 | 0 |
| HTTP client timeouts | 0 | 2 |

Both packages refused image input. On v0.7.38 the tool and multi-turn HTTP cases timed out after 304 seconds. The last WebSocket case passed after 437 seconds. Run independently on the same build, tool calling passed in 188.66 seconds and multi-turn passed in 158.05 seconds. This leaves two concurrent timeouts and one unsupported modality. The admission fix prevents a known startup failure. It does not guarantee immediate capacity or interactive latency. Repeat with `PROTOCOL_BURST=1 bun tools/check-protocol.mjs "$UPSTREAM" http://127.0.0.1:18089 "$TEST_DEADLINE_MS"` while a dedicated listener is running. Run the same command without the environment variable and append `multi-turn tool-calling` for isolated checks.

The [installed three-connection check](concurrent-protocol.json) admitted the 121-position Chat sequence and a shared deterministic evaluation for two additional clients. Each received the digit `7` with a separate response ID, 72 fresh input positions and no response replay. First text arrived after 55.62 seconds and both answers completed after 59.64 seconds. The original sequence had processed its 121 input positions and remained active until the driver cancelled it. These measurements were taken on the installed Linux service during other tests.

The [coding comparison](https://github.com/afflom/vtensor-harness/blob/v0.7.38/prism/verification.json) measured 25.51 seconds on Linux and 94.43 seconds in Chromium to return one token after 48 fresh positions. Ranked scores matched. The eight-token sample including one input position averaged 0.469 tokens/s on Linux and 0.351 tokens/s in Chromium. The browser reported 4,123,983,872 source bytes and 518,078,464 avoided source bytes from executable ranks on the coding prompt. The browser comparison used supplied local shards. Verifying the deployed files does not verify discovery, download or a completed conversation through the public site.

## Historical v0.7.37 prerelease

## Three connections on one Linux provider

The [overlap trial](https://github.com/afflom/vtensor-harness/blob/v0.7.37/prism/concurrent.json) started a 121-position Chat task. During its prefill, two clients under the same authority submitted identical deterministic Responses requests. The provider admitted two sequences and delivered the digit `7` with distinct response IDs to both short clients. Their input had 72 fresh positions and zero cached positions. They joined the same live computation before output. The first visible text took 166.28 and 166.29 seconds, with completion at 170.64 seconds. A separate service was evaluating a large Codex request on this host.

At delivery, the long task had finished prefill and was still active. The driver then cancelled that test task and checked that the provider drained. The trial establishes overlapping execution and independent delivery. It does not establish a latency improvement over sequential execution. Each process maps the same verified immutable checkpoint. Separate workers still run their own matrix contractions, prepare private coefficient representations and retain separate causal states. No cross-process SIMD traversal saving was measured.

Repeat on a dedicated listener with `node tools/check-concurrent.mjs http://127.0.0.1:18089` after launching `./prism --port 18089`. The [scheduler tests](../test/sequences.test.mjs) cover distinct authorization, cancellation of either reader, startup failure, reservation accounting, and the exclusion of stochastic and tool-bearing requests from live sharing.

## Installed service with OpenCode

The installed v0.7.37 service handled an OpenCode CLI conversation in a temporary XDG environment using the configuration printed by `node tools/opencode.mjs`. The agent denied tool execution. The locally installed interactive profile had different tool permissions and sent 8,905 input positions on the initial trial. That trial was cancelled. No GUI outcome was measured.

| Request | Input | Cached | Fresh | Wall time | Result |
| --- | ---: | ---: | ---: | ---: | --- |
| Map `x => x + 2` over `[3,5,8]` | 344 | 0 | 344 | 423 s | Correct values, failed JSON-only format by adding prose |
| Double the previous result in the same session | 432 | 407 | 25 | 47 s | `[10,14,20]` |

While the first turn was running, two identical deterministic Responses clients asked for the length of `[3,5,8]`. Both received `3` with distinct IDs. The listener reported one additional active sequence, 80 input positions, zero cached positions and no queued demands. First visible text took 112.26 seconds and both clients completed in 121.37 seconds. The OpenCode sequence was still active. Timings include contention with release tests. These runs demonstrate progress during a long turn, with substantial latency remaining.

## Shared execution across distinct activation vectors

The [addressed contraction](../prism/products/concurrent.rs) takes an admitted IQ3 weight view and independently borrowed Q8 vectors and destinations. It prepares each block once, applies each input's own codes and scale, and folds the terms in row order. The caller supplies the ready set, storage and routing. Run `node tools/measure-concurrent.mjs 1 2 3` with the verified model files and Rust to repeat the [three-route experiment](concurrent-products.json).

The first gate and up projections from the last three complete recorded selections required 48 matrix uses at 42 unique addresses. The experiment used distinct synthetic activations. All 24,576 output words agreed bit for bit with separate reductions. Logical weight traversal fell from 21,626,880 to 18,923,520 bytes. Individual traversal took 115.16 ms and grouped traversal took 86.86 ms including 0.018 ms of grouping. This single sample ran under contention, with the individual case first. It excludes checkpoint reads, authentication, interprocess communication and activation encoding. The native service does not yet exchange intermediate activation views between workers.

## Fresh input and causal reuse

The [coding fixture](verification.json) evaluated 48 fresh positions and returned one token in 50.58 seconds on Linux and 187.29 seconds in Chromium. Ranked scores matched. The 8-token control averaged 0.227 and 0.113 tokens per second including the single input position. Chromium reported 4,128,202,752 local bytes and 1,104 rank hits avoiding 467,386,368 source bytes on the coding prompt. These are reader counters. Both hosts competed with other jobs. The browser fixture supplied checkpoint files directly. The [restart trial](handoff.json) reused 87 positions after replacement and evaluated 25 new positions.

## Historical v0.7.36 prerelease

### Native harness integration

The [protocol report](protocol-checks.json) records 15 passes from 17 simultaneous [upstream Open Responses cases](https://github.com/openresponses/openresponses/tree/dce9ddb91921427c2ba06901c7dfaf0cc7056799). The first candidate exposed one full-context worker to all clients. The suite's per-case deadline was extended to observe the queue. The multi-turn HTTP client timed out after 304 seconds. The same case completed in 149.96 seconds on the final worker when run separately. The image case received HTTP 400 because this package admits text only. These runs do not establish full compliance.

A direct Codex request carried 2,407 fresh input positions. The initial client timed out after five minutes without an SSE event. The final worker forwards idle observations during prefill as in-progress events. These events are distinct from model output. A direct `codex exec -p prism` run with the local provider, explicit reasoning effort `none`, a private workspace and the test catalog returned `x ** 3` for the cube of x in Python. The client reported zero cached input tokens and five output tokens. The turn took about 47 minutes under competing load. This was an end-to-end measurement, with no first-text timestamp. Linux recorded a worker high-water RSS of 5,914,431,488 bytes and 17,109,372,928 bytes read by the worker through the last sample before completion. These process counters include mapped pages and exclude other processes. The 2,048-position prefill batch completed about 36 minutes into the request.

The native [tool round trip](../tools/check-responses.mjs) asked for the UTF-8 byte length of `café`. The client received the first function argument after 335.87 seconds and executed the named tool. Prism resolved the tool result through `previous_response_id`, reused 255 positions and evaluated 14 new ones. The first visible answer, `5`, arrived 27.56 seconds into that continuation. Both turns together took 425.50 seconds under concurrent load. This used causal state, with no response replay.

The [divergent prompt test](../tools/check-branches.mjs) measured a new question after two other branches. With 61 positions restored and 16 fresh, it took 19.58 seconds. The same question with all 77 positions evaluated took 97.29 seconds. The top score digest and visible digit agreed. This is a single comparison under contention. It does not measure a full completion or answer replay.

Use Bun with an upstream checkout and its Zod dependency installed to repeat the cases. Supply an explicit test deadline in milliseconds when comparing slow hosts. The driver runs cases separately unless the test environment sets `PROTOCOL_BURST=1`.

```sh
bun tools/check-protocol.mjs "$UPSTREAM" http://127.0.0.1:8080 "$TEST_DEADLINE_MS"
node tools/check-responses.mjs
node tools/check-branches.mjs http://127.0.0.1:8080
python3 tools/observe-service.py 30
```

## Cost of satisfying a request

The [replay microbenchmark](../tools/profile-protocol.mjs) parsed a captured 3,472-byte, ten-frame weather tool stream without running inference. The first validator preparation took 157.23 ms. In the second immediate sample, preparation took 0.19 ms, parsing 0.07 ms, event conversion and serialization 0.24 ms, grant accounting 2.89 ms and local OpenTelemetry calls 0.86 ms. The run used a compatible function schema, no network exporter and one process. The warm measurement excludes model execution and client latency. The CLI takes the captured Chat SSE stream and equivalent Responses input JSON as its two file arguments.

On the [release fixture](verification.json), both hosts produced the same ranked score trace. The prompt contained 48 uncached positions. The new build took 53.52 seconds on Linux and 137.60 seconds in Chromium to return one token. An eight-token sample measured 0.297 and 0.127 tokens/s respectively. Earlier v0.7.35 samples took 18.00 and 48.43 seconds, with rates of 0.786 and 0.372 tokens/s. Multiple inference and verification jobs competed on this machine. The samples show a slowdown under those conditions. They do not isolate a change in kernel performance.

Chromium reported 4,124,794,880 local source bytes, including 412,221,440 repeated across requests. The 1,191 retained rank hits avoided 503,930,880 source bytes. The pool peaked at 1,326,958,600 bytes within a 1,373,257,644-byte grant. The [lifetime report](lifetime.json) describes the remaining allocations. The browser probe uses supplied checkpoint shards. It does not validate download, discovery or a full-context session on GitHub Pages.

The [packaged restart test](handoff.json) saved 87 positions in 68,391,500 bytes. The next request reused all 87, evaluated 25 new positions and returned the same answer and top-score digest as the [independent worker replay](worker-restart.json). First and second responses took 50.69 and 28.97 seconds after startup. In the separate [JSON trial](answer-trial.json), the first task took 90.23 seconds. A different task ID with identical input consumed a settled answer about 152 ms later. That second measurement represents exact replay.

## Previous v0.7.35 prerelease


## Application identity

The Pages title and installed web app name are **Prism**. The Linux executable, service and API alias use `prism`. The [application](harness-model.json) binds that identity separately from the [model manifest](qwen.json). Historical measurements retain the identifiers under which they ran.

## Continuation after restart

The [standalone package trial](handoff.json) received `4` for the length of `[4,4,6,9]`. The response took 34.26 seconds after the first API became ready. A graceful reload saved 87 positions in 68,391,500 bytes. The replacement took 23.61 seconds to start. It restored the prefix and answered `3` for the length after conversion to a set in 19.94 seconds, including 25 newly evaluated positions. The top-score digest matched the [uninterrupted worker](worker-restart.json). Each process used the same release and a temporary user runtime directory.

The [separate Qwen graph](restart.json) restored 214 extents containing 66,322,388 bytes with zero weight reads and zero projections during restoration. It reproduced two subsequent causal keys and full vocabulary score digests. Read, verification and reconstruction took 1.11 seconds. Startup and source authentication for that process took 83.17 seconds. The [restart report](restart.md) explains the distinct representations, authorization and limitations.

## Structured output through the packaged binary

The [isolated API and agent run](answer-trial.json) requested a JSON object containing the result of adding two and three. The first submission evaluated 49 fresh positions and generated seven tokens. The agent received `{"n": 5}` in 37.12 seconds from starting the request pipeline. It checked JSON-object fulfillment. The test independently checked the numerical answer. The second request, with a different task ID, returned the same verified receipt about 276 ms later with zero additional prefill or generation. Other verification jobs ran concurrently on this host.

Run `node tools/check-fulfillment.mjs .local/prism` to reproduce the test. It starts and stops a separate loopback process.

## Graph-derived capability trial

The [isolated OpenCode run](opencode-runtime.json) used the admission build with model identity `d29ee4cd…`, before the separate answer-settlement guest. The installed CLI returned `[5,7,10]`, then `[10,14,20]` in the same conversation. It evaluated all 347 positions on the first turn. The second reused 355 of 380 positions. No auxiliary request was observed.

Visible output took 369.95 s and 77.64 s respectively. During this run a separate large request occupied the installed service and the WASM build was running. These are wall-clock observations under contention. They demonstrate correct answers and reuse, while interactive latency remains unresolved.

## OpenCode with the earlier sealed Linux API

The [standalone CLI test](../tools/check-opencode.mjs) used the installed OpenCode CLI, a fresh workspace and configuration from [the provider generator](../tools/opencode.mjs). Only the port changed. Each conversation started a new candidate API, with no shared session or KV state between conversations. A temporary loopback OpenTelemetry collector recorded request sizes and cache use. Timings start after the API is ready. The CLI timer ends when OpenCode emits its first nonempty text event. The API can start sending text earlier.

| OpenCode conversation | First text | Follow-up text | First-turn prompt work | Follow-up reuse |
| --- | ---: | ---: | --- | ---: |
| [Untitled](opencode.json) | 325.59 s | 22.25 s | 576 and 342 positions | 350 of 375 |
| [Titled](opencode-titled.json) | 127.54 s | 26.14 s | 344 positions | 359 of 384 |

Both conversations returned the values `[5,7,10]`, then `[10,14,20]` in the same session. The titled first answer used a Markdown code fence and **failed the JSON-only instruction**. The raw outputs are preserved. The [assessment](../tools/opencode-report.mjs) reports formatting separately. The untitled trial also exposed an incorrect assumption in the first test driver that two turns imply two API calls. Three spans were recorded. Both cold requests had zero cached tokens. Supplying a title removed the extra call in this comparison. Each follow-up evaluated only 25 new input positions.

These are two actual CLI sessions on a shared host. They do not measure the desktop GUI or establish a typical speedup. The provider still took 109.70 seconds to send first text on the titled request. Reuse accelerates a continuation but cannot explain away this cold cost.

Run the following with the local checkpoint, built executable and installed CLI. The test leaves existing OpenCode settings and the systemd service alone.

```sh
node tools/check-opencode.mjs .local/prism
node tools/check-opencode.mjs .local/prism "JavaScript map"
```

## Complete Muse text path from v0.7.24

The numerical comparison below is retained from the prior release. This revision reran the single-layer Muse comparison and reduced restart tests.

[The full comparison](muse/README.md#recorded-run) used all twelve pinned shards. The 52-layer graph matched all 33,661,635 recorded words across three positions, including the causal successors and vocabulary scores. Across all three positions, placement took 70.42 seconds compared with 710.13 in v0.7.23. Total evaluation time was 556.42 seconds compared with 1410.57 previously. The numerical receipts are identical. These are single observations on a shared host. Loading, source authentication and reference generation are excluded. This path remains experimental.

## Complete Qwen text path

The [five-position trial](trunk.md) used the original checkpoint. It started with tokens `248045, 8678, 198` from the coding prompt and fed two greedy predictions back into the graph. Across all 40 main layers, 875 observations covering 85,344,555 words matched the independent coefficient reference. These include every vocabulary logit. The comparison exercises a completed index pool and the subsequent unfinished tail. A reduced fixture separately checks ranking after the permitted number of complete pools is exceeded.

The [cumulative operand counters](trunk-residency.json) recorded 11,253,872,160 requested bytes. Resident views supplied 8,225,826,816 bytes (73.1%). Of the 3,028,045,344 newly read bytes, 3,021,234,176 went directly into admitted WASM matrix storage. No matrix bytes were staged through a second heap buffer. Constants and decoded row lookups still incur their own reads. These figures exclude source authentication, activation movement and state storage.

The observed five evaluations took 174.65 seconds in total, including per-position verification against files produced by the separate oracle. Other work ran concurrently. This does not measure user-visible response time. The [packaged runtime](trunk-native.json) agreed on the first four greedy choices for identical prefixes. At the fifth position it selected token 25 while the ordered WASM and C++ evaluations selected 198. A [controlled change](trunk.md#isolating-the-numerical-difference) to encoded CPU dot products recovered all five native choices. Rounding the inputs alone preserved the original choices. Differences in reported log probabilities remain.

The [encoded execution](encoded-residency.json) matched its reference at all 875 observations, including continuation and readout. Reusing 955 of 4,575 activation encodings avoided 3,482,880 bytes of preparation writes. It took 23.14 seconds for the five positions. The encoded provider had 11,894,886,400 bytes of capacity versus 4,292,078,415 for ordered WASM. These trials differ in arithmetic, host load and grant. Both encoded evaluations use the same GGML row kernels. Neither timing establishes a speedup in the deployed chat or API.

## Continuous graph trial

The [independent decoder check](decoder.md) compared 5,177,570 words from five consecutive hidden activations per checkpoint. All 585 observations matched. The [operand counters](decoder-residency.json) record bytes requested from authenticated, in-memory weights. They exclude loading the original checkpoint, working memory and output traffic.

| Layer | Requests | Reads | Resident hits | Encoded bytes read | Encoded bytes reused |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen recurrent, routed | 210 | 123 | 87 | 80,917,248 | 141,192,192 |
| Muse dense | 60 | 12 | 48 | 967,888,896 | 3,871,555,584 |

These decisions depend on the host grant. A separate development experiment restricted Muse to the encoded layer size. It initially read all 60 operands. With upcoming demand disclosed it read 21 and served 39 from residency. The smaller grant left no headroom for decoded scales or intermediate buffers. The table reports the final clean build with available memory bounded by the WASM address space.

## Browser placement diagnostic

An uncached 87-position request on commit `5c4d202` stopped at `Unaligned executable extent`. The updated planner accounts for alignment and pinned gaps before granting a representation. Its preparation decision uses observed costs, including competition with transported weights. The placement tests enumerate all 6,561 combinations of free, pinned and reclaimable bytes across two words.

The [diagnostic comparison](lease-trial.json) used a local checkpoint with two experimental workers before sealing the application. Both produced the same 21-token Python expression. Direct execution took 226.95 s to first text and 359.77 s to finish. The aligned, priced worker took 203.49 s and 342.57 s. It declined 13,733 of 13,836 offers, recorded 103 publications and 734 hits, and left no incomplete publication. Repeat reads increased by 31,293,440 bytes. Generation changed from 0.140 to 0.138 tokens/s. A single observation per worker on a shared host cannot establish an improvement.

## Routed transformation in the packaged runtime

The [cross-host trial](verification.json) used application `cca17fb5…` and Chromium WASM `b3065735…`. The [worker receipt](worker.json) binds the JavaScript inside the staged bundle. Both hosts agreed on all returned scores for the continuation and coding prompt. These tests used local checkpoint files in headless Chromium. They do not test public discovery, OpenCode GUI streaming or an embedded target.

| Operation | Linux | Chromium | Browser publications | Browser prepared hits |
| --- | ---: | ---: | ---: | ---: |
| One-position prompt, eight generated tokens | 7.70 s | 13.64 s | 1,919 | 5,012 |
| 48-position coding prompt, one generated token | 17.24 s | 35.46 s | 14 | 1,334 |

The continuation consumed 2,874,081,280 signed-view bytes in place of 2,109,472,768 encoded operand bytes. It also read 851,230,720 bytes from local storage. These counters measure distinct events. The provider published 1,919 of 2,281 priced offers with no incomplete publication.

For the coding prompt the pool reported a peak of 1,324,886,304 bytes and a grant of 1,373,257,680 bytes. The native provider reported 1,693 hits from 11,067 references and 449 prompt publications. Chromium read 4,131,274,752 bytes locally, including 418,701,312 repeat bytes across requests. First encounters accounted for 3,712,573,440 bytes. These trials used the production Qwen runtime on a shared host. The separate graph executor did not serve these requests.

## Previous settlement build

The comparison in commit `100e410` used application `25d7c594…` and Chromium worker `7079da5a…`. Both runs evaluated all 48 input positions and selected one token with identical top scores. This tests fresh activations after shorter requests. It does not measure time to a complete coding answer.

| Observation | Linux | Chromium |
| --- | ---: | ---: |
| Request duration | 38.95 s | 57.09 s |
| Recorded representation payload peak | 1,132,770,512 bytes | 1,366,153,136 bytes |
| Corresponding grant | 3,262,271,488 bytes | 1,373,321,288 bytes |

The Linux figures refer to the projection provider and the Chromium figures to the residency pool. Neither measures process RSS. The final Linux projection record accounts for 11,067 references, including 1,354 hits, 150 preparations and 9,563 indexed evaluations. Of 120 projections, 40 consumed a shared plan. The measured graph reported 20.09 s in contraction and 8.90 s in synchronization.

Chromium read 3,896,492,032 bytes locally, including 183,918,592 bytes read again across visits. Local reads recorded 18.32 s, hashing 5.56 s and pool planning 0.139 s. These timers can overlap. Their sum cannot establish the critical path. The machine was concurrently serving a separate large inference request. A speed comparison needs paired measurements under comparable load.

## Executable weight lifetimes

The [trial](continuity.json) extracted 20 matching adjacent gate/up selections for one layer from the recorded route trace. The driver checked 156 distinct leaf digests against the pinned checkpoint (70,287,360 bytes). It grouped their 320 uses by coordinate and supplied a distinct synthetic Q8 activation per selection. The independent row decoder, native AVX2 and Chromium SIMD128 agreed on **163,840 output words**. Withdrawing authorization or changing the quantization basis refused a borrow.

| Measured operation across the trace | Linux | Chromium |
| --- | ---: | ---: |
| Encoded source on each use | 100.92 ms | 489.80 ms |
| Already prepared, execution alone | 46.61 ms | 141.71 ms |
| Separate preparation plus execution | 188.66 ms | 370.37 ms |
| Publication in the first contraction plus remaining executions | 187.54 ms | 383.71 ms |
| Leaves where publishing during first use beat encoded execution over the observed lifetime | 8 of 156 | 81 of 156 |

A prepared leaf uses 573,440 bytes versus 450,560 encoded. The two coexist during publication. Keeping the executable was valuable on repeat visits. Paying for every leaf upfront regressed total native time. The first-use publication path also cost more than separate preparation in the Chromium trial. The per-leaf comparisons use the complete trace retrospectively. At each repeat the driver separately executed a choice based only on earlier timings and checked its output. Avoided source accesses on this path are logical counts. The controls still consume the original bytes.

These are single-threaded kernel measurements on a shared machine. The driver read, verified and assembled the input once in 1.115 s outside the kernel timings. The trial excludes model discovery, contention between layers, request scheduling and decoding an answer. Each grant lasts through its grouped consumers. This does not prove that every grant would remain resident during chronological inference. The Thumb library cross-compiled. No board execution was measured. The [Prism flow](continuity-flow.json) verifies the declared dependencies. The candidate uses the [online worker](transform.md) and records its own admission outcomes independently.

```sh
bash tools/build-continuity.sh .local/continuity
node tools/measure-continuity.mjs "$WLLAMA" .local/continuity
```

## Browser fixture

The [fresh local comparison](verification.json) passed cancellation and recovery on Linux and checked the same coding distribution, eight-token generation and shorter reuse cases in Chromium. The [context comparison](context-comparison.json) measured 257 uncached positions. Physical batch widths of 256 and 512 agreed on the ordered prediction and top scores. They took 120.00 and 109.37 seconds respectively on the shared host. Both runs reported zero KV reads and writes to backing storage. This tests the first extent transition only. Neither forced eviction of causal state nor a full-context generation was exercised. The [lifetime audit](lifetime.json) leaves peak physical memory unknown.

The [browser trial](representation-comparison.json) uses local immutable checkpoint files. It does not cover the public download path. The [activation-first trial](consequences.json) runs a separately compiled route. Neither is evidence of a completed deployed conversation.

# Live acceptance for v0.7.21

The deployed assets matched the staged application. The installed GitHub binary reported ready. Readiness does not establish interactive latency or an answer in OpenCode.

# Live acceptance for v0.7.20

Public Pages HTML, the service worker, the application chunk and Wasm matched the staged build. This was a deployment check. The [local browser comparison](https://github.com/afflom/vtensor-harness/blob/08559ab/prism/representation-comparison.json) used a supplied checkpoint.

The user service installed the GitHub binary and reported the released graph ready. A fresh OpenCode CLI conversation through the default agent evaluated 268 positions with zero cached. It returned `3` in about 97 seconds for `In Python, what does len({3,3,4,8,13}) return? Reply with only the digit.` The correct answer is `4`. This demonstrates visible output and an incorrect answer. The desktop GUI was not tested.

# Live acceptance for v0.7.19

The [Pages application](https://afflom.github.io/vtensor-harness/) and [Linux prerelease](https://github.com/afflom/vtensor-harness/releases/tag/v0.7.19) were checked against [398a6d2](https://github.com/afflom/vtensor-harness/commit/398a6d2359fcdb64c73cc6d41510a48d88b65ebe). The live HTML, service worker, Prism graph bundle and Wasm matched the published source tree. The installed systemd service picked up the GitHub release. Its binary matched the release SHA-256 and its health endpoint reported the same Prism model identity as the browser build.

## Public chat

The browser profile initially displayed v0.7.18. Using **Update available → Reload** activated v0.7.19. The public application discovered its previously downloaded checkpoint, verified it and reported local execution with a 1,048,576-position context. No substituted files, custom routes or local inference server supplied the chat answers. This test excludes cold download.

| User input | Visible result | Fresh prompt positions | Output positions | Approximate time to completion |
| --- | --- | ---: | ---: | ---: |
| `Python: what does len({2,2,7,9}) return? Digit only.` | `3` | 84 | 2 | 126 s |
| `Now add 11 to the set. Length? Digit only.` | `4` | 26 | 2 | 39 s |

Both turns returned to Send. On the second turn the UI showed 113 used positions, 26 newly processed positions and two generated positions. This implies reuse of 85 positions. The first answer was slow even with the model present locally.

## Installed API

In a fresh conversation with the default OpenCode CLI agent, the v0.7.19 service processed 268 prompt positions with zero cached positions. A visible answer took about 146 seconds. For the question asking the length of the Python set `{3,3,4,8,13}`, the model returned `3`. The correct answer is `4`. A working stream alone does not establish answer quality.

# Live acceptance for v0.7.18

**Incomplete.** A visible answer, a completed stream and cache reuse can be demonstrated. Physical memory remains unbounded by the provider contract. The observed latency still prevents interactive use on this host.

These checks used [the published build](https://github.com/afflom/vtensor-harness/commit/6e91a0dcf42682cb412b16deb3b49a07b6491f01). HTML, service worker, graph bundle and Wasm matched the local artifacts. The installed service matched the [release checksum](https://github.com/afflom/vtensor-harness/releases/tag/v0.7.18). The regression suite checks stored evidence. It does not run live inference by itself.

| Criterion | Evidence | Verdict |
| --- | --- | --- |
| Fresh OpenCode conversation | A new OpenCode 2.0.18 session in the active project used the default agent and model. The saved assistant message identified agent `prism`, provider and model `prism`, finish `stop`. It returned `x**2` after 151.24 s, with 296 input positions, zero cached and six output. | Passed via OpenCode CLI. Desktop GUI rendering unverified. |
| Deployed Pages chat | The existing in-app browser profile initially served v0.6.1. After activating the update the download link showed v0.7.18. Normal discovery found the cached model and verified it. The chat rendered `x**2` and returned to Send. | Passed for a cached installation. Cold download untested. |
| Sustained reasoning | Both hosts returned `35` with reasoning enabled, without an output limit set by the test. See below. | Passed for these requests. Extended stability unproven. |
| Multi-turn reuse | The browser returned `x**3` on the follow-up. Its context gauge showed 109 positions including 21 fresh and six generated, leaving 82 cached. | Passed for the unchanged template. Changing reasoning mode on the third turn yielded zero cached positions. |
| Physical memory bounded by actual provider capacity | The [memory audit](lifetime.md) establishes a gap between logical addresses and live allocations. No finite Linux cgroup memory maximum was present for the service or its non-root ancestors. The browser cannot address the full KV layout in its linear memory. | Failed. No end-to-end bound or bare-metal evidence. |

## Browser run

The chat used the public origin, ordinary model discovery and the UI for every turn. No file substitution or route interception was used. The observed times below are rounded UI counters. Other host processes were active and the second turn overlapped native work. These are user-path observations, unsuitable for ranking the two runtimes.

| Turn | Prefill | Generation | Answer |
| --- | ---: | ---: | --- |
| Python expression for the square of x | 77 positions in 106 s | 6 in 25 s | `x**2` |
| Now the cube of x, same format | 21 in 38 s | 6 in 38 s | `x**3` |
| Reasoning Max, Unlimited | 146 in 158 s | 44 in 123 s | `35` |

The context gauge uses the last response’s `prompt_n + cache_n + predicted_n`. The third turn showed 190 total, so all 146 input positions were evaluated. The reasoning counter appeared stationary at 12 while the host was active. Opening the context gauge showed 40 generated positions. The accessible reasoning header still reported progress after the answer appeared and Send returned. Reasoning was restored to Default.

During the third turn the monitored browser host process reached a high-water RSS of 3,447,020 KiB. This process-wide observation may include unrelated activity and exclude other browser processes. It cannot establish per-tab peaks or identify the cause of any earlier crash. An empty test profile correctly reported a cache miss and stopped. The [staged chat test](chat-execution.json) and numerical comparison use supplied files and are independent of this live observation.

## Repeating the checks

Use a new session with the installed service ready. Run the following without agent or model flags from the configured OpenCode project.

```sh
opencode run --format json --title 'Prism local check' 'Reply with just the Python expression for the square of x.'
```

For the browser, follow the [cache check](lifetime.md#reproduce) with chat statistics enabled. For the third turn select **Reasoning → Max** and use the same prompt as the service probe below. Wait for the answer, the return of Send and the final counters. Restore the prior reasoning setting.

```sh
node tools/check-reasoning.mjs 'In Python what does sum(i*i for i in range(7) if i%2) return? Reply with the integer alone.'
```

The [native sample](reasoning.json) observed 47 nonempty reasoning deltas over 55.1 seconds. Visible text started after 90.25 s and the stream ended at 92.13 s. The service cgroup peak rose to 9,883,910,144 bytes with no OOM events. This includes charged file cache. `minHeadroom` is the smallest observed host MemAvailable or remaining ancestor memory allowance at stream frames. It is a sample, not a reservation. The probe records no reasoning text.

A release should only claim sustained stability after repeated reasoning, growth across multiple KV boundaries, cancellation, restart and unload with measured backing lifetimes, no exhaustion and no unexplained growth in retained state. The browser session reached 190 positions and never crossed the initial 512-cell allocation.
