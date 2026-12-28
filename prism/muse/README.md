# Independent dense import

The [metadata](headers.json) comes from the publisher's [pinned configuration](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B/blob/4bc2b4050e6e7ea0d989131dbe55d7eb5b1a72aa/config.json), [weight index](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B/blob/4bc2b4050e6e7ea0d989131dbe55d7eb5b1a72aa/model.safetensors.index.json) and the JSON headers of all twelve shards at that revision. The importer retrieved 179,376 bytes of shard headers including the length prefixes. The publisher's file digests identify the intended backing. The metadata importer checks header consistency. The separate text comparison verifies every complete shard against its pinned digest before numerical use.

Run `node tools/import-muse.mjs` to recreate the [architecture receipt](architecture.json) offline. Each of the 1,436 tensors must be used, have the expected dimensions and codec, and occupy an exact, non-overlapping interval. The adapter validates the complete 59,553,253,376 bytes of declared BF16 extents, representing 29,776,626,688 parameters.

| Template | Instances | Weight ports per instance |
| --- | ---: | ---: |
| Patch projection, position embedding and normalization | 1 | 4 |
| Vision attention, residual and dense FFN | 50 | 16 |
| Visual merge, adapter and language projection | 1 | 5 |
| Token embedding and media insertion | 1 | 1 |
| Causal grouped attention, gate, residual and dense FFN | 52 | 12 |
| Final normalization and vocabulary readout | 1 | 2 |

The [adapter](../../tools/import-muse.mjs) translates model conventions into the same indexed language as [the Qwen routed branch](../transform.json). The structural definition keeps ordered edges and axis relations. The binding stores the parameter addresses and actual configuration, including the per-layer attention schedule. The shared compiler sees six templates. Binding checks each instance independently.

Each template exposes the same four provider obligations. A candidate needs independently verified receipts for its math, index mappings, representation access and execution. The [tests](../../test/muse.test.mjs) use isolated evidence fixtures to check rejection and acceptance. They confer no execution authority. The [separate numerical comparison](../decoder.md) verifies intermediates, the KV successor and continuation for layer zero against the second shard. It covers one arithmetic profile. The [text adapter](../../src/prism/text.mjs) composes the 52 layer bindings with the token table, final normalization, readout and optional greedy selection. A reduced two-layer fixture checks branching. The complete text comparison below starts from a token ID. Tokenization and media processing remain unverified. The shipped application continues serving Qwen only.

To refresh the metadata at its exact revision, run the following at the repository root. This reads only public metadata and byte ranges for headers. Any change to the receipt requires updated release evidence.

```sh
python3 tools/muse-headers.py meta-models/Muse-Glimmer-1.5-30B 4bc2b4050e6e7ea0d989131dbe55d7eb5b1a72aa > .local/muse-headers.json
cmp .local/muse-headers.json prism/muse/headers.json
node tools/import-muse.mjs | cmp - prism/muse/architecture.json
```
## Complete text comparison

Run `npm run muse:check -- SHARD_DIRECTORY` with the twelve pinned safetensors shards. The check requires the Rust WASM toolchain used by the [layer comparison](../decoder.md#reproduce), a C++20 compiler and the zstd development library. It rebuilds and compares the guest, runs an independent [C++ evaluator](../../tools/muse-reference.cpp) and checks [Prism's outputs](../../tools/muse-trajectory.mjs) byte by byte before comparing the resulting numerical receipt to the published one.

The [reader](../../tools/extent-reader.mjs) also supports independently framed shards. To prepare one, run `bash tools/pack-muse.sh DESTINATION SHARD_NAME < SOURCE/SHARD_NAME` with the original filename. Keep one representation per shard in the directory passed to the checker. The frame index addresses logical offsets in the original bytes. Both encodings use the same source identity. Authentication and execution use the same open descriptors. The reader revokes the lease when it closes.

Both evaluations start with the configured beginning-of-sequence token. Each feeds its own greedy prediction and causal state back twice. The check compares intermediate activations, KV updates, every vocabulary score and the predicted tokens. Repeating an identical live transition must return the same successor without further operand reads or projections. Closing the source must release the managed payloads and prevent further evaluation.
### Recorded run

These are v0.7.24 measurements. The [restart tests](../restart.md) use separate fixtures.

The [receipt](comparison.json) covers 627 text operands across 52 layers. All 5,019 observations (33,661,635 words) matched the independent ordered reference. The 809 remaining tensors belong to the structural import only. The [residency counters](residency.json) are cumulative. This table reports differences between successive samples.

| Input ID | Prediction | Words compared | Elapsed (s) | Placement (s) | Operand preparation (s) | Source bytes avoided |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 200000 | 15 | 11,217,217 | 173.82 | 0.95 | 128.29 | 0 |
| 15 | 220 | 11,220,545 | 192.95 | 32.23 | 129.34 | 412,622,848 |
| 220 | 703 | 11,223,873 | 189.65 | 37.24 | 118.76 | 2,464,777,216 |

The run used one raw shard and eleven framed shards. After authentication, the provider read 156,182,336,512 logical source bytes with 127,798,032,735 bytes of backing reads. The latter count includes compressed data and excludes OS cache effects. The graph served 2,877,400,064 encoded bytes from resident representations. Matrix transport used the admitted WASM destination directly. Frame decompression and diagnostic outputs still require separate memory.

Managed payload peaked at 4,292,027,127 bytes within a 4,292,078,415-byte grant. WASM linear memory reached 4,294,967,296 bytes. Neither number bounds total process memory. Elapsed times include comparisons. Across all three positions, placement took 70.42 seconds compared with 710.13 in v0.7.23. Total evaluation time was 556.42 seconds compared with 1410.57 previously. The numerical receipts are identical. These are single observations on a shared host. Loading, source authentication and reference generation are excluded. This path remains experimental.
