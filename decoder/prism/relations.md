# Execution by dependency

The decoder compiler has two representations of a computation. The mathematical expression binds ordered operands, reduction domains, state successors and numerical laws. The [physical schedule](../src/prism/realizations.mjs) follows these edges to select executable operations. Step numbers distinguish occurrences of the same value so each workspace survives through its final consumer.

* A gated delta writer joins its readout through the exact state edge. If the query is produced later, the writer waits for it. Each joined pair has its own result slot. A missing or ambiguous readout fails admission.
* The hyper-connection operation follows the ordered sigmoid, product, view, sum and scale dependencies. It verifies axis incidence and exclusive use before combining them. A request to observe an intermediate expands its chain. Other chains can still use the combined operation.
* A coefficient-domain gate product can consume a sigmoid separated from its product by other work. A second consumer keeps the sigmoid available. The schedule derives demand, workspace release and phase reuse distances from the selected edges.

## Real-weight comparison

[The trial](../tools/relation-trial.mjs) recompiles two [reordered expressions](../tools/relinearize.mjs) through the same indexed language. It checks each operation identity, the transition definition, the physical binding and every recorded intermediate against the earlier order. It also compares each intermediate byte against separately executed C++ reference graphs using GGML decoding and the pinned vTensor activation library. Both sides share numerical definitions. This is a test of the admitted implementations on these operands.

| Layer | Positions | Intermediate words | State carried into the next position |
| --- | ---: | ---: | --- |
| Qwen recurrent | 5 | 4,107,810 | Convolution history and gated delta matrix |
| Muse attention | 5 | 780,480 | Key and value history |

The Qwen fixture inserts independent work inside both hyper-connection chains and computes the query after the declared update. The Muse fixture computes its gate early and interleaves value and query work. Both preserve their original mathematical identities.

At every position the expanded and fused executions must produce the same complete manifest address and the same numerical state address. The fused run restores the stored extents, releases its original successor and continues from the restored successor. All ten restorations incurred zero projection products and zero operand reads. State reads are measured separately in [the evidence](relations.json). The raw text and operand handoff comparisons exercise the complete main Qwen text path. Full-model Muse inference and physical browser performance remain outside these layer measurements.

## Reproduce

In the extracted package with its dependencies installed, use the authenticated operand directory from the [layer comparison](decoder.md), the prepared native build directory containing `llama.cpp` and `build/bin`, and the pinned vTensor provider.

```sh
bash tools/check-relations.sh "$weights" "$native" "$provider" > observed.json
cmp prism/relations.json observed.json
```

The release tests also exercise the observer, attention window wraparound and cross-order checkpoint recovery with in-memory operands. They run independently of the native fixture.
