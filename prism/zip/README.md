# Browser execution of shared coefficient groups

**Retain the release.** Prism selected `ef8cf573bb948537e394ab0641b3969cc33dbd39f7ded6338c418f9df3dee9c9`. The [decision inputs](summary.json) reproduce the independent and combined comparisons and every omission of a matched pair.

## Complete requests

| Block | Workload | Clock | Pairs | Release s | Candidate s |
| --- | --- | --- | --- | --- | --- |
| initial | prefill | elapsedMs | 2 | 19.578 | 20.304 |
| initial | prefill | wallMs | 2 | 27.732 | 28.597 |
| initial | generation | elapsedMs | 2 | 11.666 | 13.993 |
| initial | generation | wallMs | 2 | 21.273 | 21.948 |
| independent | prefill | elapsedMs | 2 | 20.936 | 25.565 |
| independent | prefill | wallMs | 2 | 29.492 | 34.294 |
| independent | generation | elapsedMs | 2 | 14.047 | 12.351 |
| independent | generation | wallMs | 2 | 23.149 | 21.510 |
| combined | prefill | elapsedMs | 4 | 20.257 | 22.935 |
| combined | prefill | wallMs | 4 | 28.612 | 31.446 |
| combined | generation | elapsedMs | 4 | 12.856 | 13.172 |
| combined | generation | wallMs | 4 | 22.211 | 21.729 |

Each Chromium launch uses a fresh worker with the local checkpoint. The inference clock excludes startup. The wall clock includes startup and teardown. These probes exclude UI rendering and downloads. The [first receipt](protocol.json) binds the original observations before the workloads reverse order.

| Workload | Image | Mean reader B | Logical MACs | Peak runtime B | Peak transport B |
| --- | --- | --- | --- | --- | --- |
| prefill | control | 4,743,311,484 | 47,135,588,352 | 2,921,844,800 | 3,604,480 |
| prefill | candidate | 4,743,311,484 | 47,135,588,352 | 2,921,844,848 | 3,604,480 |
| generation | control | 1,487,697,158 | 8,053,063,680 | 2,921,501,008 | 3,604,480 |
| generation | candidate | 1,493,286,150 | 8,053,063,680 | 2,921,500,952 | 3,604,480 |

Reader volume counts requests to the checkpoint. Disk traffic can differ. Provider occupancy counters can overlap and exclude browser internals.

## Execution coverage

| Workload | Image | Shared compact blocks | Shared compact MACs | Executed products | Calibration replay |
| --- | --- | --- | --- | --- | --- |
| prefill | control | 20,745,012 | 29,356,132,352 | 47,289,690,112 | 154,101,760 |
| prefill | candidate | 25,670,224 | 38,267,919,872 | 47,289,690,112 | 154,101,760 |
| generation | control | 0 | 0 | 8,053,690,368 | 626,688 |
| generation | candidate | 0 | 0 | 8,053,690,368 | 626,688 |

The instrumented worker runs separately from the timing trials. The release column uses the [prior diagnostic](../linear-use/selection.json). The planner can choose a different route on each run. The new lowering applies only to shared compact blocks.

## Linked arithmetic

The [typed graph](../obligations/zip.mjs) prepares each signed coefficient group once. The [lowering](../../tools/zip/lower.mjs) pairs its named slot with the corresponding activation slice and threads the accumulator through every group. Group count comes from the admitted codec. Strip width and singleton handling remain unchanged.

Both codecs lost the full-vector reloads, stores and block copy in the linked WASM. Coefficient widening precedes the shared column loop. Activations still load inside it. WASM locals can spill to the native stack.

9,225,216 output values matched the reference. Each scale suite checked 190,464 finite cases and 12 nonfinite boundary cases.

| Codec / width / rows | Release ms | Candidate ms | Faster widths |
| --- | --- | --- | --- |
| s/2048/512 | 911.9 | 859 | 71 / 76 |
| xxs/2048/512 | 848.1 | 862.1 | 19 / 76 |
| s/512/2048 | 836.4 | 767.6 | 72 / 76 |

These totals include both measured passes for every shared width on each checkpoint fixture. They do not set the deployment policy.

## Reproduction

Run `node tools/zip/report.mjs prism/zip` to check both receipts and reproduce the tables. The final [Console receipt](equivalence.json) binds the decision to the compiler and measurements through [its graph](graph.json). Seal blake3:d61acd2cacfd1fc204733a4eb6e4435f687dc61d93901fe684ed6d88770420f8.

Run `bash tools/zip/qualify.sh "$WLLAMA" "$EMPTY_WORK"` with the prepared browser sources, pinned checkpoint, build dependencies and Prism Console access to repeat the full qualification. The raw traces stay in the work directory. Only the closed graph and content addresses go to Console.
