# What can be eliminated before fetching an expert?

On the [48-position browser prompt](prefill.json), all 45,330,432 routed coefficient blocks had an input that could distinguish different contents. Even so, 47,135,588,352 scalar products admit an exact expression with 11,348,736,000 nontrivial scalar multiplications. This separates a change in arithmetic from a change in physical demand.

## The executable expression

The [compiler](../obligations/magnitude.mjs) factors an integer block by the absolute values in its varying input. For each nonzero magnitude m, form the sum of the corresponding coefficients, reversing each sign where its activation code is negative. Multiply that sum by m once. Magnitude one needs only addition. This preserves the pairing of lanes. Distinct positions with the same magnitude can have different weights.

The partition depends on the input column and block. Neither the output row nor the expert's address enters the partition. The coefficient sums additionally require that row's decoded coefficients. The scale and ordered floating-point fold still belong to the row. No equivalence across different scales, floating-point reductions, or causal states is assumed.

The admitted IQ3 codecs yield a maximum absolute scaled coefficient of 1,922. A 256-lane sum is bounded by 492,032 and the entire integer result by 62,980,096, including activation code −128. These bounds also cover partial sums in any order. The compiler checks them against the existing scaled arithmetic certificate before generating the comparison. Each block keeps its original floating-point scale multiplication. Each row keeps its block order and final normalization.

| Disjoint terms in the original dot products | Count |
| --- | ---: |
| Zero activation | 1,761,497,088 |
| Additional occurrences of a nonzero magnitude | 33,841,559,552 |
| Magnitude-one sums | 183,795,712 |
| Other sums multiplied by their magnitude | 11,348,736,000 |

These counts describe one factorization. They do not establish a minimum circuit, a count of machine instructions, or a latency reduction. The grouped implementation still decodes coefficients, initializes sums, scatters signed contributions, scans support and performs reductions. Direct SIMD processes several lanes per instruction.

## Where information is still required

Before the first gather in each of 120 routed projections, the owner read the disclosed route and converted inputs after the conversion barrier. It counted 11,067 expert demands and 44,952 routed columns. All 184,123,392 block applications had at least one nonzero code. The [table analysis](support.json) found a pair of legal grid entries for every coordinate of both IQ3 dictionaries. Each pair differs in that coordinate alone. With signs and odd factors fixed, substituting this pair changes the integer result for any nonzero code on that coordinate. Thus the activation alone cannot establish that a whole coefficient block is irrelevant for this prompt.

The argument concerns dependence across admissible operands. It places no lower bound on bytes for a specific checkpoint with verified side information, a previously computed result, or a different encoding. The first reads accounted for 4,702,642,176 bytes and row proofs for 40,669,308 bytes. Within-request and prior-request rereads both contributed zero. These are reader counters, independent of disk caching.

## Evidence and scope

The [diagnostic image](binding.json) rebuilt the selected WASM byte for byte first. Chromium ran a fresh local-checkpoint request with twelve workers. For each routed tile the generated Rust comparison constructed its own partition, checked every grouped integer against a direct dot and compared all 46,030,848 normalized rows by floating-point bits before publication. The reference continued to supply the downstream values. Ordered operand digest, usage and the reported top scores matched. The 71.09 s diagnostic clock includes both calculations and verification. The [Console receipt](equivalence.json) binds the sources, evidence and dependencies. Numerical equality was checked in the browser.

The selected Pages worker remains unchanged. The diagnostic requires access to original IQ3 bytes and does not qualify a rank-only path, other workloads, public model discovery, or a faster execution plan. A useful next comparison would price compressed, shared coefficient sums including their construction, movement, lookup and displacement against direct SIMD on the same inputs.

With the repository toolchain active, run `bash tools/quotient/qualify.sh PREPARED_WLLAMA EMPTY_SCRATCH` using the installed checkpoint and full Git history. To check the recorded evidence offline, run `node tools/quotient/verify.mjs prism/quotient` and `node --test test/browser-quotient*.test.mjs`.

## Standalone execution cost

The [second lowering](../../tools/quotient/team.mjs) removes the reference dot, row comparison and census. Each row tile partitions the activation once per input column and block. It decodes each weight once for all active columns of that tile. The resulting ordered sums directly supply the next operation. Only original IQ3 views are admitted by this executable trial.

| [Fresh Chromium launches](trials.json) | Inference | Whole launch |
| --- | ---: | ---: |
| Grouped first | 90.80 s | 103.48 s |
| Control second | 34.37 s | 48.40 s |
| Control first | 40.16 s | 53.89 s |
| Grouped second | 76.08 s | 90.68 s |

All four launches had identical ordered operands, reported top scores, token usage, 4,743,311,484 reader bytes and 3,604,480 peak transport bytes. Peak accounted runtime storage was 2,921,508,736 bytes for grouped execution and at most 2,921,600,264 for control. This accounting excludes unmanaged browser and compiler storage. Each run records host pressure. Two pairs on one busy machine cannot predict timings on other devices.

The [existing comparator](price.json) rejects the change on both clocks. The grouped expression still visits every lane for accumulation, and replaces vector dot operations with indexed updates and a second reduction. The timings measure the combined effect of this implementation. They do not isolate the cost of any one instruction. Keep direct SIMD. To address first reads, test whether a verified representation of the actual coefficients or a reusable result resolves a dependency without visiting its original bytes. Reordering the same reads cannot do so on this trace.

After the comparison build above, run `bash tools/quotient/measure.sh PREPARED_WLLAMA SAME_SCRATCH` to obtain a new pair in each order. Run `node tools/quotient/price.mjs prism/quotient` to verify the recorded [cost receipt](timing.json).
