# Browser operand ownership

The [browser worker](../../tools/pins/lower.mjs) embeds the WebAssembly program built by the [shared compiler](../obligations/compile.mjs). Its [binding](lifecycle.json) records the manifest, Rust and WASM identities, worker identity and measured linear memory. The original arithmetic WASM remains unchanged. The provider charges the additional 1,114,112 bytes of linear memory to the verification budget.

## Scope of a read

The compiler specializes one immutable use. The worker instantiates that relation for each ordered port of a gather. The formal coordinates do not impose a limit on the number of operands. The provider owns the concrete tensor, payload, placement and generation. Each new offer is a fresh object, even when the allocator recycles the same numerical pointer. Decision reuse is confined to identical fact sets within the same verified program.

The [owner](../../tools/pins/owner.mjs) checks preparation demand, publication, physical placement and permission before pointers reach numerical code. Identical offers in an ordered gather share a hold until the worker reaches its next numerical barrier. The memory pool refuses conflicting releases and reentrant unlocks during asynchronous materialization. Signed-rank output remains writer-owned until the existing full-row witness succeeds. Fixed frames pass their transport verification and compiler acquisition check, then transfer into worker-owned storage. Mutable causal state continues under the existing cell store.

Sharing is scoped to a worker and an ordered call. Independent browser tabs do not share a heap. Cancellation withdraws permission to settle a conversation. Issued physical reads drain before recycling. A subsequent authorized invocation can still use immutable weights.

## Evidence

All nine [local Chromium cases](lifecycle.json) matched the previous scores, usage and view derivations. The 48-position case recorded 11,835 acquisitions, 11,731 physical pins and 104 additional uses of shared pins. All 11,731 drained. Exact replay acquired zero. Byte counters represent cumulative ownership events, not simultaneous memory or physical disk traffic.

In the [withdrawal check](withdraw.json), aborting one active and one queued request left no outstanding pins. The surviving request evaluated the uncached prompt, reused the 976 resident operand views without new preparation and matched the reference scores.

| Fresh 48-position trial | Ready | Inference | Total |
| --- | ---: | ---: | ---: |
| Integrated first | 33.99 s | 40.03 s | 77.44 s |
| Previous second | 12.42 s | 36.98 s | 50.09 s |
| Previous first | 13.15 s | 34.12 s | 48.01 s |
| Integrated second | 13.04 s | 36.16 s | 49.77 s |

[Both orders](pairs.json) used the same 12 workers, 4,743,311,484 source bytes and 3,604,480 peak transport bytes. The new worker averaged 38.09 seconds in inference compared with 35.55 seconds previously. The first candidate launch also took longer during verification. The trials used local files under varying host load. They establish an ownership guarantee and show a timing regression. They exclude online model discovery and download.

[Regression tests](../../test/browser-pins.test.mjs) check corresponding multi-use compiler decisions, cancelled transfers, stale leases, detached frames, aliased data, overlapping descriptors, capacity and incomplete rank publication. Run `node --test test/browser-pins.test.mjs test/delivery.test.mjs` with Rust's wasm32-unknown-unknown target and the original Git objects installed. Use `bash tools/pins/reproduce.sh "$prepared_tree" "$new_directory"` to regenerate the browser in a disposable checkout. The [Prism receipt](equivalence.json) commits to the build, lifecycle, withdrawal, comparison and deployment evidence.
