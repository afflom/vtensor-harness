# Shared computation at first browser admission

The browser used to dispatch the first request immediately, before the other callers in the same JavaScript turn could disclose their dependencies. The [release compiler](../../tools/origin/site.mjs) now uses the same microtask boundary and closed group as later handovers. An unused worker has an empty path. A failed or cancelled execution cannot establish an empty or valid predecessor.

The first consumer selects the path. A shorter request can go first only if its ordered raw token IDs are an exact prefix, its template, authority and consent match, and the granted terminal sample cannot advance the recurrent state. The same dependency test applies along the path. Each client retains its own sampler, cancellation and result. Later arrivals cannot extend the current group. Actual reuse still requires the worker's token, state and logits checks. There is no sample traffic at startup, batch timer or fixed number of consumers.

## Observations in Chromium

Three independent requests arrive longest first. Each asks for one sample and five log probabilities. Each host starts with an empty worker. The controls use the [previous compiled browser](../chain/README.md). The coding fixture runs the two hosts in both orders. All winners and reported probabilities matched the previous numerical evidence by request.

| Input lengths | Schedule | Fresh positions | Checkpoint bytes | First delivery | Longest request | All delivered |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 3, 2, 1 | Previous | 6 | 827,868,000 | 48.57 s | 48.57 s | 71.91 s |
| 3, 2, 1 | Dependency order | 3 | 827,868,000 | 19.98 s | 51.22 s | 51.22 s |
| 50, 49, 48 | Previous | 147 | 12,164,862,192 | 98.21 s | 98.21 s | 214.34 s |
| 50, 49, 48 | Dependency order | 50 | 5,204,160,752 | 104.96 s | 118.89 s | 118.89 s |
| 50, 49, 48 | Dependency order, repeat | 50 | 5,204,160,752 | 79.58 s | 93.93 s | 93.93 s |
| 50, 49, 48 | Previous, repeat | 147 | 12,164,862,192 | 121.35 s | 121.35 s | 236.40 s |

Elapsed times begin after model activation. The coding runs agree on the reduction in fresh positions and checkpoint bytes. First delivery and longest-request latency regressed in one order and improved in the other. Two comparisons on a contended host do not establish individual latency gains. The new schedule eliminates repeated evaluation of the disclosed prefix and leaves the full computation of new positions intact. Checkpoint counters measure logical source traffic. This experiment uses local checkpoint files and the compiled browser reader and WASM. It does not test online file discovery, ordinary chat throughput, or independent Linux worker fusion.

[Host trials](trials.json) · [Checkpoint and lifecycle suite](browser.json) · [Prism Console comparison](equivalence.json) · [Linux readiness evidence](../arrivals/README.md)

Run `node tools/origin/verify.mjs prism/origin` on this release to check the generated host and site. To regenerate the qualification in a clean checkout with the existing model and prepared upstream UI, run `bash tools/origin/reproduce.sh "$source" "$work"`. This stages the compiled Pages assets in that checkout and records new observations under the work directory.
