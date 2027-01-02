# Verifying fixed model bytes during delivery

**Keep the deployed loader.** The candidate removes a large duplicate verification pass. The [sealed timing comparison](decision.json) found regressions when the trial order changed. The [folder-based browser launch](../package-source/README.md) already works with the existing loader.

## Can the image replace the original files?

Yes for this checkpoint. The [recovery check](grant.json) streams all 18,543,226,176 reconstructed bytes from the three package files through the pinned checkpoint digests. No original files, remote model access or intermediate checkpoint copies are needed for that check. The [instructions](../image/README.md#verify-a-package-after-a-transfer) describe how to verify another copy. The three file lengths include the other regions of the shared image. They do not measure unique disk occupancy.

## How the candidate works

The [compiler](../../tools/cover/compile.mjs) starts with the browser's [measured split layout](layout.json) and the authenticated [receiver directory](../loader/catalog.json). The [coordinate relation](../obligations/cover.mjs) maps unmodified payloads back to source intervals. During qualification the compiler checks each payload commitment and the original fixed digests against the same ordered input stream. It derives verification jobs for the exact complement of the covered intervals. Changed headers, gaps and padding cannot inherit a payload proof.

| Measured property | Bytes |
| --- | ---: |
| Fixed source domain | 2,174,280,000 |
| Distinct payload covered by receiver checks | 2,129,465,856 |
| Remaining preflight work | 44,814,144 |
| Overlap excluded from the distinct total | 10,794,624 |
| Loader traffic in either build, including rewritten metadata | 2,162,275,860 |
| Additional per-reader tracking | 80 |

The [binding](binding.json) gives preflight its own identity. The generated reader records issuance for all 639 directory coordinates, including rewritten metadata. Every delivery still goes through the original numerical worker's integrity check. The [barrier](../../tools/cover/barrier.mjs) requires the complete set and a successful loader return before granting inference. Duplicate issuance cannot satisfy a missing dependency. This relies on the pinned loader, immutable browser file views and the receiver completing verification before returning.

## Fresh launches

The [protocol](protocol.json) binds the initial observations and comparison code before reversing the order of both storage layouts and both implementations. Each row below reports arithmetic means in seconds. Each implementation ran twice per layout in each phase, with a fresh Chromium process per observation. Readiness includes mounting, verification and loading. Wall time includes browser startup, readiness, the 48-position numerical workload and teardown. Do not add these nested intervals together.

| Phase | Layout | Preflight, current → candidate | Ready, current → candidate | Wall, current → candidate |
| --- | --- | ---: | ---: | ---: |
| Initial | volume | 2.67 → 0.79 | 13.19 → 14.05 | 35.79 → 38.01 |
| Initial | shards | 2.26 → 0.11 | 16.40 → 9.27 | 45.74 → 38.58 |
| Reversed | volume | 2.92 → 1.01 | 15.34 → 14.93 | 44.84 → 47.70 |
| Reversed | shards | 1.08 → 0.19 | 7.43 → 11.99 | 36.63 → 41.86 |
| Pooled | volume | 2.79 → 0.90 | 14.27 → 14.49 | 40.32 → 42.85 |
| Pooled | shards | 1.67 → 0.15 | 11.92 → 10.63 | 41.18 → 40.22 |

The release rule requires no regression on either clock and at least one improvement for each comparison. It checks the independent reversal, the pooled observations and sensitivity to omitting each adjacent pair. The measurements include host load and free memory. They cannot isolate the cause of individual timing excursions or establish a universal ranking.

Each measured fresh run matched the reference usage and sampled token scores. Each still consumed 4,743,311,484 inference reader bytes and 44,952 routed columns representing 47,135,588,352 logical multiply-accumulates. Loader bytes and inference reader bytes are separate counters. Neither measures physical device traffic. Provider memory counters exclude browser-internal storage.

## Independent checks

- Chromium refused a [corrupt payload](damage.json), a [damaged original header](gap.json) and [premature readiness](missing.json).
- [Cancellation](withdraw.json) covered active and queued work and a surviving request. The [nine lifecycle cases](lifecycle.json) matched prior token scores and usage, retaining zero reader traffic for exact replays.
- The [candidate application](browser.json) used the same numerical worker and WASM. Its [offline chat](chat.json) returned the expected Python expression after network access was disabled before folder selection. This one functional check is outside the timing comparison.
- The [Console receipt](equivalence.json) binds graph dependencies and evidence digests. The local verifier rederives the decision. Console did not run Chromium or inspect the model.

## Reproduce

Replay the public evidence from a complete repository checkout with the project dependencies installed.

```sh
node tools/cover/verify.mjs prism/cover
node --test test/browser-cover*.test.mjs
```

For new measurements use the [prepared browser tree](../volume/README.md#reproduction), the pinned source shards for the control and compiler, the corresponding browser package and an empty work directory. The two issue commands submit only public graph identifiers, edges, credits and digests to Prism Console. A new trial requires new receipts.

```sh
set -eu
out="$WORK/results"
bash tools/cover/qualify.sh "$WLLAMA" "$WORK"
bash tools/cover/run.sh "$WORK" "$PACKAGE" initial
node tools/cover/decision.mjs "$out" prepare
node tools/port-overlap/confirm.mjs issue < "$out/protocol-graph.json" > "$out/protocol.json"
bash tools/cover/independent.sh "$WORK" "$PACKAGE"
bash tools/cover/run.sh "$WORK" "$PACKAGE" confirm
node tools/cover/decision.mjs "$out" evaluate
node tools/image/check.mjs "$PACKAGE" > "$out/grant.json"
node tools/cover/verify.mjs "$out" prepare
node tools/visit-price/receipt.mjs < "$out/graph.json" > "$out/equivalence.json"
node tools/cover/verify.mjs "$out"
```
