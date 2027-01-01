# What can be prepared before an input arrives?

The [binding observer](../../tools/residence/compile.mjs) takes the admitted expressions and weight ports from the text graph. A selection affects an operand only when it indexes one of that operand's axes. One unconditional use suffices to cover a shared operand. The [result](demand.json) gives physical intervals on each original shard. It leaves all request-dependent indices unresolved.

| Bound operands | Count | Bytes |
| --- | ---: | ---: |
| Full use in the expression | 760 | 1,843,401,216 |
| Indexed uses only | 122 | 16,202,025,984 |
| Deferred outside this graph | 30 | 486,792,192 |

This calculation describes graph demand. It confers no retention rights. A full use can still have a shorter physical lifetime than the model. The native and browser trials measure physical behavior separately.

## Browser activation

The [coverage check](../../tools/residence/coverage.mjs) reproduced the released loader trace on the Chromium file fixture. It checked the existing digest of all 658 ordered payloads and views and translated the new GGUF headers back to the bound operands. The browser fixture supplies the actual local shards. It does not exercise website discovery or network downloads.

| [Frame intersections](coverage.json) | Bytes delivered | Distinct bytes |
| --- | ---: | ---: |
| Headers | 22,015,380 | 11,007,648 |
| Full-use operands | 2,041,347,820 | 1,843,401,216 |
| Indexed operands | 288,161,408 | 287,113,024 |
| Deferred operands | 0 | 0 |

The loader requested 210,002,720 bytes more than once. It also loaded the 286,064,640-byte token embedding table in full. The two costs have different causes. A read spanning multiple operands contributes one intersection per operand. These counts exclude generation and physical disk traffic.

## Linux activation

The [candidate verifier](../../native/residence/realize.mjs) mapped the three unconditional intervals directly for hashing. It continued hashing the other bytes through ordered reads on the same descriptor. All four passes verified the same 18,543,226,176 bytes and model root. This comparison tests the cost of producing a verification receipt. It does not establish an immutable execution lease on the mapped pages.

| [Order](pairs.json) | RC 20 verifier | Mapped intervals |
| --- | ---: | ---: |
| Control first | 78.15 s | 20.63 s |
| Candidate first | 19.46 s | 22.87 s |

The first pass began with only 829 MB of full-use pages present. Both final passes ended with 1.63 GB present. The process read counters fell by about 1.84 GB with the candidate. Storage traffic and elapsed time did not consistently fall. The service retains its existing verifier. Page presence can change immediately after observation. These samples cannot justify pinning or prefetching the full ranges.

## Reproduction

Run `node tools/residence/verify.mjs prism/residence` to check the receipt. For a fresh comparison, use `bash tools/residence/reproduce.sh "$new_directory" "$rc20" "$crate" "$browser"` with the verified RC 20 executable, its pinned BLAKE3 crate, the [assembled browser tree](../../tools/factors/reproduce.sh) and the complete local model. The fresh trial verifies its receipts independently of the original timings. The archived [Prism flow](equivalence.json) binds the recorded observations and source identities.
