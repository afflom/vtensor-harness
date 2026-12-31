# Sharing a live execution prefix in the browser

A finished grant can leave a numerical row from which another consumer can continue. The [previous scheduler](../access/README.md) handled pending reads of the exact same row. It could still schedule an unrelated request between a producer and a strict successor, forcing the worker to evaluate their common positions twice.

The [compiled relation](../../src/prism/row-successor.mjs) uses the same closed set of waiting requests and checks exact readers first. When no exact group is waiting, an already admitted prompt can extend the row if its authority and operand head agree and all live token coordinates match the start of the new vector. The first such pending group inherits the existing reader precedence. This ordering never grants access to data. The worker still checks the actual sequence, token coordinates, state and logits. No synthetic inputs, extra inference slots, shared samplers or copied KV buffers are required.

The host uses only disclosed token arrays. It does not infer a token prefix from text, chat message ancestry or intent. A cancelled or failed grant cannot publish a frontier. The host does not assume that the input survived a generation that advanced recurrent state. Requests arriving during a closed wave wait for the next wave. A change in ordering can increase the time a particular unrelated request waits.

## Evidence

All three consumers were submitted together in Chromium. The first used the existing 48-position coding fixture. The second requested an unrelated position. The third appended a token to the coding prompt. The [ordered trials](trials.json) hold the numerical worker and WASM constant. Every returned token ID and reported top log probability matched across orders. Elapsed times start at submission after activation. Byte counts are logical checkpoint reads.

| Host in execution order | Positions evaluated | Checkpoint bytes | First answer | Unrelated answer | Extension | All complete |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Previous | 98 | 8,735,650,032 | 44.72 s | 46.84 s | 72.06 s | 72.06 s |
| New | 50 | 5,289,922,800 | 44.63 s | 57.63 s | 48.80 s | 57.63 s |
| New | 50 | 5,289,119,984 | 42.32 s | 48.13 s | 45.12 s | 48.13 s |
| Previous | 98 | 8,735,650,032 | 47.10 s | 49.53 s | 78.01 s | 78.01 s |

The extension evaluated one new position in both new runs. The three requests finished 29.5% sooner on average, with 39.4% fewer checkpoint bytes. The unrelated answer took 4.70 seconds longer on average. Timing includes variable host load. The smaller single-position experiment saved one evaluation and no net checkpoint traffic. The [browser suite](browser.json) checks cold execution, exact reuse, independent resampling, extension, generation and header sharing.

These measurements use a locally supplied checkpoint. They do not measure download or discovery through GitHub Pages. The Linux executable has a separate [continuation lifetime proof](../witness/README.md). Neither host combines arbitrary unrelated matrix products.

## Reproduction

Run `bash tools/prefix/reproduce.sh "$prepared" "$work"` in a clean release checkout with a verified wllama build and the local checkpoint. This stages the generated Pages application in the checkout. The [verifier](../../tools/prefix/verify.mjs) checks numerical consistency, actual prompt counts, host identities and the Prism Console receipt. Run `node tools/prefix/verify.mjs prism/prefix` to compare this release to the staged site.
