# Checkpoint activation on Linux and in Chromium

Linux v0.7.49 RC 14 and the browser consume the [same ordered extent relation](../../native/activation/domain.mjs). A declared extent becomes eligible when its backing is available. Each reader occupies a lane until it completes or drains after cancellation. The width follows the host's exposed CPU capacity and the set of unresolved extents. The join checks each length and commitment and preserves manifest order even when the last shard finishes first. A failed dependency cancels outstanding work.

## Which work moved

Linux already opened a regular file and passed its descriptor to a helper for sequential access advice. The [helper](../../native/activation/stream.c) now streams the file directly through the pinned upstream BLAKE3 implementation. Only length and digest return to the launcher. The parent checks the original descriptor and the named backing before accepting the result. Downloads still authenticate the prefix and incoming data in one pass. Every process start verifies stored files. A successful scan cannot protect a mutable file against a later writer.

The [browser](../../tools/activation/browser.mjs) derives the exact complement of deferred expert ranges from the admitted checkpoint dictionary. Workers receive Blob views and stream the fixed bytes through the existing WASM verifier. The [reader pool](../../tools/activation/snapshots.mjs) joins overlapping calls only within one module instance for the same backing, coordinate and proof. Cancelling a reader releases that reader's interest. The last cancellation stops the worker. Only a plain immutable Blob can retain evidence across calls. File objects require fresh verification on reopen. Neither host assumes future expert selections.

The numerical provider and browser arithmetic image match RC 13 byte for byte. The [Console graph](equivalence.json) binds the parent evidence, both implementations, the verified computation graph and the measured outcomes. The numerical tests establish agreement independently of the Console receipt.

## Measurements

| Seconds | RC 13 first | RC 14 second | RC 14 first | RC 13 second | RC 13 mean | RC 14 mean |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Linux checkpoint verification | 21.45 | 18.61 | 17.64 | 26.83 | 24.14 | 18.12 |
| Linux launch to ready | 19.62 | 18.62 | 18.12 | 20.25 | 19.94 | 18.37 |
| Linux request to settled answer | 41.33 | 26.81 | 16.22 | 16.41 | 28.87 | 21.52 |
| Linux launch to settled answer | 60.95 | 45.43 | 34.34 | 36.67 | 48.81 | 39.89 |
| Chromium fixed bytes in isolation | 10.32 | 5.55 | 6.06 | 10.78 | 10.55 | 5.80 |
| Chromium fixed bytes in fresh session | 15.09 | 8.05 | 8.78 | 12.51 | 13.80 | 8.42 |
| Chromium uncached inference | 46.42 | 42.98 | 51.70 | 40.33 | 43.37 | 47.34 |
| Chromium launch to result | 83.17 | 68.01 | 78.34 | 74.85 | 79.01 | 73.17 |

Verification improved in both orders. Uncached Chromium inference averaged 47.34 seconds on RC 14 against 43.37 seconds on RC 13. The ordering of total browser time reversed between pairs. Linux reached readiness sooner in both orders, but post-readiness times varied substantially. These measurements do not establish a token throughput improvement.

Each row uses two trials per version, reversing execution order. Linux used the same 2,663,305,216-byte memory scope without swap for both executables. Each request evaluated 49 positions and generated seven. Both answered correctly. Every replay produced the same receipt without new model work. The separate [qualification run](result.json) took 44.91 seconds after readiness and 26 ms for replay. The [continuation test](probe.json) restored nine positions, evaluated one and matched an independent evaluation of all ten. The concurrent requests still use independent numerical work.

[Isolated scans and Linux pairs](scans.json) include the 18,543,226,176-byte checkpoint. Serial direct verification averaged 21.23 seconds between the original and concurrent trials. An earlier unpaired direct scan under load took about 45.6 seconds. The counters from Linux process I/O accounting and logical checkpoint lengths describe different quantities. Shared page cache contents and outside load were uncontrolled.

[Fresh browser sessions](browser-pair.json) used the production startup and weight reader modules, real local checkpoint files, the same WASM worker, and 48 uncached positions with expected next-token scores. The isolated verification trials read 5,054,344,512 fixed bytes each. Browser timings exclude downloading the checkpoint and discovering it in the deployed cache. The separate [nine-case suite](browser.json) also exercises replay, extension and generation. A one-position extension still read 272,941,344 logical source bytes.

## Reproduction

From a checkout with dependencies installed, use the published RC 13 executable, the pinned archive in [the verifier build](../../pages/verifier/build.sh), the Node distribution license and a prepared Wllama chat tree. Keep controls, measurements and candidate builds in separate empty directories. The [reproduction script](../../tools/activation/reproduce.sh) derives the measurement directories and regenerates the site in the checkout. Public Console verification uses operation identities, edges and commitments.

```sh
node tools/activation/verify.mjs prism/activation
node tools/activation/report.mjs prism/activation
node tools/activation/materialize.mjs "$DESTINATION"
```

For new measurements, use [build.sh](../../tools/activation/build.sh) to assemble the Linux binary from the authenticated predecessor, followed by [qualify.sh](../../tools/activation/qualify.sh) for cold, concurrent and restart trials. Materialize the control using [the parent recipe](../../tools/continuous/materialize.mjs). Use [paired.sh](../../tools/activation/paired.sh) for the matched launches. For the site, [site.mjs](../../tools/activation/site.mjs) writes both overlays before [the Vite build](../../tools/equations/site.sh) and [staging](../../pages/stage.sh). Replay the [fresh Chromium comparison](../../tools/activation/browser-pair.mjs) separately from [the numerical suite](../../tools/activation/measure.mjs).
