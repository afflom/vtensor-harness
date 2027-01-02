# Browser image coordinates and projection grants

**Retain the published Pages worker.** Across four paired launches using the shared image, the candidate reached readiness sooner in every pair. Some evaluations after readiness took longer. The direct checkpoint comparison also exposed a prompt regression. The [numerical decision](decision.json) therefore withholds release.

## Which physical work changed

The [compiler](../../tools/volume-grant/site.mjs) composes the previous [coordinate](../obligations/pitch.mjs) and [projection grant](../obligations/family-grant.mjs) relations. Every original source, joined shard and split file uses the same registry. The browser can bind the image's 32,227 ranges as coordinates. It creates a physical Blob on a read or a projection grant. A native checkpoint file occupies one interval in the same domain.

A projection can be disclosed only inside its reader's registered family. The reader checks the physical spacing of all leaves, including the last one, before handing a descriptor to a worker. The physical span can contain gaps. The numerical consumer reads the selected leaf at its derived offset. Projection keys, ordered request receipts, verification, pinning, reduction and release remain logical. The candidate uses the released numerical WASM. These changes do not remove any mathematical products.

## Worker measurements

The [protocol](protocol.json) bound the worker, generated modules, application, two storage forms and timing criteria before measurement. Each row below represents two fresh launches per arm on one host. Both execution order and storage order reverse in the second block. The [Console result](equivalence.json) binds the independent comparisons and [resource ledger](decision.json). The files arm uses local checkpoint files through the browser snapshot interface. It does not time a remote download or populate a browser cache.

| Storage and workload | Ready, released | Ready, candidate | Inference, released | Inference, candidate | Wall, released | Wall, candidate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Image, prompt | 12.58 s | 8.60 s | 22.46 s | 22.00 s | 35.87 s | 31.44 s |
| Image, streaming | 14.63 s | 8.28 s | 48.81 s | 46.64 s | 64.34 s | 55.77 s |
| Files, prompt | 8.14 s | 8.39 s | 22.39 s | 22.59 s | 31.37 s | 31.83 s |
| Files, streaming | 7.82 s | 7.67 s | 53.69 s | 47.34 s | 62.35 s | 55.86 s |

For the image, the first block added 854 ms to prompt evaluation, 209 ms to complete streaming inference and 920 ms after first content. In the reverse block the candidate improved all three. For files, the reverse block added 2.75 seconds to prompt evaluation. The slower [released file stream](files-reverse-control-stream.json) includes 16.39 seconds of transport wait. Host activity varied and these samples cannot establish a general throughput gain.

| Independent cost, image streaming | Released | Candidate |
| --- | ---: | ---: |
| Mean mount and module startup | 4.58 s | 0.32 s |
| Mean aggregate transport wait | 9.35 s | 8.61 s |
| Mean checkpoint reader bytes | 7,975,383,570 | 7,763,489,298 |
| Logical routed multiply-accumulates | 85,714,796,544 | 85,714,796,544 |
| Peak reported runtime bytes | 2,921,974,800 | 2,921,974,664 |
| Peak pool occupancy in bytes | 1,368,935,696 | 1,368,935,696 |

Each fresh 48-position prompt read 4,743,311,484 bytes and required 47,135,588,352 routed multiply-accumulates. The candidate disclosed 120 dictionaries in 40 grants. It issued 226,492,416 bytes for subsequent projections and consumed all of them. The image and metadata occupy 18,563,419,482 logical file bytes. Reader traffic can include file cache hits. The browser's internal allocations are outside the runtime counters. Wait, hash and placement intervals can overlap.

## Full offline chat

The [app protocol](chat-protocol.json) and [result](browser.json) cover eight additional launches on the same host. Each launch used an empty initial cache and the unmodified folder picker with networking disabled before selection. All eight rendered `lambda x: x * 3` with zero external requests and zero model downloads. The [comparison](release.json) separates first use from the delay after submission.

| Mean elapsed time | Released | Candidate |
| --- | ---: | ---: |
| Select image to ready | 15.07 s | 9.19 s |
| Submit to requested expression | 42.89 s | 45.82 s |
| Submit to answer completion | 50.64 s | 54.57 s |
| Activation plus time to expression | 57.96 s | 55.01 s |
| Activation plus time to completion | 65.71 s | 63.76 s |
| Full launch through teardown | 69.67 s | 67.64 s |

The activation gain repeated in all four pairs. After submission the candidate was slower in three pairs. This matters for conversations because subsequent questions can use a ready application. These are fresh-request observations. They cannot establish the latency of a long conversation. The decision keeps the release's existing worker and image loader.

## Integrity and reuse

[Image](image-lifecycle.json) and [file](files-lifecycle.json) runs checked nine causal cases each against the release. Exact replay added zero reader bytes and zero routed work. Both layouts refused changed fixed bytes and a corrupted loader transfer.

The separate [file lifetime test](../../tools/volume-grant/held.mjs) hands a worker two interleaved projections and one contiguous projection, changes a disposable file and its timestamp, reopens it, then removes it. In [Chromium](held.json), the held descriptors rejected changed and removed files. A new grant saw the new bytes. This result applies only to these mutations in the tested browser. Keep backing files immutable.

## Isolating the browser launcher

The [host protocol](host-protocol.json) and [receipt](host.json) cover four further offline launches of the **same released application**. The [probe](../../tools/volume-grant/backing.mjs) checks Chromium's effective command line and keeps only the relevant Boolean, browser version and filesystem capacity. The standard Playwright launch adds `--disable-dev-shm-usage`. The other launch omits that one argument so Chromium can use its normal shared-memory policy. This test leaves the user's browser settings unchanged.

| Order | Launch | Job output blocks | Submission to completion |
| --- | --- | ---: | ---: |
| First | Playwright | 17,182,416 | 46.89 s |
| First | Chromium policy | 328 | 49.10 s |
| Reverse | Chromium policy | 328 | 53.06 s |
| Reverse | Playwright | 17,691,112 | 54.45 s |

The [process accounting](../../tools/occupancy/measure.py) reports Linux `ru_oublock` for the reaped job. This large difference repeated across both orders. Completion time changed in opposite directions. The measurements cannot identify the browser's exact placement for each allocation or count physical disk writes. Keep these counters separate from model traffic and compare implementations under the same launch policy. The preceding worker and UI comparisons use the standard Playwright launch in both arms.

## Reproduction

Use a prepared browser tree, an empty directory, an [offline model folder](../offline/README.md), and both matching checkpoint files in the usual local Prism directory. Only workflow IDs, dependencies and digests go to Prism Console.

```sh
bash tools/volume-grant/qualify.sh "$WLLAMA" "$BUNDLE/model" "$WORK"
bash tools/volume-grant/chat.sh "$WORK" "$BUNDLE/model"
bash tools/volume-grant/backing.sh "$WORK" "$BUNDLE/model"
```

For local evidence replay without the model, run `node --test test/browser-volume-grant*.test.mjs`.
