# Shared preparation in the browser's grouped projections

The [browser profile](../live-columns/README.md) identified Q5_K as the most frequent named numerical leaf after first content. The published row programs prepared coefficients in one array, permuted them for the dot operation, then copied them into a second array. In the output matrix alone, a complete single-column traversal moves 248,320 × (2,048 / 256) × 512 = 1,017,118,720 bytes through that coefficient copy. This is internal WASM traffic. It measures neither disk reads nor how many bytes reach physical DRAM.

## One destination for each active visit

The [specialization](../../tools/coefficient-grant/lower.mjs) derives the constructor, producer loops and consumer from the existing Rust and the [interleaved coordinates](../interleave/README.md). The visiting operation owns a typed slot. The decoder fills it under an exclusive borrow. Only successful scale and extent checks expose it to the unchanged consumer. An immutable borrow serves all columns in the current strip. The next block can overwrite it after the last use. Every worker and concurrent visit has independent storage. No coefficient buffer crosses the JS boundary.

The permutation maps a complete half-group onto itself. Its earliest legal placement follows the last lane write in the group. Its other placement follows the complete block. The compiler times [both](group-rows.json) [orders](block-rows.json), checks equality of operand and output digests and [resolves placement](schedule.json) per encoding using the measured duration of a complete traversal of each disclosed shape. Both implementations consume the same numerical domain and preserve each column's reduction order. The schedule is a build-time result for the measured provider. It adds no run-time calibration step.

## Numerical and physical checks

The [standalone WASM test](../../tools/coefficient-grant/oracle.mjs) covers 66,048 activation cases across all three encodings and 327,680 binary16 scale cases, including rejection, nonzero prior storage, short inputs and subsequent reuse. The [linked test](rows.json) uses the [verified offline image](grant.json) and a deterministic activation fixture. It exercises one full matrix per distinct codec and shape, one slice for an expert family, and every column count through the first strip boundary plus one on the first row of each matrix. A total of 294,929 single-column and 1,976 shared-column outputs matched bit for bit.

The linked module contains no bulk copy instruction in any of the three visitors. The control contains four in total. The remaining stores, shuffles and register spills are separate costs. Each matrix had two timed single-column traversals per program, in opposite orders. Timings below sum the per-matrix means for each codec in the final linked comparison.

| Codec | Selected permutation | Control ms | Candidate ms |
| --- | --- | ---: | ---: |
| Q4_K | After each group | 41.07 | 33.59 |
| Q5_K | After each group | 498.76 | 443.68 |
| Q6_K | After each block | 8.13 | 6.47 |

These measurements isolate numerical execution in Node's WebAssembly engine. The whole browser comparison uses a separate clock and requires the [precommitted protocol](protocol.json). The isolated matrix mix does not predict model throughput.

## Reproduce

Use the [prepared Wllama tree](../shell/README.md), a verified offline model folder and an empty scratch directory. The first command rebuilds the published control, links the alternatives, checks the original image and requests Prism Console receipts for the dependency graphs. The second checks the published measurement record locally.

```sh
bash tools/coefficient-grant/qualify.sh "$WLLAMA" "$PACKAGE" "$WORK"
node tools/coefficient-grant/verify.mjs prism/coefficient-grant
```

## Browser comparison

Each launch used the same local image and a new Chromium instance with its ordinary shared-memory policy. The browser received the same worker and a different numerical WASM. No prompt positions were cached. Times start at inference. First content is the first nonblank content frame. The overall wall clock in the [decision](decision.json) also includes startup and teardown.

| Seconds | Control first pair | Candidate first pair | Control reverse pair | Candidate reverse pair |
| --- | ---: | ---: | ---: | ---: |
| 48 positions through one output | 20.41 | 19.56 | 19.52 | 19.70 |
| Stream through first content | 35.79 | 26.55 | 28.68 | 23.75 |
| 75 positions and 13 outputs | 49.90 | 39.85 | 43.33 | 35.41 |

In both prompt pairs the reader served 4,743,311,484 bytes and the routed projections performed 47,135,588,352 multiply-accumulates. In streaming, the corresponding means were 8,061,821,458 control and 7,793,898,002 candidate bytes, with the same 85,714,796,544 routed multiply-accumulates. Peak runtime occupancy was about 2.92 GB, with a separately measured transport peak of 3,604,480 bytes. These peaks can overlap. The small sample and variation in reader traffic preclude attributing the whole streaming difference to copy elimination.

**Keep the current Pages module.** The reverse prompt pair took 0.18 seconds longer in inference and 0.98 seconds longer on the full launch clock. The [Console receipt](equivalence.json) binds both launch orders, the unchanged ordered scores, streamed answer, [continuations](check-candidate-lifecycle.json) and rejection of corrupted and incomplete inputs. It records the measured release decision. Neither a lower isolated kernel cost nor an average gain overrides a failed comparison.
