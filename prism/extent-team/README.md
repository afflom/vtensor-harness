# Browser verification of fixed checkpoint ranges

The previous snapshot scheduled a job per shard. The fixed ranges in one shard held 2,174,279,808 bytes, while the other shard had 192 bytes to check. A single worker therefore carried almost the whole verification load.

The [compiler](../../tools/extent-team/catalog.mjs) streams the fixed ranges once in their original order. Each byte updates the original digest and its own part's digest. It refuses publication unless the complete stream matches the [existing authority](../segments/catalog.json). The new [catalog](catalog.json) commits to this parent, the transfer geometry and ordered child identities. The loader's [measured exact transfer extent](../placement/observations.json) supplies the partition size. The compiler preserves gaps and short tails. The 69 tasks in this release follow from those inputs. They impose no limit on the model or its context.

The [browser binding](../../tools/extent-team/site.mjs) schedules larger parts first through the existing activation resolver and evidence pool. A lane receives one Blob slice handle, streams it through the existing SIMD verifier and must return the exact length and digest before its next assignment. The issuing task owns the coordinate. A failed or withdrawn lane is terminated. Idle workers retire when the last activation finishes. The snapshot becomes admissible only after every part succeeds. This change leaves per-frame verification, the weight reader, routed experts, row proofs, model execution WASM and numerical worker intact.

## Browser evidence

[Chromium](chromium.json) admitted two consumers of one immutable snapshot. One withdrew. The other completed all 69 proof jobs, using 12 workers. Reopening the same immutable Blobs required zero new proof jobs. Reopening the Files verified all 69 parts again. A mutation of the final byte of the 192-byte tail failed admission. A clean File subsequently passed. The trial recorded 49 workers created and 49 terminated across all cases. It counted worker lifetimes and requested bytes. Browser memory reclamation, internal stream buffers and physical disk traffic were not measured.

[Full trials](pairs.json) evaluated the same 48 uncached positions and generated one token with matching reported scores, using both orders on one host. Durations below are seconds. Verification occurs inside readiness. Readiness and inference both occur inside wall time.

| Startup | Verification | Ready | Inference | Wall |
|---|---:|---:|---:|---:|
| Partitioned | 1.19 | 15.35 | 44.98 | 61.40 |
| Prior | 4.37 | 18.81 | 43.56 | 63.28 |
| Prior | 5.76 | 20.52 | 165.35 | 186.79 |
| Partitioned | 1.54 | 16.02 | 49.22 | 66.20 |

The separate [verification-only comparison](startup.json) ran four more fresh Chromium processes. The prior verifier took 5.57 and 4.72 seconds, and the partitioned verifier took 1.50 and 1.80 seconds. The mean fell from 5.15 to 1.65 seconds on this machine.

Host contention varied substantially, especially during the third run. The change targets activation. These observations do not establish a generation speedup. Each run verified 2,174,280,000 fixed bytes, read 2,162,275,860 loader bytes and reported 4,743,311,484 logical bytes during inference. Verified bytes, loader traffic and first-use routing are distinct measurements. Partitioning leaves each total unchanged.

## Reproduction

Use the prepared Wllama source tree from the browser release, the local checkpoint shards and a fresh temporary directory. The trials use local Chromium file inputs and exclude model discovery and downloads.

```sh
node --test test/activation.test.mjs test/extent-team.test.mjs
work=$(mktemp -d)
bash tools/extent-team/qualify.sh "$WLLAMA_ROOT" "$work"
node tools/extent-team/verify.mjs prism/extent-team
```

The qualification script builds a candidate under the supplied scratch directory. The last command verifies the checked-in deployment and receipts. Prism Console checks the dependency graph. The [lifecycle results](lifecycle.json) and [withdrawal check](withdraw.json) establish numerical and cancellation evidence separately.
