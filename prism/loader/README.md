# Reusing fixed operand addresses in the browser

The page previously read fixed weights and determined the payload address of each new frame. The receiving worker hashed those bytes again. This release removes the page's repeated address calculation for the fixed coordinates established by the release. The worker still verifies the contents of every transfer and derives its requested view before use.

## What the directory proves

The [compiler](../../tools/loader/catalog.mjs) observes the authenticated browser control loading the checkpoint. A coordinate binds the model, checkpoint root, fixed-frame role, logical backing name, backing size, offset and delivered length. The [directory](catalog.json) stores a sorted sequence of coordinate and payload digests. The [verification program](../../tools/loader/proof.mjs) resolves all [original requests](coordinates.json), rederives every view with its original requested length and checks the ordered result against the [earlier browser commitment](../boundaries/observations.json). All 658 requests resolve through 639 distinct coordinates. Runtime requests can arrive in any order.

The directory consumes 40,896 bytes of charged verification backing on this release. The compiler derives its size and scope from the measured domain. The page checks the packed table on activation. A directory hit supplies an expected address exclusively to the fixed send operation. It neither publishes a readable placement nor retains a transferred buffer. A coordinate outside the directory still needs identification from its actual bytes. The existing row and expert proofs, fixed snapshot, numerical WASM, worker and worker-side view checks are unchanged.

The trusted page supplies the expected address. A [Chromium trial](refused.json) changed one byte after lookup and the receiving worker refused the transfer. This tests a changed payload with its original address. A compromised page replacing both the expected address and data is outside this experiment. The [regression tests](../../test/loader.test.mjs) cover reordering, locally resealed swaps, stale evidence, overlapping demands, ownership after detachment and failed placement resolution.

## Fresh Chromium trials

The [paired runs](pairs.json) each used the same two local files, 48 uncached positions, one output token, 12 workers and full numerical checks against the reference. Times are seconds. Loader time is part of readiness. Readiness and inference are both part of wall time.

| Page | Address hits | Loader | Ready | Inference | Wall |
|---|---:|---:|---:|---:|---:|
| Directory | 658 | 6.24 | 7.53 | 56.40 | 65.13 |
| Prior | 19 | 13.28 | 15.68 | 45.33 | 62.25 |
| Prior | 19 | 13.95 | 15.92 | 50.11 | 66.72 |
| Directory | 658 | 10.77 | 13.15 | 40.27 | 54.28 |

Mean loader time decreased from 13.61 to 8.50 seconds and readiness from 15.80 to 10.34 seconds. The first pair finished 2.88 seconds later and the second finished 12.44 seconds earlier. Inference alone averaged 47.72 seconds on the prior build and 48.34 seconds on the new build. Two pairs on a busy host cannot establish a sustained generation or end-to-end throughput improvement.

Each build read 2,162,275,860 logical loader bytes and 4,743,311,484 logical inference bytes. The latter are separate from loader traffic. These figures do not measure physical disk access or browser process memory. The trials excluded remote model discovery and downloading.

A separate [streaming request](stream.json) processed 75 uncached positions and generated 13 tokens. The first content reached the stream at 62.69 seconds after submission and the response completed at 82.23 seconds. This measures the client stream after initialization, excluding UI rendering. The returned lambda triples its argument, but the added Markdown fence violates the exact format requested. The site build overlapped this run.

## Reproduction

Use the release's prepared Wllama tree and local model shards. The script reconstructs the prior reader, checks the generated directory and builds a site in the supplied scratch directory. The final command verifies the deployed artifacts and Prism receipts in this checkout.

```sh
node --test test/loader.test.mjs
work=$(mktemp -d)
bash tools/loader/qualify.sh "$WLLAMA_ROOT" "$work"
node tools/loader/verify.mjs prism/loader
```
