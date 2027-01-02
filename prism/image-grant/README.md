# Browser preparation across model shards

The same image presents multiple logical checkpoint files. Their offsets belong to separate address spaces. Physical location alone cannot establish whether two projections use the same selection.

The [browser pass](../../tools/image-grant/site.mjs) applies the [compiled grant relation](../obligations/family-grant.mjs) to the projections disclosed to one reader. Its [registry](../../tools/image-grant/scope.mjs) resolves a family across the reader's distinct file objects. An immutable source can be prepared when the contract permits it. Only the current consumer receives a selection receipt. The numerical worker still requires the actual ordered indices, a verified leaf and an active physical lease. Changing readers releases the registry.

The grant binds each source name, ordered descriptor and seal. Identical offsets in different files are legal. Overlapping ranges within a file, changed owners, duplicate family coordinates and out-of-order grants are refused. This pass uses the same numerical WASM as the released worker.

## Numerical worker

Prism Console bound the [protocol](protocol.json) before the comparison and the [result](equivalence.json) after replay. Eight fresh Chromium launches ran the local browser image, once per arm and workload in each order on one host. The [decision](decision.json) includes both orders and the per-run resource ledger.

| Mean measurement | Released worker | Candidate |
| --- | ---: | ---: |
| 48 fresh positions and one output token | 20.69 s | 19.71 s |
| Same request including startup | 33.67 s | 33.02 s |
| Streaming first text after readiness | 29.96 s | 28.77 s |
| Streaming completion after readiness | 45.22 s | 43.44 s |
| Streaming completion including startup | 58.44 s | 56.28 s |
| Streaming checkpoint reader bytes | 7,844,061,714 | 7,752,348,178 |
| Streaming transport wait | 8.88 s | 8.01 s |

For the 48-position request each candidate run received 120 dictionaries in 40 grants. All 226,492,416 bytes issued for later projections were consumed. Both arms read 4,743,311,484 bytes and performed 47,135,588,352 logical routed multiply-accumulates. The largest pool occupancy was 1,368,854,192 bytes in either arm. Peak reported runtime bytes were 2,921,844,744 for the control and 2,921,844,768 for the candidate. Reader counters measure logical traffic. Provider counters exclude memory managed internally by Chromium.

Sampled scores, prompt usage and streamed text matched the reference. The [lifecycle](check-candidate-lifecycle.json) exercises reuse. Independent [operand damage](check-candidate-damage.json) and [fixed-range mismatch](check-candidate-gap.json) trials returned the expected errors. The timings describe this host and these inputs.

## Full application

**Keep the released Pages worker.** The [application protocol](chat-protocol.json) bound the candidate app, the [verified offline delivery](delivery.json) and the existing UI comparison. The [result](browser.json) covers eight more Chromium launches. Each used an empty model cache, disabled the network before the folder grant, showed the expected expression and completed with zero external requests and zero model requests.

| Mean elapsed time | Released app | Candidate |
| --- | ---: | ---: |
| Folder grant to local readiness | 15.12 s | 14.79 s |
| Readiness time plus time from submission to requested expression | 58.40 s | 55.81 s |
| Readiness time plus time from submission to completion | 66.77 s | 63.56 s |
| Test wall time | 70.49 s | 67.36 s |

Both the overall averages and the reverse-order block favored the candidate. The [release check](release.json) also removes each adjacent pair in turn. Removing the first pair of the reverse block increased candidate activation time by 280 ms relative to the control. This was the only regression in the checked comparisons. It leaves the startup benefit uncertain. No change to the deployed worker follows from these observations.

## Reproduction

Use a prepared browser source tree, an empty work directory and the [offline bundle](../offline/README.md). Qualification uses Prism Console for workflow IDs, edges and digests. The model remains local.

```sh
bash tools/image-grant/qualify.sh "$WLLAMA" "$BUNDLE/model" "$WORK"
bash tools/image-grant/chat.sh "$WORK" "$BUNDLE"
```

Replay the published evidence from the repository root without the checkpoint or a live Console connection.

```sh
node tools/image-grant/chat.mjs prism/image-grant
```
