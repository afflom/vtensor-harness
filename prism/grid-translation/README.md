# Browser verification from the offline model

The [offline package](../offline/README.md) can supply the numerical verifier and the browser from the same image. Neither needs a source GGUF file. The image holds the trained coefficients. The placement directory and headers reconstruct the original logical operands. A digest alone cannot supply those values.

The current checkpoint contains 18,543,226,176 logical bytes. Its three packaged model files have a combined length of 18,563,419,482 bytes. A browser-only image may be sparse. A hard link to a compatible existing volume shares the payload locally. Transferring the bundle to another machine still requires transporting its data.

## Reproduce the comparison

Start with a [prepared browser build](../shell/README.md), the model folder of a verified offline bundle and a new empty scratch directory. From the checkout run the following commands.

```sh
node tools/image/check.mjs "$PACKAGE"
bash tools/grid-translation/qualify.sh "$WLLAMA" "$PACKAGE" "$SCRATCH"
```

The first command checks both checkpoint digests from the image. The second rebuilds the control, composes the numerical program, checks the linked rows, submits digest-only graphs to Prism Console and launches fresh Chromium processes. To replay the published evidence without a model or network connection, run the following with the project dependencies and Rust WASM target installed.

```sh
node --test test/browser-image-operands.test.mjs test/browser-grid-translation*.test.mjs
```

The [positional reader](../../tools/image/operands.mjs) authenticates the directory and header bytes against the pinned release. Node's file-backed Blob reported 1,371,734,016 bytes for this 18,551,603,200-byte file on the test host. The reader uses normal file offsets for payloads, including ranges beyond 4 GiB. It limits each read to the requested logical extent. The [existing numerical oracle](../../tools/scaled/rows.mjs) checks each borrowed leaf before execution. The browser retains its own [file-backed volume mount](../../src/prism/volume.mjs).

## What changed in the candidate

The [compiler](../../tools/grid-translation/lower.mjs) composes [vector address formation](../../tools/grid-index/lower.mjs) with [translated dictionary products](../affine-dot/README.md). For a shared block it derives eight signed dictionary slots together before any column consumes them. Each activation uses its own ordered reduction. The single-use path keeps the borrowed block. One 49,152-byte dictionary replaces the previous table with no additional full-size representation.

The [linked verifier](../../tools/grid-translation/linked.mjs) checks the address operations up to publication and passes the remaining consumer instructions to the original integer reduction checker. The [numerical evidence](numerical.json) covers 1,572,864 address checks, 512,256 lane checks and 9,225,216 bit-identical row outputs. [Single](scales.json) and [shared](shared.json) consumers each matched 190,464 finite scale cases and rejected 12 nonfinite cases before writing output.

The shared-column rows took 1.74 seconds for the candidate and 2.67 seconds for the control summed across both visits to 228 shapes. The [row measurements](rows.json) used real packaged weights and deterministic activations. These times describe the compact kernel in isolation.

## Browser decision

The [protocol](protocol.json) fixes the comparison before any timed launch. The [decision](decision.json) prices inference time, wall time, first streamed content and the remaining generation interval separately in both orders. The [receipt](equivalence.json) binds the outcome to the integrity tests, causal histories and measured demand. These are browser worker timings. They exclude UI rendering and initial model acquisition. Reader bytes can be served from the OS cache. The runtime and transport peaks may overlap.

The test host experienced substantial memory and swap pressure during the first candidate run. The reported results include it. The comparison cannot isolate the effect of the kernel from changing host contention.

**Retain the published program.** Both orders favored the control for prompt processing and time to first streamed content. Every timed request used the packaged image with an empty checkpoint directory. The reference text and sampled scores matched.

| Seconds from inference start | Control first pair | Candidate first pair | Control reverse pair | Candidate reverse pair |
| --- | ---: | ---: | ---: | ---: |
| 48 fresh positions, one output | 42.15 | 56.30 | 17.65 | 19.01 |
| First streamed content | 25.65 | 39.12 | 25.89 | 29.00 |
| 75 fresh positions, 13 outputs | 38.22 | 60.73 | 40.50 | 42.62 |

All four 48-position trials required 4,743,311,484 reader bytes and 47,135,588,352 routed multiply-accumulates. The input included 44,952 routed columns. A change to how the kernel indexes a dictionary did not remove any of those dependencies. The compiler and measurements are available here for comparison. The candidate is absent from the deployed app.
