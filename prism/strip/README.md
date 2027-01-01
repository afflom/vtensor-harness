# Shared coefficient views for browser SIMD128

The [finite contraction](../../prism/obligations/finite.mjs) gives the immutable coefficient ports a group coordinate. Only the activation port varies across columns. The released compact kernels already decode each block once per live strip. In both linked functions the decoded groups occupied a temporary array, followed by a block copy and full vector loads in the column loop.

The [lowering](../../tools/strip/lower.mjs) takes the ordered group domain from the [existing IQ3 proof](../../tools/scaled/lower.mjs). The producer and consumer use the same coordinates. The producer emits a tuple of immutable signed vectors and factors. Every column references those same fields. Each consumer keeps its own integer total, scale and ordered floating point reduction. The group domain is finite by codec definition. The column count still comes from the submitted work. No additional heap representation or change to gate, up and down dependencies is required.

The [linked instruction counts](instructions.json) cover the two compact entry points. Both lose the block copy and full vector loads. Narrow signed activation loads and dictionary accesses remain. Instruction counts cannot measure JIT spills, physical memory traffic or the fraction of live operations assigned to a particular kernel.

## Verification

Run `bash tools/strip/qualify.sh <prepared-Wllama-tree> <empty-scratch-directory>` with the existing toolchain, checkpoint and browser dependencies. The script reconstructs the incumbent, checks its published digest and changes only the arithmetic image. Release packaging requires the existing [request decision](../../tools/joins/promote.mjs) to pass.

The [row oracle](../../tools/strip/rows.mjs) uses authenticated checkpoint leaves, deterministic signed activations and reversed pointer order. It compares the full output byte strings of the linked compact entries against the independent IQ3 entries for every live width through two SIMD strips. It covers 96 cases on three geometries and 1,622,016 output values. Aggregate row times for both passes were 526.44 ms for the control and 498.48 ms for the candidate. This isolated timing gives each tested width equal representation.

The browser trials use identical local checkpoint files and a fresh Chromium launch for each observation. They exclude initial network discovery and download. The comparison checks operand identities, route products, column counts, work, usage, generated token IDs and recorded leading scores. Only the row oracle compares every output. The [lifecycle](lifecycle.json), [stream](stream.json) and [withdrawal](withdraw.json) runs separately check continuation, delivery, cancellation and the surviving consumer.

## Request costs

Each entry is the mean of four launches. Times are seconds. Wall time includes process setup and teardown. Hash and transport service can overlap computation. The [selection record](selection.json) keeps these measurements separate and reports the sensitivity of the means to each pair.

| Workload | Clock | Deployed | Candidate |
| --- | --- | ---: | ---: |
| One position, eight generated | Inference | 13.37 | 14.23 |
| One position, eight generated | Wall | 22.12 | 23.77 |
| 48 positions, one generated | Inference | 24.92 | 50.37 |
| 48 positions, one generated | Wall | 33.83 | 69.29 |

The candidate won the first two [prompt pairs](prefill.json) and lost the last two. During the 112.51 s candidate inference the one-minute host load average rose from 8.83 to 38.18. The next candidate launched under that load. Both runs count. The data reject a rollout under the existing rule, but cannot identify the slowdown caused by the code in isolation. The [selected site](site.json) therefore retains the deployed module.

All eight prompt launches had identical demand. The checkpoint reader supplied 4,702,642,176 bytes for first expert encounters, zero for repeat encounters and 40,669,308 other bytes. The graph requested 47,135,588,352 routed multiply-accumulates over 11,604,590,592 coefficient positions across 11,067 products. The highest recorded provider occupancy was 2,921,600,352 bytes and the transport peak was 3,604,480 bytes. These peaks can overlap and exclude browser and OS overhead. The reader totals say nothing about physical disk cache hits.

For [generation](generation.json), repeated expert reads averaged 62,177,280 bytes on the control and 21,542,912 on the candidate. First-use expert reads remained 1,459,101,696 bytes. A smaller transfer total did not predict a quicker response.

## Cost of the same request after prior work

The [continuity check](../../tools/strip/account.mjs) matches all eight fresh launches against the same uncached prompt later in the candidate lifecycle. The ordered operand digest, usage, recorded scores and routed work match. Prior requests had already visited 990,068,736 of the requested expert bytes. Of these, 599,638,016 were resident and 390,430,720 had to be read again. None of the latter required reauthentication. The decrease in total reader traffic exactly matches the resident contribution, including the compensating changes in proof and other reads.

This identifies two distinct scheduling problems. First-use expert demand still covers 3,712,573,440 bytes after the preceding lifecycle. Its preparation can overlap other work only after those coordinates become known. The 390,430,720 bytes restored after retirement are candidates for comparing retention against displacement costs. There is no evidence that all would fit simultaneously or that retaining them would minimize request time.

## Cost of choosing a row program

The [independent comparison](quotes.json) checks all three admitted encodings against the same result digests. The graph normally supplies storage for the lookup program. The row-only oracle instead [supplies its own span](../../tools/strip/grant.mjs) in a private WASM instance. It derives the 4,718,592-byte extent from the largest admitted projection stride and the model selection count. Both lookup functions must identify the same empty span in the linked module. The test allocates its own pages and leaves the executable untouched. A changed ABI requires a new binding.

For each geometry and live width the first pass measures every program. The measured winner is then priced on the reverse pass. The first pass remains a separate cost. The oracle compares whole checkpoint leaves on one execution lane. Real worker tiles have different sizes and can contend for the dictionary. These times do not measure how often a Chromium worker selects any particular program.

| Image | Direct wins | Lookup wins | Compact wins | First pass, all programs | Selected programs on reverse pass |
| --- | ---: | ---: | ---: | ---: | ---: |
| Deployed | 5 | 0 | 91 | 17,202.74 ms | 205.67 ms |
| Candidate | 1 | 0 | 95 | 17,195.52 ms | 188.58 ms |

On the reverse pass the candidate spent 16,697.37 ms on lookup, 230.71 ms on direct and 188.46 ms on compact across all 96 cases. This is evidence for pricing the act of gathering evidence. The [current tile contract](../../tools/prices/demand.mjs) measures all three ordinary alternatives twice per new worker geometry, followed by rank publication and borrow. A fixed exclusion of lookup would generalize beyond the observed domain. The next test should measure the actual per-geometry calibration cost, count of later uses, and savings on those uses together, with independent correctness obligations for each representation.
