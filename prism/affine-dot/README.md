# Exact browser dot products in translated coordinates

The [operand compiler](../obligations/affine-dot.mjs) derives an unsigned coordinate from the verified signed dictionary. The immutable table can be prepared when the module is built. Its contents depend only on the codec and ordered lane coordinates. At execution, each addressed weight block still needs its own verification, placement and lifetime grant. A shared group supplies the same coordinates to each incident column. A single consumer uses the existing borrowed block. Every activation retains its own scale and ordered floating point fold.

## Numerical contract

Let b be the largest magnitude in the admitted alphabet. Replace each signed coefficient w by u = w + b in the dictionary. For every pair of activation bytes x, the exact contribution is the dot product with u minus the dot product with a constant pair of b. The operation consumes the original signed activation, including −128. It requires no auxiliary activation sums, new checkpoint encoding or extra per-column allocation.

The [WebAssembly relaxed SIMD dot contract](https://github.com/WebAssembly/relaxed-simd/blob/main/proposals/relaxed-simd/Overview.md) admits different interpretations for second operands with the high bit set and for overflowing pair sums. The compiler checks both conditions. The current codec gives b = 62, a maximum translated byte of 124 and a maximum absolute raw pair result of 31,744. Each corrected pair has absolute value at most 15,872. The combined lane fits in a signed 16-bit word. The full scaled integer result has absolute value at most 62,980,096. Conversion to floating point occurs after the original integer reduction.

The optimizer can add the raw pair results before subtracting the offsets. A raw subtotal may wrap. The [linked check](../../tools/affine-dot/linked.mjs) binds offset terms to the same activation loads, extracts the linear reduction and checks its coefficients on every basis element. Addition and subtraction preserve residues modulo 2¹⁶. The final residue has a unique signed representative within the established bound before widening. A saturating intermediate addition or an early widening fails the check.

## Evidence

Both linked modules use the relaxed SIMD extension. The candidate replaces the entire 49,152-byte signed dictionary with one translated dictionary of the same size. No extra table remains. The standalone WASM oracle checked 512,256 lane results. The linked comparison matched 9,225,216 row outputs bit for bit. Both single and shared paths covered 190,464 finite binary16 cases each and rejected 12 representative nonfinite inputs each.

The isolated shared-column rows took 1,436 ms in aggregate against 2,176 ms for the released program across 228 shape comparisons. The compact entry point is only one of the provider's admissible programs. An isolated row time cannot establish how often it wins, or how long complete requests take.

[Console](protocol.json) committed the first launches and the reverse-order test before the second block. The [final receipt](equivalence.json) binds the compiler, linked numerical observations, launch commitments and selection. The [public counters](prices.json) provide per-launch measurements for independent replay of the price decision. Full checkpoint comparisons also require local artifacts. The launch clocks exclude UI rendering and initial model download. Reader bytes can include operating system cache hits. Runtime and transportation peaks are provider observations and may overlap.

## Release decision

**Keep the released image.** In 16 fresh launches with 12 workers on this host, the means favored the translation. Omitting one generation pair reversed the inference and wall comparisons. Two separate pair omissions reversed the prefill wall comparison. Host load varied, and the independently replayed decision requires every comparison to hold.

| Workload | Released inference | Candidate inference | Released wall | Candidate wall |
| --- | ---: | ---: | ---: | ---: |
| 48 input positions and one output | 23.797 s | 23.095 s | 32.940 s | 32.810 s |
| One input position and eight outputs | 14.179 s | 12.862 s | 24.344 s | 21.953 s |

Prefill still read 4,743,311,484 bytes and requested 47,135,588,352 logical multiply-accumulates over 11,604,590,592 coefficient positions. Both programs received 4,702,642,176 bytes of early operand preparation, 104 shares and the same peak transport capacity of 3,604,480 bytes. The peak measured runtime occupancy was about 2.92 GB in both cases. A faster shared arithmetic loop leaves the dependency on the original authenticated rows intact.

## Reproduction

Run `node --test test/browser-affine-dot*.test.mjs` with the repository toolchain and Rust's wasm32-unknown-unknown target. Run `node tools/affine-dot/verify.mjs prism/affine-dot` to verify the public price decision and receipts. With the prepared Wllama source tree, local checkpoint, Chromium and Console access, run `bash tools/affine-dot/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` to rebuild the control and candidate and collect fresh measurements.
