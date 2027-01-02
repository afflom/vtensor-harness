# Browser execution from a Prism volume

Chromium completed the [release lifecycle](lifecycle.json) and [streaming request](stream.json) from the materialized ARM64 model image and two generated metadata files. The browser received no original checkpoint files. The test used the released numerical WASM and worker. The deployed Pages UI still discovers the checkpoint through its original cache and download path.

## Physical representation

| Input | Bytes |
| --- | ---: |
| Shared read-only image | 18,551,603,200 |
| Operand data within that image | 18,532,219,392 |
| Original metadata outside the operand ranges | 11,006,784 |
| Compiled view directory | 809,498 |

The browser needs 11,816,282 additional bytes of data on a host already holding the image. This excludes the application and working memory. The image carries ARM64 code that the browser never executes. Desktop and the browser can read the same immutable operand payload. No model compression is implied.

[Export](../../tools/volume/export.py) binds the image directory, extracts only the two missing source prefixes and streams the logical bytes in source order through each checkpoint SHA-256. The [placement relation](../obligations/volume.mjs) proves exact coverage of the data region and every logical source suffix, then coalesces adjacent intervals. The pinned [catalog identity](pin.json) binds the model, typed relation, coordinates and header digest. A trusted build must supply the pin independently of the image.

[Mount](../../src/prism/volume.mjs) checks the pin and creates 32,227 file-backed ranges. The existing GGUF interface consumes logical Blob views. It still parses headers and verifies demanded ranges. These views require no second persistent checkpoint. Browser-internal copying and peak memory outside the provider counters remain unmeasured. An image with the right length alone confers no integrity evidence.

## Observations

- The [lifecycle mount](lifecycle-mount.json) took 3.178 seconds. All nine cases matched the release's operand identities, sampled scores and usage. Repeating the first request incurred zero additional reader bytes and routed products.
- The 48-position workload followed other requests in the same worker. It took 16.69 seconds, read 4,078,678,140 bytes and required 47,135,588,352 logical routed multiply-accumulates. This is a reused worker observation.
- A fresh Chromium process mounted the image in 2.878 seconds. After activation, 75 uncached prompt positions produced the first content in 33.19 seconds and 13 output tokens in 50.71 seconds. The Python expression matched the reference, including unwanted Markdown fences. The stream read 7,770,165,778 bytes. The provider reported 2,921,974,592 peak runtime bytes and 3,604,480 peak transport bytes.
- [Cancellation](withdraw.json) interrupted an active request and a queued consumer. A surviving request produced the reference scores. [Corruption](damage.json) of the first logical payload byte caused the existing fixed-extent verifier to reject activation.

These are individual measurements. The test establishes compatibility. It does not compare end-to-end latency under matched contention or demonstrate a full-context run.

## Reproduction

From the repository root run `node tools/volume/verify.mjs prism/volume` and `node --test test/browser-volume*.test.mjs`. This replays the [sealed graph](graph.json) and [Console receipt](equivalence.json). It does not rerun inference.

To repeat the experiment with local model data and a prepared Wllama checkout, use an empty work directory.

```bash
bash tools/volume/qualify.sh "$WLLAMA" "$MATCHING_BOARD_CONTEXT" "$PRISM_IMAGE" "$CHECKPOINT_DIRECTORY" "$WORK"
```

The ARM64 context must contain the matching image layout and trusted media reader. The checkpoint directory supplies the original prefixes only during export. Keep the pin with the trusted application. Preserve the generated catalog and headers privately. The verification step sends only dependency names, edges and digests to Prism Console.

For another inference run from an already linked image, use the staged control, the verified pin and a new result directory. No original shards or source directory are needed for this step.

```bash
mkdir "$RESULT"
cp "$WORK/results/pin.json" prism/linear-use/selection.json "$RESULT/"
node tools/volume/probe.mjs "$WORK/control" "$RESULT" "$PRISM_IMAGE" "$WORK/map" stream
```
