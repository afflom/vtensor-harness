# Index scores across a provider grant

[Linux RC 5](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.5) assigns disjoint regions of the score plane to the active team. Each interval consumes the matching query, mask, weight and key coordinates. A fragment with only excluded keys needs no query arithmetic. The exact signed radix factors of each live query are reused within its fragment. Workers borrow key storage and write directly to the admitted output. The join precedes selection. Query factors and one decoded row per worker live through that worker's intervals.

## Evidence

The [graph comparison](index.json) uses the same GGML build, synthetic operands and two vTensor libraries. The host granted 12 threads. Each pair was run in both orders, including initial team creation. The candidate was also checked on one thread. The comparison checks every score byte on every call including excluded values. Times below are arithmetic means across the two multi-thread trials of each build, in milliseconds per index graph.

| Keys | Queries | Streams | RC 4 | RC 5 |
|---:|---:|---:|---:|---:|
| 11880 | 1 | 1 | 56.83 | 16.52 |
| 2049 | 5 | 1 | 15.06 | 12.44 |
| 13 | 3 | 2 | 0.56 | 0.85 |
| 1 | 1 | 1 | 0.17 | 0.28 |

Small fixtures regressed. Scheduling and preparing each fragment have a cost. The one-key fixture is entirely masked. No latency guarantee follows from these observations.

The [packaged trial](result.json) returned the correct JSON in 72.28 seconds from readiness on a busy machine. Replay took 50.72 ms. The 48-position and one-position requests took 52.11 and 3.50 seconds alone, 37.28 and 8.00 seconds concurrently. The [continuation trial](probe.json) restored nine positions and evaluated one more after reopening. All compared tokens and reported probabilities agreed with independent evaluation. The [Console receipt](equivalence.json) binds the graph comparisons and the delivery receipts. Local execution measured timing and numerical equality.

## Reproduction

Use the installed dependencies, native build prerequisites, pinned vTensor checkout in VTENSOR_SRC and local verified model shards. The comparison takes the RC 4 library and the number of requested keys. Run the build from this release's commit.

```sh
bash tools/words/build.sh "$PWD/.local/score-build"
bash tools/resolution/qualify.sh "$PWD/.local/score-build" .local/score-results "$RC4_LIBRARY" 11880
node tools/resolution/verify.mjs prism/resolution
node tools/resolution/materialize.mjs .local/score-client
```
