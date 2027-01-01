# Browser activation from addressed weight ranges

The model loader owns the destination of each fixed read. Prism resolves the authorized extent, debits the request, then identifies the exact immutable range through the existing KappaStore. It can transfer a complete owned buffer and its payload address directly to the worker. No ring placement or separate destination copy is required for these reads. The worker independently checks both the payload and the requested view. The typed paging contract continues to govern selected experts and rows.

## Chromium measurement

The released and generated loaders used the same verified local checkpoint, worker, arithmetic module and provider. Each trace committed to the ordered backing indices, coordinates, requested and returned lengths, payload addresses and view addresses. Both yielded the same commitment across all 658 frames.

| Fixed loader work | Released | Exact transfer |
|---|---:|---:|
| Bytes delivered | 2,351,524,608 | 2,351,524,608 |
| Bytes read from backing blobs | 3,096,240,896 | 2,351,524,608 |
| Source reads | 867 | 658 |
| Bytes handed off directly | 0 | 2,351,524,608 |
| Peak tracked transport buffers | 62,390,272 B | 33,554,432 B |

The change removes 24.1% of source bytes and 46.2% of peak tracked transport space in this comparison. The measurements cover fixed model loading after checkpoint verification. A repeated request still needs an owned buffer after transfer detaches the original. Overlapping frame ranges count separately. Storage reads reflect the reader API and may hit the OS cache. These counters exclude total process memory, installation, routed reads and sustained generation.

The [lifecycle record](lifecycle.json) checks numerical behavior on the installed files. The [observations](observations.json) contain aggregate counters and ordered commitments. The [Console receipt](equivalence.json) binds the release to the reviewed graph. A separate [parallel verification experiment](../attest/README.md) failed the performance comparison and is excluded from the shipped app.

## Inference after activation

All nine local Chromium cases matched the reference scores. Exact replay read zero checkpoint bytes. Extending a one-position prefix by one position read 272,941,344 bytes in 7.29 seconds. The 48-position uncached prompt read 4,118,539,952 bytes and took 121.33 seconds after earlier cases in the same process. The two-token reference generated with no additional checkpoint traffic and took 13.56 seconds. A concurrent Linux request and other workloads affected the host. These timings give no evidence of a decoding speedup. The probe used local checkpoint files and did not exercise a public download.

## Reproduction

Run `node tools/placement/verify.mjs prism/placement` for this Pages revision. Run `node tools/continuous/check-site.mjs https://afflom.github.io/vtensor-harness/` to compare the published assets while this revision is live.

To reproduce on the installed checkpoint, use a disposable checkout of this release with its dependencies, Chromium, and the verified upstream UI tree. Run `bash tools/placement/reproduce.sh VERIFIED_UI_SOURCE NEW_DIRECTORY`. This derives both readers from the existing browser compiler, checks their commitments and numerical outputs, rebuilds the Pages files in that checkout and requests a fresh Console receipt. Keep the raw traces local. Concurrent hardware activity can affect elapsed times.
