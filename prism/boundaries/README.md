# Browser activation by tensor extent

The [loader](../../tools/boundaries/site.mjs) uses the GGUF header already parsed for each rewritten immutable blob. It resolves the current operand by binary search. A fixed read can finish the current operand and include contiguous neighbors whose complete representations fit the request. Header reads stop at the first operand. A verified expert leaf requires its typed request. The caller's length and the original grant still bound the returned frame.

This preserves the existing ownership transfer, payload verification and per-view address. A short read returns the actual number of bytes to the native file reader. A large operand can span multiple transfers. There is no new cache or startup generation.

## Measurements

In the [Chromium trials](observations.json) the loader issued the same 658 requests at the same file, offset and requested length. The new plan shortened 290 responses. The other 368 retained their exact payload and view identities.

| Per activation | Released loader | Grouped complete operands |
| --- | ---: | ---: |
| Source bytes | 2,351,524,608 | 2,162,275,860 |
| Largest transfer | 33,554,432 B | 33,554,432 B |
| Identification time, candidate first | 22.04 s | 18.10 s |
| Identification time, control first | 13.95 s | 4.82 s |

The reduction of **189,248,748 bytes** was the same in both orders. These counters measure source reads through the browser loader. They do not measure network traffic, disk reads or total startup latency. The test used the released worker and WASM with the complete local checkpoint supplied through Chromium's file input. Timing varied with system load.

An initial trial that stopped at every tensor reduced source traffic to 2,151,481,236 bytes but increased requests to 817. Grouping whole neighbors preserved the released request count. The large token embedding table still loads in full.

## Correctness and limits

All nine [inference cases](lifecycle.json) matched the reference token scores, usage and view derivations. Repeat and resample read no additional checkpoint bytes. The fresh 48-position coding fixture still read 4,119,269,040 bytes during inference and took 52.23 s, versus 31.11 s in an [earlier run](../factors/lifecycle.json) under different load. The change addresses startup traffic. Fresh inference needs separate measurement and improvement.

The [receipt](equivalence.json) covers the generated binding, comparison, inference and site. The previous factor receipt still uses the [exact two Git objects](sources.json) it originally bound. The new receipt covers the current verifier and regression tests, including the live site check.

Run `node tools/boundaries/verify.mjs prism/boundaries` for local verification. For a fresh comparison use `bash tools/boundaries/reproduce.sh "$upstream" "$new_directory" "$parent_revision"` in an isolated checkout with the prepared browser sources and the admitted factor WASM. The parent revision for this release is [2fac7b8](https://github.com/afflom/vtensor-harness/commit/2fac7b88df27f899756bfc4460ea3400415f6d54). The script stages the result in that checkout and issues a new comparison. Publication additionally requires the corresponding production and decoder receipts.
