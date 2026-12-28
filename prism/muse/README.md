# Independent dense import

The [metadata](headers.json) comes from the publisher's [pinned configuration](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B/blob/4bc2b4050e6e7ea0d989131dbe55d7eb5b1a72aa/config.json), [weight index](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B/blob/4bc2b4050e6e7ea0d989131dbe55d7eb5b1a72aa/model.safetensors.index.json) and the JSON headers of all twelve shards at that revision. The importer retrieved 179,376 bytes of shard headers including the length prefixes. The publisher's file digests identify the intended backing. Local verification covers the headers and their consistency. It does not attest to the unread tensor payload.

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

Each template exposes the same four provider obligations. A candidate needs independently verified receipts for its math, index mappings, representation access and execution. The [tests](../../test/muse.test.mjs) use isolated evidence fixtures to check rejection and acceptance. They confer no execution authority. The [separate numerical comparison](../decoder.md) verifies intermediates, the KV successor and continuation for layer zero against the second shard. It covers one arithmetic profile. The [text adapter](../../src/prism/text.mjs) composes the 52 layer bindings with the token table, final normalization, readout and optional greedy selection. The generation fixture uses a reduced two-layer model. Tokenization, media processing and end-to-end generation with the full Muse weights remain unverified. The shipped application continues serving Qwen only.

To refresh the metadata at its exact revision, run the following at the repository root. This reads only public metadata and byte ranges for headers. Any change to the receipt requires updated release evidence.

```sh
python3 tools/muse-headers.py meta-models/Muse-Glimmer-1.5-30B 4bc2b4050e6e7ea0d989131dbe55d7eb5b1a72aa > .local/muse-headers.json
cmp .local/muse-headers.json prism/muse/headers.json
node tools/import-muse.mjs | cmp - prism/muse/architecture.json
```
