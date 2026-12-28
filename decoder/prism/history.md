# Causal convolution over shared rows

The Qwen decoder and the token-conditioning stage now use the same [compiled convolution](../tools/derive-rows.mjs). The incoming row, its filter, the authorized predecessor and the sampling stride determine the result. The writer of the next state must consume the same incoming value and state slot as the convolution. [Binding](../src/prism/transition.mjs) checks these dependencies before evaluating the graph.

## Arithmetic and dependency order

For a filter with K taps and stride S, the logical predecessor contains (K − 1) × S rows, oldest first. Tap j selects row j × S for j below K − 1. The last tap uses the incoming row. After the reduction, the writer advances by one row. Advancing by S rows would lose inputs needed by subsequent positions.

The [compiler](../tools/row-algebra.mjs) lowers a free channel axis and a bound time axis. Each output starts at positive zero. Each product and addition rounds separately to binary32. The generated loop resolves one tap at a time and advances every independent channel before visiting the next tap. It never changes the order of the products in a channel. A binary64 sum cannot be scheduled into a binary32 accumulator under this rule.

The same row language now handles probability selection and normalization, weighted post-normalization, signed roots, a sigmoid product and the Muse tanh readout operation. The selected probability sum has separate ordered-binary32 and wide-accumulator definitions. Only the latter applies the binary16 minimum-normal denominator bound.

## Ownership and portability

The [history provider](../src/prism/history.mjs) reserves space in the projection provider's common residency account before copying a new input row. A successor holds references to the rows that still matter. Earlier branches retain their own references. The last owner releases the charge, including when a partial evaluation fails. Initial positive-zero rows require no payload. Negative zero survives serialization.

The private state is segmented. Observers declare which arrays they consume. A request for history receives an independent snapshot. [Checkpoint export](../src/prism/continuation.mjs) uses the established little-endian binary32 sequence in chronological order. An imported checkpoint is verified before use. Its logical history can be split back into independent rows. Reconfirming the authorized root reuses its publication evidence. The [previous flat run](history-control.json), [current restart](semantic-restart.json) and [mixed runtime](mixed-restart.json) check the same future-state identities.

The residency counters cover row payloads. They exclude JavaScript reference arrays, the observer's private snapshots, external storage, verification buffers and temporary canonical bytes at the checkpoint boundary. Export still writes a chronological view for a changed history. Restoring a flat payload still transfers and verifies it.

## Five-position Qwen comparison

The [complete trace](semantic-trunk.json) includes the main decoder's 30 recurrent layers and one token-conditioning stage. The model supplies the number of taps and the stride. The earlier implementation allocated a full shifted row array at every successor. The table counts history payloads only.

| Quantity | Bytes |
| --- | ---: |
| Logical successor histories | 16,220,160 |
| Incoming rows copied into state | 5,079,040 |
| Earlier rows referenced again | 7,208,960 |
| Initial zeros kept implicit | 3,932,160 |
| Peak live history payload | 4,096,000 |
| Contiguous history snapshots requested during trace | 0 |
| Live payload after release | 0 |

This eliminated 68.7% of the writes used to construct the history arrays in this trajectory. The proportion depends on the filter geometry. It excludes the recurrent matrices, attention, projection traffic and all other decoder work.

The [layer comparison](history-costs.json) checks every convolution output and chronological state against the independent native reference at each of five positions. Flat construction wrote 491,520 bytes and the shared version wrote 163,840 bytes. The first flat and shared passes took 7.04 and 14.16 ms. Reversing the order gave 2.08 ms for shared and 3.17 ms for flat. In the clean repeat the first flat and shared passes took 4.57 and 9.59 ms. Reversing the order gave 1.01 ms for shared and 1.40 ms for flat. The timed region includes computation, advancement and release of the prior handle. It excludes diagnostic snapshots and equality checks. These short runs are sensitive to runtime warm-up and host contention. They provide no evidence of a reliable chat latency improvement.

## Reproduction

Run `node test/history.test.mjs` and `node test/rows.test.mjs`. The tests include arbitrary dilation fixtures, a one-tap filter, shared branches, insufficient capacity, signed zero, probability rounding and executable generation. The [clean numerical procedure](numerical-continuity.md#reproduction-and-limits) runs `tools/measure-history.mjs` on native inputs, verifies both traversal orders and checks the complete text trajectory and process restarts. The comparison executor uses the local WASM guests. This trial does not exercise a deployed browser, a physical board or the installed service.
