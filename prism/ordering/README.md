# Ordered expert selection and workspace admission

[Linux x86-64 RC 7](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.7) consumes the same ranking law and generated order implementation as the [bare-metal decoder](../../bare-metal/context/system/projections.mjs). The runtime still exposes one model, `prism`. This release does not replace the browser or board executable.

## Resolving a selection

The [compiler](../../native/ordering/lower.mjs) checks the board application identity, relation and complete generated program. The board ranks finite scores. The native implementation specializes its order core to unsigned keys and keeps the upstream Verdant binary32 conversion for signed zeros, masks, infinities and NaNs. Complementing the key preserves priority and leaves the original ordinal as the tie breaker. The build refuses a different program or an unrecognized adapter boundary.

The [host graph](../../native/ordering/host.diff) requests ordered indices directly at each expert and group selection. This depends on the pinned vTensor implementation of TOP_K. A generic unordered top-k implementation would violate the contract. For a row of width n and a requested count k, the [selector](../../native/ordering/prefix.rs) compares an upper bound on heap levels visited against the number of elements in the certified radix passes. The bound includes heap construction, every possible replacement and ordered extraction. It is a structural estimate. It does not predict elapsed time. Wide selections and complete sorts keep the radix implementation.

For eight selected experts out of 256, the indices now occupy 32 bytes per row instead of 1,024. The selected algorithm reserves 64 bytes of vector payload per reusable ranking workspace instead of 3,072. Those figures exclude allocator overhead, stack space, input scores and other graph buffers.

## Physical demand

The initial build twice disconnected a cold client under the existing 2,663,305,216-byte memory limit. A [sample near the refusal](pressure.json) shows 423,976,960 bytes of slack plus clean inactive file cache. The admitted graph minimum was 708,435,968 bytes. Another 1,726,676,992 bytes were active file pages with no writeback or dirty charge.

The [provider change](../../tools/ordering/demand.diff) accounts for outstanding commitments across workers before pricing that minimum. For each constrained cgroup, it bounds clean file pages by the file LRU counters and file bytes excluding shared memory, deducting dirty and writeback pages. It can count active pages only toward a shortfall in required demand. Optional graph width and new peers retain their idle budget. The tightest ancestor, host MemAvailable and outstanding obligations still apply. Reclaimability is a kernel accounting estimate. Eviction may introduce subsequent reads.

The [pressure regression](../../tools/ordering/pressure.mjs) replays the sample and checks nested limits, a one-byte shortfall across two reservations, shared memory, writeback, dirty pages and host exhaustion.

## Measurement

The build compared 6,624 ordered rows with the original ranking operation in both directions. The [GGML test](../../tools/ordering/check.cpp) also checks each returned ordinal against an independent stable sort. The [recorded comparison](ranking.json) runs both backends in ABBA order, with identical inputs and 80 calls per implementation per shape on each team size. These are synthetic graph timings. No prompt text or model weights are in the test.

| Width → selected × rows | RC 6 median, 12 workers | RC 7 median, 12 workers | RC 6 median, 1 worker | RC 7 median, 1 worker |
|---|---:|---:|---:|---:|
| 256 → 8 × 1 | 79.2 µs | 59.7 µs | 81.5 µs | 57.2 µs |
| 256 → 8 × 49 | 349.2 µs | 321.6 µs | 343.2 µs | 325.1 µs |
| 2,048 → 512 × 1 | 131.4 µs | 128.6 µs | 92.5 µs | 117.5 µs |
| 256 → 256 × 1 | 59.6 µs | 63.0 µs | 87.6 µs | 62.0 µs |
| 256 → 1 × 49 | 360.6 µs | 261.4 µs | 442.9 µs | 233.3 µs |

An earlier 12-worker trial overlapped build checks. Its expert selection medians went from 95.4 to 108.5 µs for one row and 530.7 to 697.4 µs for 49 rows. Load and scheduling matter even for unchanged radix cases. The workspace reduction is deterministic. A universal timing gain has not been established.

## Delivery and scope

The [packaged qualification](result.json) under the same memory limit produced the requested JSON after 49 prompt positions and seven generated tokens. From readiness, that took 28.40 s, compared with 25.15 s in the prior release's recorded trial. Exact replay took 34 ms and performed zero additional evaluations. A separate 48-position test took 12.70 s alone and 19.19 s during overlap. The single-position request took 1.49 s alone and 4.56 s during overlap. Both matched the existing reference results. These requests ran under varying host load and do not establish a reduction in total OpenCode latency.

The [continuation check](probe.json) retained nine positions and evaluated one after reopening the provider in 0.70 s. A live continuation took 0.65 s and independent evaluation took 2.74 s. Tokens, text and reported probabilities agreed. The [Console receipt](equivalence.json) binds the release and its evidence. Numerical checks run locally. The [board update](https://github.com/afflom/vtensor-harness/commit/35dab49) changed platform and causal contracts. Regenerating the shared ranking relation with that update reproduced identical native source and identity.

## Reproduction

From this checkout with the native build prerequisites installed, provide the pinned vTensor source through `VTENSOR_SRC`. Use new directories for the build and evidence. The comparison takes the authenticated RC 6 backend library as its third argument.

```sh
bash tools/words/build.sh "$build"
bash tools/ordering/qualify.sh "$build" "$evidence" "$prior_backend"
node tools/ordering/verify.mjs prism/ordering
```

To reconstruct the admitted sources without recompiling or contacting Console, use `node tools/ordering/materialize.mjs "$destination"`. The final verification and reconstruction use the committed evidence.
