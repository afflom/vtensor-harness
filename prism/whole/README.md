# Browser placement of complete sources

**Retain the published browser.** The [decision](decision.json) compares activation, elapsed time from folder selection to the requested Python expression, elapsed time to completion and total wall time. It checks each launch order and the combined observations. The same browser build ran both representations. The current Pages installation was outside this comparison.

## What changes

The [Prism support compiler](../obligations/whole.mjs) derives the ordered slots from the pinned checkpoint. The [browser grant](../../src/prism/whole-source.mjs) can bind each complete local shard directly. This avoids assembling the [shared image](../volume/README.md) into 32,227 file-backed intervals. The image remains independently usable. Each folder supplies one representation. Mixed, incomplete or ambiguous inputs fail. Unrelated files supply no dependency.

A filename locates a candidate. The original fixed checks and selected expert proofs authorize numerical use. The [independent audit](verified.json) compared 18,543,226,176 bytes with both SHA-256 digests before the trials. Each browser grant starts fresh. The [gap](gap.json) and [damage](damage.json) probes changed a fixed byte before verification and a loader byte in transit respectively. Both failed as required.

## Fresh offline chats

Four Chromium launches used the built app, empty browser profiles, the normal picker and no network after the app loaded. Each produced the same visible expression. The signature clock starts at submit and requires the requested text. A rendered row can contain status text. All durations are in seconds.

| Launch | Activation | Submit to signature | Submit to completion | Wall | Host memory pressure | Host I/O pressure |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 0-whole | 11.282 | 52.417 | 60.049 | 75.731 | 4.740 | 1.197 |
| 1-image | 14.604 | 47.480 | 55.596 | 74.377 | 0.141 | 0.227 |
| 2-image | 16.789 | 48.604 | 57.754 | 78.761 | 0.025 | 0.228 |
| 3-whole | 10.319 | 59.233 | 69.383 | 83.916 | 8.751 | 1.514 |

| Mean endpoint | Shared image | Whole sources | Whole minus image |
| --- | ---: | ---: | ---: |
| Activation | 15.696 | 10.801 | -4.896 |
| Selection to signature | 63.738 | 66.626 | 2.888 |
| Selection to completed answer | 72.371 | 75.517 | 3.146 |
| Total wall time | 76.569 | 79.824 | 3.255 |

Pressure records the time during each launch when at least one task on the host stalled on memory or I/O, from the Linux pressure stall information counters. It can overlap inference and other activity. These observations cannot isolate the cause of a regression or establish a transferable rate. The decision uses the observed clocks without adjusting them for host load.

## Independent worker diagnostics

The [fresh worker](prefill.json) evaluated 48 positions. Reader traffic was 4,743,311,484 bytes, with 4,702,642,176 distinct expert bytes and 47,135,588,352 logical routed multiply-accumulates across 44,952 columns. Runtime and transport peaks were 2,921,844,712 and 3,604,480 bytes. These accounting domains may overlap. The provider retired 3,344,965,632 bytes cumulatively. Reader requests do not measure physical disk traffic.

All 9 [continuation cases](lifecycle.json) matched the recorded token usage and sampled scores. Exact repetition took 0 reader bytes and 0 routed multiply-accumulates. This separate probe does not measure the timed UI prompts.

## Reproduction

Run `bash tools/whole/qualify.sh PREPARED_WLLAMA OFFLINE_BUNDLE SHARD_FOLDER EMPTY_WORK_DIR`. The input folder contains the pinned files with their original names. The offline bundle remains unchanged. Run `node tools/whole/evidence.mjs prism/whole` to replay the stored [protocol](protocol.json), [comparison](equivalence.json) and [numerical checks](evidence.json). Prism Console binds the operation graph and commitments. The browser measurements establish observed performance.

Evidence seal `blake3:2413825d333a066ce01f609ae29d89d33fa14d0cf649952431704dd3617943c3`.
