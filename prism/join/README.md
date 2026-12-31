# Shared coefficients in the Linux and browser row providers

This is a qualification of candidate production kernels against [RC 11](../lanes/README.md). The deployed release remains the control. [Measured outcomes](observations.json) and the [Console receipt](receipt.json) are separate from the [multi-consumer experiment](../frontier/README.md).

## Scope of the join

The typed row ABI has already admitted a coefficient block and a group of live input columns. The provider owns the views until the synchronous call returns. Within that call the coefficient transformation depends on the immutable block, codec basis and group index. Activations, output slots, scales applied to the final integer sum and their reduction order remain private. A writer must publish the whole rank block before the first borrow.

The [lowering](../../native/join/lower.mjs) specializes the existing expressions over the actual codec domain from [rows.rs](../products/rows.rs). It checks the preceding numerical contract, replays the frontier receipt and checks the known producer dependencies with the capability guest. The source selectors are specific to the authenticated row implementations. They are not a general Rust effect analysis. The proof is confined to columns already admitted together. No inter-request wait, new cache, activation transpose or guessed width is involved.

| Packaged operation | Control | Candidate |
| --- | --- | --- |
| Linux indexed and explicit folds | 557 and 445 instructions | Same normalized disassembly in both folds |
| WASM rank lookup | Two swizzles per coefficient group inside the activation loop | Sixteen swizzles per block outside that loop |
| WASM integer products | One SIMD dot per group per activation | Eight SIMD dots per block per activation |

The browser emits more static instructions. For a block with n admitted columns in the current strip, rank expansion executes once and the dots still execute n times. This removes no expansion for a single column. Counts concern the rank routine only. The Linux rebuild changed the whole provider digest. The [inspection](../../tools/join/inspect.mjs) compares symbol-bounded instructions with RIP-relative displacements and comments removed. Numerical agreement is tested separately.

## Measured delivery

Four fresh Chromium launches ran the same uncached 48-position request and generated one token each. The released worker module and model were held fixed. The test supplies local checkpoint files, bypassing online discovery. Times exclude model activation.

| Order | Control | Candidate |
| --- | ---: | ---: |
| Control first | 35.41 s | 33.53 s |
| Candidate first | 36.91 s | 31.03 s |

Each launch read 4,702,654,128 source bytes in 11,067 leaf reads. None recorded a signed-rank offer, publication or hit. Calibration can execute alternative kernels. The observed latency difference cannot establish a benefit from shared signed representations in inference.

A separate Chromium session kept the provider alive through the nine release scenarios. Extending the prefix published 640 signed representations. Eight-token generation recorded 4,468 signed hits. The subsequent 48-position prompt had no cached prompt tokens and recorded **1,279 signed hits** with 733,429,760 bytes of rank reads. All returned scores matched. These are representation hits within one worker. The counters do not identify how many of the hits had multiple ready columns.

Linux used separate packaged services, the same authorized model and both experiment orders. The table gives elapsed seconds for the public requests. Each 48-position request generated five tokens and each single-position request generated two.

| Request | RC 11, isolated first | Candidate, isolated first | Candidate, overlap first | RC 11, overlap first |
| --- | ---: | ---: | ---: | ---: |
| 48 isolated | 26.48 | 22.50 | 20.12 | 17.11 |
| 48 overlapping | 24.39 | 12.90 | 17.46 | 24.91 |
| 1 isolated | 2.51 | 1.90 | 2.48 | 1.42 |
| 1 overlapping | 4.42 | 4.74 | 3.09 | 6.12 |

Every output matched its release fixture. Worker read counters varied from 263,155,712 to 4,300,861,440 bytes for the overlapping 48-position case. The full browser probe overlapped part of the Linux comparison. Page cache, preparation and competing load differ. These measurements do not isolate a Linux acceleration. The continuation test restored nine positions, evaluated one and matched the answer and score identity from all ten fresh positions.

## Reproduction

Run from a tracked checkout with the [release prerequisites](../lanes/README.md), the verified local shards, Node license, the matching Rust and Emscripten toolchains and Binaryen's wasm-dis on PATH. Supply a disposable RC 11 browser build with its original link inputs, the released executable and an independent provider rebuild. The driver modifies that browser build, uses temporary service processes and requires Console access for issuance.

```sh
bash tools/join/qualify.sh NEW_WORKSPACE RELEASED_PRISM DISPOSABLE_WEB REBUILT_PROVIDER NEW_EVIDENCE
node tools/join/verify.mjs prism/join
node --test test/join.test.mjs
```

Offline replay authenticates the measured programs and exercises the Console guest and application flow. The receipt binds evidence to the declared dependencies. Hardware timings require fresh execution.

## Remaining boundary

An equal operand address in two Linux processes or two browser workers does not grant either access to the other's memory. The asynchronous frontier still needs a common owner of the executable mapping and live admission edges for independent conversations. A cross-request result needs a witness for one physical traversal with separate authorized consumers, disjoint results, cancellation and lease release. Process overlap by itself cannot establish this.
