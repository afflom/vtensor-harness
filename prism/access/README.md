# Borrowing a browser row before advancing it

The [browser provider](../successors/README.md) can sample a live row without a new evaluation. Multiple consumers may require the same starting row and still have different numerical effects. A generation with further output may advance recurrent state before a waiting sampler sees that row.

## Derivation

The worker consumes the prompt, samples a token, evaluates that token only if another sample is needed, and continues in this order. Within this worker contract a grant of up to *n* samples has up to *n − 1* successor evaluations. A terminal sample has none. An open generation cannot establish that property. Ending early is never assumed.

The [host compiler](../../tools/access/site.mjs) verifies the previous module binding and exposes the output bound the grant has already checked. It generates the [access order](../../src/prism/row-access.mjs) inside the existing browser scheduler. There is no wait for another consumer. While a worker is occupied the provider prepares pending operands and output grants. At settlement, the closed set of waiting consumers uses a matching live coordinate first. In its absence the oldest request determines the coordinate. Readers at that coordinate run in submission order before a potential writer. Settlement determines whether the original row actually remains available. New arrivals enter a later set.

The output bound proves only the absence of a successor evaluation. A terminal request without a live row can still write the entire prompt state. The scheduler never certifies token or state equality. The [numerical worker](../frontier.patch) must still establish token, position, sequence and logits validity. The host separately checks authority, cancellation and cache consent. Every consumer owns its own sampler and output receipt. Removing a subscriber leaves the other leases intact. The compiler leaves the numerical worker, WASM and the Linux binary unchanged.

## Numerical check

Three concurrent requests start from the same 48-position prompt. They request the winning token, a continuation that advances state, and a new sample excluding the winner, respectively. The [trials](trials.json) compare the previous scheduler with the new access order, then repeat in reverse order. Only the order of the last two grants changes. All returned token IDs and reported top log probabilities must match for each consumer. The [regression suite](browser.json) also checks the existing numerical and checkpoint lifecycle cases.

| Run | Evaluated prompt positions | Checkpoint reader | Second sampler after dispatch | Three settlements | Total with launch and teardown |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous order, first | 96 | 8,682,942,416 B | 30.12 s | 132.23 s | 154.25 s |
| Read before advance, first | 48 | 5,011,058,640 B | 33.3 ms | 39.90 s | 62.81 s |
| Read before advance, second | 48 | 5,011,058,640 B | 41.3 ms | 40.14 s | 62.58 s |
| Previous order, last | 96 | 8,689,201,104 B | 26.19 s | 67.77 s | 89.40 s |

The first control overlapped the Linux service upgrade and its fresh inference test. Its initial prompt alone took 92.70 seconds. The other three initial prompts took 37.69, 38.03 and 39.17 seconds. The two candidate runs saved the same 48 prompt positions and the independent sampler requested no additional checkpoint bytes in either run. This scheduling change cannot reduce the initial prompt work.

The second sampler excluded the original winner. In both candidate runs the next generation still selected the original winner with unchanged reported scores and zero prefill. This checks the observable effect of sampler isolation for that bias.

The trials use Chromium and verified local files. They exclude online discovery, the first checkpoint download, interactive chat rendering and client network latency. Source bytes count reads requested from the checkpoint reader. Sampling times exclude time waiting for the original row. These observations cover deterministic decoding and the returned scores. They cannot establish equality of a random stream under arbitrary scheduling.

## Reproduction

Start with the prepared browser source and Chromium dependencies described in the [previous release](../successors/README.md). The reproduction command builds and stages Pages assets in the checkout. Use a new output directory.

```sh
bash tools/access/reproduce.sh "$PREPARED_WLLAMA" "$NEW_OUTPUT"
node tools/access/verify.mjs "$NEW_OUTPUT/results"
```

Run `node tools/access/verify.mjs prism/access` to check the current release against the [Prism Console receipt](equivalence.json). The receipt binds the two preceding provider releases, the operation dependencies, the generated browser assets and numerical observations. It does not independently prove arithmetic correctness. The local numerical comparisons are required.
