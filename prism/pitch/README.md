# Demand-driven browser views on the shared model volume

**Decision — retain the [previous image reader](../volume/README.md).** Direct addressing improved activation and reduced mean time from mount to first text. Mean time to complete a response increased. The [decision](selection.json) rejects promotion. Neither local image reader changes the public app's checkpoint discovery.

## Execution

The [placement compiler](../obligations/pitch.mjs) gives each logical leaf an ordinal. Its numerical width determines offsets in the logical tensor. Its physical pitch gives the distance between successive leaves on the storage medium.

The [view domain](../../src/prism/physical-view.mjs) composes metadata, slices and file joins without creating a Blob for each directory range. The browser holds the authenticated directory and header bytes. The reader proves that each admitted expert projection has one owner, complete leaves and an exact affine mapping before granting access. A missing, split, overlapping or irregular leaf fails the projection contract. This specialization requires affine placement within each projection.

The [lowering](../../tools/pitch/lower.mjs) binds the same logical-to-physical expression to demand, advance transport and verification workers. The physical interval of a projection includes the gaps between leaves. Each acquisition reads only the requested leaf. The trusted worker receives the interval, so the scope of that handle alone does not isolate the gaps from worker code. Existing hashes, proof coordinates, pinning and consumption use the original logical identities. The arithmetic WASM is unchanged.

## Measurements

Four fresh Chromium launches per reader ran the same uncached 75-position prompt and 13-token completion. Each adjacent pair contained both readers. Reversing order balanced their positions. The comparison is against the original volume reader with the same pinned image and metadata. Both use local files, excluding discovery and download.

| Mean seconds | Original | Direct |
| --- | ---: | ---: |
| Mount | 6.355 | 0.171 |
| Ready, including mount | 20.704 | 11.440 |
| First content from mount | 70.658 | 66.948 |
| Completion from mount | 93.067 | 99.984 |
| First content after activation | 49.954 | 55.507 |
| Completion after activation | 72.363 | 88.544 |
| Transport wait during inference | 12.456 | 15.928 |

Intervals overlap. First content is measured at the streaming callback. Browser launch, navigation, file selection and rendering are outside these clocks. Timing varied under host contention. The [cost comparison](../../tools/pitch/prices.mjs) checks the full block and repeats with each adjacent pair removed. Each case prices first content and completion separately before and after activation.

| Independent measurement | Original | Direct |
| --- | ---: | ---: |
| Mean reader bytes | 7,778,892,306 | 7,847,950,866 |
| Routed multiply-accumulates | 85,714,796,544 | 85,714,796,544 |
| Routed columns | 81,744 | 81,744 |
| Peak runtime bytes reported by provider | 2,921,974,688 | 2,921,974,744 |
| Peak transport bytes reported by provider | 3,604,480 | 3,604,480 |

The immutable image is 18,551,603,200 bytes plus 11,816,282 bytes of metadata in both cases. Reader traffic includes OS cache hits. Provider counters exclude browser-internal storage, JS objects and process overhead. Each stream drained all 25,567 operand pins. The stream matched the reference text, including unwanted Markdown fences. Nine lifecycle cases matched operand identities, returned scores and usage. Active and queued cancellation, survivor recovery and the fixed-extent corruption check passed. The timings cannot attribute the full regression to transportation.

## Verification

Run `node tools/pitch/verify.mjs prism/pitch` and `node --test test/browser-pitch*.test.mjs` from the repository root to check the [evidence](evidence.json), [graph](graph.json) and [Console receipt](equivalence.json). This replays evidence without model data. To repeat the Chromium comparison with a prepared Wllama source, shared image, previously linked private catalog and headers, and an empty work directory, run

```bash
bash tools/pitch/qualify.sh "$WLLAMA" "$PRISM_IMAGE" "$PRIVATE_MAP" "$WORK"
```

The Console verification step transmits graph operations, dependency edges and digests. No weight or header files are included in this directory.
