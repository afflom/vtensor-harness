# How live state affects decoder capacity

The comparison executor now distinguishes the physical grant from the address range of a single guest. A projection must fit its guest mapping. An attention row stored in host memory competes for the same physical grant without consuming an address in that mapping.

## Ownership and reuse

The [transition binder](../src/prism/transition.mjs) follows the successor slots declared by the model. The activation guest owns its recurrent matrices. [Segmented histories](history.md) own their causal convolution rows. The [payload ledger](../src/prism/state-payloads.mjs) follows the remaining state and the retained readout. Those dependencies include KV trees, complete index groups, unfinished pool sums, token histories and the ordered implementation's recurrent arrays.

A new path stops at an already owned subtree. Every typed view retains its actual backing allocation. The ledger charges that allocation once, even when several views, successor handles or attention branches reach it. It passes the remaining grant to the [placement resolver](../src/prism/residency.mjs) on acquisition and release. The resolver can retire priced rows without scanning a lock for each prior key or value. Lowering the grant below their total fails. Releasing a root walks the edges that lose their last owner. The walk uses an explicit stack, including for a long chain of index keys.

[Checkpoint ingress](../src/prism/continuation.mjs) reserves a typed destination before requesting its contents. It verifies the private bytes before publishing the address. A different root may borrow a typed extent by numerical type, length and content address within the same live store lease. The lease still has to authorize the root and cover the complete numerical payload. A second lease, even with identical callbacks and scope, receives an independent realization. Releasing the last physical owner removes the association. The manifest, causal provenance and numerical contract are unchanged.

## Evidence

The [five-position Qwen trace](semantic-trunk.json) measured 25,616, 46,096, 66,576, 87,056 and 112,656 live bytes in this new account after retiring the preceding handle. The [test](../test/state-payloads.test.mjs) independently derives the series from the number of attention layers, grouped heads, index pooling, token history and output shape. Including transient overlap, these payloads peaked at 112,672 bytes. All 128,080 acquired bytes retired. [Three interleaved sequences](shared-provider.json) acquired and released 435,280 bytes in this account.

For the [adjacent-root trial](semantic-restart.json), the supervisor issued a separate worker a grant for the public three-position and four-position checkpoints. The worker restored both, released the first, checked the remaining ownership, then released the second and opened it again. All three restores used zero weight reads and zero projection products.

| Four-position root | With the earlier root live | After releasing both |
| --- | ---: | ---: |
| Storage reads | 194 | 254 |
| Bytes read | 66,224,142 | 66,285,582 |
| Logical numerical bytes | 66,245,648 | 66,245,648 |
| Live payload after retiring the earlier root | 87,056 | 87,056 |

The 60 skipped reads represent the keys and values for three earlier positions across ten attention layers. Each has two groups of 256 binary16 values. Together they avoided 61,440 bytes of reads and verification. Most state still changes between positions. The 30 recurrent matrices alone require 62,914,560 bytes. This trial measures available reuse, with no claim about interactive latency.

[Reduced Muse tests](../test/restart.test.mjs) compare an actual ordered WASM projection under a constrained mapping with the ordinary realization. The mapping held 128 bytes, the grant covered 2,048 bytes and 25 positions retained 408 bytes of KV and output. A three-position sliding window ran through 100 inputs and an interrupted observation. Both tests check branch retirement. A separate restore test refuses the next payload before reading it when the grant runs out.

## Scope and reproduction

Run `node --test test/restart.test.mjs test/state-payloads.test.mjs` from the repository root. The [independent numerical procedure](numerical-continuity.md#reproduction-and-limits) reproduces the full Qwen comparison and the overlapping restore. The shared run has [separate reproduction instructions](encoded-contractions.md#three-sequences-on-one-provider).

The accounting covers numerical storage held by these graphs. Caller copies, JavaScript object overhead, transport buffers, serialization, uncollected allocations and process memory are separate. The provider cannot page out every live result under pressure. Convolution snapshots still use a portable contiguous encoding, and restore into the recurrent guest still requires its own verified numerical spans. These are local comparisons. They do not demonstrate a full-context browser session, physical board execution or an installed service upgrade.
