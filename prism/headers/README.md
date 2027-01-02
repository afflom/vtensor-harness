# Browser header preparation

**Keep the released loader.** The candidate reduced logical header reads while the observed means for activation and answer delivery increased. The [release decision](decision.json) requires no regression on the confirmation block, the pooled measurements and each omission of an adjacent pair. This result is specific to these sessions, with variable host load. The [offline bundle](../offline/README.md) ships the released app.

## Cost to the user

Mean seconds across four fresh launches per arm, using the local model folder.

| Interval | Released | Candidate |
| --- | ---: | ---: |
| Activation | 19.37 | 21.32 |
| Selection to visible signature | 72.42 | 80.43 |
| Selection to completed answer | 86.99 | 92.57 |
| Entire launch through teardown | 92.15 | 98.03 |

Per-launch times in seconds. Signature and completion below start at submission. The first visible signature is the requested code, independent of the early assistant placeholder. It is not a measurement of first token latency.

| Launch | Arm | Activation | Signature | Completion | Wall |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | control | 18.45 | 55.58 | 85.37 | 110.11 |
| 2 | candidate | 25.81 | 58.93 | 74.86 | 108.04 |
| 3 | candidate | 21.78 | 63.28 | 75.05 | 101.76 |
| 4 | control | 25.11 | 63.10 | 71.76 | 101.72 |
| 5 | candidate | 19.19 | 65.37 | 76.05 | 100.07 |
| 6 | control | 17.77 | 44.48 | 54.67 | 77.28 |
| 7 | control | 16.13 | 49.07 | 58.72 | 79.48 |
| 8 | candidate | 18.49 | 48.88 | 59.05 | 82.24 |

Each launch uses an empty Chromium profile, local static assets, the real folder picker and the same fresh request. Networking is disabled before file selection. All responses contain the expected expression with zero external or model requests. The app releases its model grant on reload. Per-launch records include pressure counters, cache occupancy and scratch lengths. A preliminary group was excluded before the comparison because its initial control server lacked build.json. Both formal servers include that file. HTTP failures during initial loading or inference invalidate a trial.

[Prism Console](protocol.json) bound the first group, reversed order and required endpoints before confirmation. The [settlement](equivalence.json) binds the observations and [compiled gate](../../tools/column-domain/resolve.mjs). The [placement price](../../tools/column-domain/settle.mjs) accounts for each launch once. Nested user clocks are checked separately.

## Physical and numerical evidence

The [candidate](../../tools/headers/lower.mjs) reads each authenticated source header to its established extent, parses the assembled header once and exposes immutable offsets directly from the split writer. The [typed relation](../obligations/headers.mjs) derives each index from source position, group origin and writer length. A cloned file cannot inherit the index.

A [separate Chromium comparison](headers.json) checked the original header fields, all emitted file header digests and every tensor name and offset. The counter sums the sizes of all requested ArrayBuffers, including repeated parser calls on the same Blob. It measures neither physical disk traffic nor process memory.

| Requested bytes | Released | Candidate |
| --- | ---: | ---: |
| Source headers | 50,331,648 | 11,006,784 |
| Merged classification and splitting | 83,886,080 | 11,006,592 |
| Rewritten indices | 109,051,904 | 0 |
| Total | 243,269,632 | 22,013,376 |

The JavaScript wrapper changed. The numerical worker and WASM digests matched. [Nine continuation cases](lifecycle.json) matched reference scores and token usage. [Source corruption](gap.json) and [loader transfer corruption](damage.json) were refused. The separate [48-position numerical check](prefill.json) recorded 4,743,311,484 reader bytes, 44,952 routed columns, 47,135,588,352 multiply-accumulates and 2,921,844,712 runtime peak bytes. It is a correctness and demand check, excluded from pricing. A local package removes the external checkpoint download. Fresh numerical work remains.

## Reproduction

Use the [prepared Wllama tree](../shell/README.md), matching checkpoint sources for the parser oracle, model folder, and an empty scratch directory. Qualification sends only operation names, edges and digests to Prism Console. Replay is local.

```sh
bash tools/headers/qualify.sh "$WLLAMA" "$MODEL_FOLDER" "$WORK"
node tools/headers/settle.mjs prism/headers
```
