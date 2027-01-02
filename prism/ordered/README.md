# Price a browser placement by the complete session

**Keep the published image loader.** Ordered files reached readiness sooner in every measured launch. The mean time from selection to answer also fell, but that result depends on the final pair. The [comparison](decision.json) denied a performance release. The [offline bundle](../offline/README.md) and Pages app still use their existing image contract.

## What the model actually read

The [traffic compiler](../obligations/traffic.mjs) reconciles the numerical worker’s existing counters for a fresh reader. It separates resident operand visits from physical reads, checks first reads against proof jobs and separates fresh expert bytes from repeated transport. The [records](traffic.json) are independent of the wall clocks.

| Observation | [48-position prompt](prefill.json) | [75-position generation](stream.json) |
| --- | ---: | ---: |
| Reader bytes | 4,743,311,484 | 7,757,623,826 |
| Expert bytes read for the first time | 4,702,642,176 | 6,190,891,008 |
| Repeated expert bytes | 0 | 1,488,281,600 |
| Other reader bytes | 40,669,308 | 78,451,218 |
| First expert reads | 11,067 | 14,568 |
| Repeat expert reads | 0 | 3,529 |
| Resident expert visits | 0 | 6,182 |
| Routed multiply-accumulates | 47,135,588,352 | 85,714,796,544 |
| Runtime peak bytes | 2,921,844,784 | 2,921,974,592 |

Every expert read in the 48-position trial introduced a distinct payload identity. There were no repeated expert bytes for a larger retention pool to eliminate in this trial. This says nothing about the irreducible information content of those payloads, or whether smaller equivalent numerical representations exist. Multiplication counts describe the admitted algebra. They do not measure CPU instructions.

In the longer trial, restoring already proved bytes and serving held operands are distinct events. The reread total is an upper bound on removable expert traffic under unlimited compatible residency. Proving the payload once does not make its bytes resident. Neither count establishes that preserving it would repay the cost of displacing another representation.

## Derivation

The [placement expression](../obligations/ordered.mjs) applies the shared volume compiler to each complete source. When every source maps to a single whole-file extent, the [adapter](../../src/prism/ordered-source.mjs) can borrow the original file handles in manifest order. The compiled snapshot uses the release ABI. Names establish coordinates only. The original fixed, row and expert verifiers remain mandatory. Both arms use the released numerical worker and WASM. The [full comparison](projection.json) checked every projected byte and source digest before the paired trials. The harness certificate records that comparison. The application does not use it to grant access.

[Placement accounting](placement.json) separates logical checkpoint length, representation file lengths and mount metadata. The direct placement requires no 32,227-slice reconstruction and no catalog or external header reads. It still needs the original 18,543,226,176 bytes. File length excludes filesystem allocation details. The trial used temporary links to existing inputs on one filesystem. A machine holding only a shared image would have to recover the original sources before using this representation.

The [fixture](snapshot.json) changed a file’s contents and modification time after selection. Chromium rejected reads through the previously issued File, slice and composite Blob. Reopening saw the new content. Deletion made the new handles unreadable. This is evidence about this Chromium version and these changes only. The trial does not establish filesystem immutability. Keep backing files unchanged during an active grant. No proof transfers to the next selection.

## Whole-session comparison

Four clean Chromium sessions per arm used the same public question after disabling networking. The control served the exact published files. The candidate served a freshly compiled application. Both returned the requested expression. The [numerical stream](stream.json) also reproduced the unwanted Markdown fences. Signature means visible code, excluding placeholder text.

| Mean seconds | Published volume | Ordered files |
| --- | ---: | ---: |
| Selection to ready | 15.21 | 9.77 |
| Selection to visible code | 68.00 | 60.16 |
| Selection to completion | 77.40 | 70.35 |
| Submission to visible code | 52.79 | 50.38 |
| Submission to completion | 62.19 | 60.58 |
| Whole launch | 81.86 | 75.11 |

The [protocol](protocol.json) bound the first block, reversed order, code and decision rule before confirmation. The delivery gate requires a gain with no regression on all four delivery clocks in the reversed block, pooled observations and each leave-one-pair-out comparison. Omitting the final adjacent pair gives 74.70 versus 75.61 seconds through completion and 79.10 versus 80.42 seconds per launch. Separate submitted clocks show that post-signature time also increased on average. Contention varied during the trials. They cannot establish a general throughput gain.

The mean Linux input block count per accounted launch rose from 6,654,900 to 21,172,798. The mean output block count was 17,163,414 versus 17,206,484. These are reaped process counters across the measured jobs. They include other browser work and are neither model reader bytes nor a direct measure of physical device traffic. The time sums for those jobs were 138.67 and 128.86 CPU seconds across four launches per arm. CPU time overlaps waiting and wall time.

## How much peak occupancy would zero expert rereads require?

The [lifetime check](../../tools/ordered/bounds.mjs) replays a **different** [recorded browser trace](../incidence/trace.json) with 1,519,861,760 repeat expert bytes. It groups exactly the same visits three ways. Each unique encoded payload stays live from its first through last use, including intervening selections. Coarser groups make all their operands simultaneous for that group. There is no change to arithmetic or visit order. The [bounds](bounds.json) use the browser trace’s reported pool capacity of 1,372,927,120 bytes.

| Release granularity | Events | Peak live expert bytes | Pool capacity minus peak |
| --- | ---: | ---: | ---: |
| Individual gather | 3,084 | 1,351,311,360 | +21,615,760 |
| Entire projection | 1,560 | 1,375,682,560 | −2,755,440 |
| Entire routed family | 520 | 1,432,682,496 | −59,755,376 |

The last two scopes cannot retain all these encoded payloads across the trace in the recorded pool. The first fits only in an idealized byte count. It leaves 21.62 MB before other occupants, alignment, fragmentation or any extra lifetime due to advance preparation. This calculation assumes the complete trace is known and each representation remains authorized. It cannot license a future read or justify predicting the next expert.

In particular, disclosing all dependencies of a routed family need not force simultaneous reservation. Preparation eligibility, ownership and the last numerical use are separate events. Releasing each borrow when its actual consumer finishes can reduce the peak, even with the same set of reads.

Run `node tools/ordered/bounds.mjs prism/ordered` to replay the independent [Console receipt](bounds-receipt.json).

## Reproduction

Run from the repository root with a [prepared browser tree](../shell/README.md), a verified shared image package, an empty directory on the original files’ filesystem, and the directory containing the original checkpoint files. The script only removes its temporary links. It requires Linux accounting and Console access to issue new receipts.

```sh
node tools/ordered/settle.mjs prism/ordered
bash tools/ordered/qualify.sh "$WLLAMA" "$MODEL_FOLDER" "$EMPTY_WORK" "$CHECKPOINT_DIR"
```

The [Console receipt](equivalence.json) binds the source identities, grant, measurements, damaged input and transfer checks, nine [lifecycle cases](lifecycle.json), [shared image compatibility](volume.json) and delivery decision. It establishes the submitted relationships. The local verifier checks the numerical and physical observations.
