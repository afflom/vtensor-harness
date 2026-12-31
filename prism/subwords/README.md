# Exact partial sums on Linux and in the browser

RC 12 lowers the same [ordered equations](../../native/equations/domain.json) as [RC 11](../lanes/README.md). Both hosts now derive the physical representation of a partial sum from the finite operand domain. The input checks, row producers, state writes, carry law and final rounding still come from the admitted program. The browser and Linux row programs differ, but both produce [the same reducer](numerical.json).

## What the consumer can observe

A finite binary32 factor has at most 24 significant bits. After the original exponent adjustment, each exponent lies in 0 through 253. Their sum fits in 0 through 506. The [compiler](../../native/subwords/lower.mjs) narrows stored exponents only after validation and widens both before adding.

For exponent sum `e`, the original signed product contributes at bit `e % word` of bin `floor(e / word)`. The compiler partitions each word by the widest power-of-two divisor allowing multiple worst-case products in a signed product word. The low shift is `e % width`. The aligned high shift is `width * (floor(e / width) % ratio)`. The two shifts add to the original shift at every reachable coordinate. This lets the reducer postpone the high shift until it combines the exact signed sums. There is no intermediate floating-point rounding.

For these operands the width is 8 and the cells span 64 coordinates. At worst each term has magnitude `(2^24 - 1)^2 * 2^7`. Exactly 256 such terms fit in a signed 64-bit cell. This bound applies even when every term has the same sign and lands in the same cell. Carry propagation repeats at the derived boundary for longer input. The [independent check](../../tools/subwords/verify.mjs) also bounds the wide merge with a retained word and incoming signed carry.

The direct representation costs one wide addition per term. Expanding the cells costs one wide addition per cell and uses 512 temporary bytes. The generated code uses cells only when they reduce the wide addition count. A short head reduction or short tail therefore requires no cell initialization. This comparison establishes work saved in wide additions. Elapsed time must be measured independently.

The [boundary suite](../../tools/subwords/edges.rs) uses checked arithmetic on both targets. It compares binary32 output bits or rejection against RC 11 at every finite exponent pair, both sides of each representation boundary, opposite runs followed by the least subnormal, and nonfinite input before, at and after a carry. See the [numerical checks](numerical.json), [paired observations](comparison.json) and [Console receipt](equivalence.json).

## Measurements against RC 11

The [Neon review](../../.agents/skills/prism-host-performance/SKILL.md) raised the integer width and producer fusion questions. The existing RC 10 fused traversal had already lost time in projection. This trial keeps the RC 11 row boundaries, derives the cell bound from the maximum coefficient and checks both sizes adjacent to the model width. The production ABI tests cover projected and replayed state and both broadcast and diagonal decay. The totals below combine equal work in both orders. Compilation was active during these isolated measurements.

| Paired row work | RC 11 | RC 12 | Time saved |
| --- | ---: | ---: | ---: |
| Linux projection | 747.39 ms | 601.83 ms | 19.5% |
| Linux replay | 408.11 ms | 322.91 ms | 20.9% |
| WASM projection | 1313.10 ms | 974.57 ms | 25.8% |
| WASM replay | 739.56 ms | 530.53 ms | 28.3% |

In [four independent Chromium sessions](comparison.json), the complete worker took 46.08 s, 43.52 s, 42.24 s and 47.52 s in RC 11, RC 12, RC 12, RC 11 order. Mean time fell from **46.80 s to 42.88 s** (8.4%). Each session used 12 workers and 48 uncached prompt positions, generated one token, matched the reference scores and read 4,702,654,128 checkpoint bytes. The small sample and changing host load limit generalization. The worker used local checkpoint shards, excluding model discovery and acquisition. The Pages release checks cover the worker, module and site assets independently.

[Chromium qualification](browser.json) also checked replay, resampling, prefix extension and generation. The single input with eight generated tokens took 13.36 s. The separate single 48-position prefill measurement took 32.00 s. Those are individual observations, excluded from the paired estimates.

[Linux service](result.json) qualification used a 2,663,305,216-byte memory limit for the cold structured request. It processed 49 prompt positions and generated seven tokens. It returned the correct JSON in **49.43 s** compared with **42.37 s** in the earlier RC 11 record. The exact repeat settled with zero new prompt positions and zero generated tokens. These service measurements are historical comparisons under different loads, with no demonstrated improvement in cold Linux latency.

| Linux service workload | RC 11 | RC 12 |
| --- | ---: | ---: |
| Isolated 48-position prompt, five generated | 13.47 s | 21.83 s |
| Same prompt with another active request | 22.78 s | 31.74 s |
| Isolated single position, two generated | 2.13 s | 4.20 s |
| Single position with another active request | 7.47 s | 8.37 s |

All four [candidate outputs](result.json) matched the [prior outputs](../lanes/result.json). Work outside the reducer remains significant. The isolated 48-position request recorded 64,475,136 read bytes compared with 180,224 previously. With concurrent demand the same request recorded 3,901,075,456 read bytes and 660,478 major faults. These are host counters. They cannot identify redundant weight transfers or isolate the effect of the new code.

The [restart test](probe.json) recovered nine positions, evaluated one and agreed with both live and fresh execution. The reopened request took 1.24 s and full evaluation took 3.71 s. The release preserves individual causal histories. It does not establish joint arithmetic execution across independent workers.

## Reproduction

Use disposable trees and the [RC 11 build inputs](../lanes/README.md). The Linux build authenticates the prior binary. The browser build must start with the matching RC 11 WASM linked from the prepared tree. It retains that module as the comparison control. Stage only in a clean release checkout.

```sh
bash tools/subwords/build.sh "$native" "$rc11_binary"
bash tools/lanes/browser.sh "$web"
bash tools/subwords/browser.sh "$web"
bash tools/equations/site.sh "$web"
bash pages/stage.sh "$web"
bash tools/subwords/qualify.sh "$native" "$web" "$evidence"
```

Verify the published records, reproduce the source tree and compare the recorded service and worker observations.

```sh
node tools/subwords/verify.mjs prism/subwords
node tools/subwords/materialize.mjs "$new_directory"
node .agents/skills/prism-host-performance/scripts/observations.mjs prism/lanes prism/subwords
```

The stream receipt authenticates the archived [indexed compiler source](../stream/indexed.mjs.txt) from [the RC 11 release](https://github.com/afflom/vtensor-harness/commit/07b85ac). The live compiler must also reproduce the same laws from the admitted decoder. This permits independent evolution of the bare-metal cursor without invalidating historical evidence. Production and decoder release checks run via `node tools/qualify-release.mjs seal`.
