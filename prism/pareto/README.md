# Browser row selection and workspace ownership

A dictionary can consume time and space even if no worker chooses it for a second tile. The earlier [acquisition experiment](../acquired/README.md) spent 694,620 µs of 724,640 µs of claimant service on lookup. No useful tile after qualification selected that program.

## Evidence and authority

The [compiler](../../tools/pareto/frontier.mjs) pairs measurements only within the same control image, operand coordinates and traversal. It checks the complete input geometry from the [full rows](../strip/rows.json) and the [dispatch contract](../dispatch/binding.json). It keeps both orders of [full leaf](../strip/quotes.json) and [adjacent tile](../acquired/tiles.json) observations. Chronological timings remain separate from the [service trace](../acquired/diagnostic.json).

A program can leave this candidate only when another has strictly lower elapsed time on every paired measurement, needs a subset of its storage dependencies, and the program being removed had no useful execution in the trace. The reference row is always required for numerical verification. A tie, missing evidence, or change in authority cannot establish dominance. Both direct and compact were useful in live execution. Lookup lost to each on all 288 comparisons.

This establishes an experimental specialization for this workload and provider. It makes no universal claim about other JITs, devices, future inputs or independently compiled programs. Every new selection requires fresh verification. The [release decision](selection.json) compares the complete requests with the published browser.

## Preparation, sharing and publication

The compiler projects storage rights from the surviving programs. It removes dead row arguments at both ends of the browser interface. An offer with no consumer reserves no dictionary space. The caller still supplies the original ordered input columns, strides and pitch. The independently linked row check enumerates both codecs and requires the surviving symbols and all result digests. The original [basis check](basis.json) covers the larger numerical family.

A worker acquires shared evidence only after a claimant compares the retained numerical outputs and completes the ordered rank checks. Other workers can use the reference row on independent input during this interval. Neither worker inherits a peer's activation, partial output or causal successor. Observed local tile durations refine each worker's selection. Selection can miss a later improvement in a program that no longer receives work.

The provider's existing [join contract](../joins/README.md) still governs overlapping reads, proof, placement and withdrawal. Each [physical record](selection.json) reconciles visits with reader bytes and resident reuse, issued bytes with joined and withdrawn bytes, and acquired leases with sharing and final release. The number of additional activation columns reports shared operands. Distinct column products still require arithmetic.

## Reproduction

Run `bash tools/pareto/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` with the existing checkpoint and Emscripten toolchain. It reconstructs the published control, links the candidate, runs the numerical and browser checks and stops before packaging on any release regression. Verify archived evidence with `node tools/pareto/verify.mjs prism/pareto`. The [Console receipt](equivalence.json) binds the dependency graph and its decision. The linked and browser tests establish the numerical evidence.

## What changed

**Retain the deployed browser.** Each workload used four fresh Chromium launches per image in mirrored order. The [generation runs](generation.json) began with one input position and generated eight tokens. The [prompt runs](prefill.json) evaluated 48 input positions and generated one token. No timing from an instrumented run determined release eligibility.

| Mean time in seconds | Deployed | Candidate |
| --- | ---: | ---: |
| Generation, inference | 11.862 | 13.507 |
| Generation, whole launch | 20.128 | 21.656 |
| Prompt, inference | 22.611 | 22.790 |
| Prompt, whole launch | 30.956 | 31.346 |

The candidate was faster on three of four adjacent inference pairs for each workload. The first generation pair was 21.984 s versus 14.637 s. Host load varied and the conclusion for generation changes if that pair is removed. All observations count. These samples do not establish an intrinsic slowdown across devices.

* The [linked check](rows.json) covered 96 shapes and 1,622,016 output positions. Both codecs matched the reference bits. The dictionary grant changed from 4,718,592 B to zero. Peak accounted runtime occupancy during fresh prompt execution changed from 2,921,600,368 B to 2,917,958,456 B. These measure different quantities.
* In a separate [diagnostic](diagnostic.json), 960 bindings used 112 shared publications, with 38,825 µs of cumulative admission service. The earlier 724,640 µs measurement came from a different experimental module. The two runs had different useful tile counts. Neither service total measures request latency.
* Mean generation restoration traffic declined from 74,223,616 B to 47,167,488 B. Initial reads remained 1,459,101,696 B. The samples do not isolate how much of the change came from additional space or different rank prices.
* Each fresh prompt read 4,702,642,176 B of first encounters, 40,669,308 B for row proofs and **zero repeated operand bytes**. This measures checkpoint-reader traffic. It cannot establish physical disk traffic or a minimum information requirement for another representation.
* The same 11,067 routed products served 44,952 activation columns, traversing 11,604,590,592 coefficients for 47,135,588,352 multiply-accumulates. Removing a verification alternative left this useful work unchanged.

## What the evidence rules out

Additional retention alone cannot remove a repeat read from this fresh prompt. The control issued 4,295,270,400 B ahead of use. It still recorded 4.06 s of mean transport wait, 6.06 s of hash service and 1.12 s of placement service. The intervals can overlap. Summing them would overstate the opportunity.

The next comparison should follow one disclosed operand from first availability through authenticated placement and its final numerical consumer. The [direct](../direct/README.md) and [independent proof](../leaf-join/README.md) experiments already tested earlier placement. The missing measurement is which outstanding leaf actually delays each numerical consumer. Track the last required completion at each join, including the residency displaced while its span is pinned. Compare schedules by that delay. Prioritizing every early placement can consume credit needed by the blocking leaf. A verified equivalent representation could reduce the bytes that must be read. Overlapping reads with useful work can reduce exposed time even when byte counts stay identical. Preserve the dependency on completed verification before publication and price the complete request in both cases.

## Conversation checks

The [lifecycle](lifecycle.json) shows a one-position prefix hit and one new position on extension. Exact replay read zero additional bytes. The retained prompt reused 611,655,680 B from previous work and did not reverify prior operands. The [withdrawal test](withdraw.json) cancelled queued work and verified the surviving result.

In the separate [streaming check](stream.json) the first text appeared at 37.37 s and completion took 61.44 s. The lambda triples its argument, but the Markdown fences violate the [bare expression request](../fresh-request.json). This is a formatting failure in both versions. The Chromium measurements used the local checkpoint through the test harness. They do not measure public download time or establish a completed conversation through GitHub Pages.
