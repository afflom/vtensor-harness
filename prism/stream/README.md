# Exact row streaming for Linux and Chromium

[Linux RC 10](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.10) and the [Pages app](https://afflom.github.io/vtensor-harness/) compile the same pointwise producers and exact reductions. The [skill](../../.agents/skills/prism-host-performance/SKILL.md) collects measurements and submits the published graph to Prism Console. Neon High reviews the public evidence and challenges an independent proposal. Only checked compiler inputs can affect an executable.

## What is generated

[Admission](../../native/stream/lower.mjs) expands the scalar functions of the [ordered program](../../native/equations/domain.json). It checks that composition agrees with the indexed broadcast and diagonal updates and that the only row observers are the declared reductions. The [archived decoder receipt](../../bare-metal/context/checks/integer/decoder.json) fixes the release input. The [compatibility test](../../test/stream.test.mjs) compares the active laws to those same identities.

The [syntax transformation](../../native/stream/pass.rs) moves each existing assignment into its consuming iterator. On successful execution each state row takes two passes instead of four. The first completes the key contraction before a correction is available. The second obtains the successor and either projects it or checks all lanes for replay. Each pass still updates the provider's staged row. The compiler retains the original products, bin width, carry span and rounding. A failed reduction drains the remaining assignments, preserving the control's failure behavior. Neither projection nor replay allocates an intermediate row.

The compiler, admission adapters and test drivers are maintained source. The pass generates both host implementations from the verified expressions and existing primitive. It covers the admitted recurrent region only. It adds no interpreter, host preference, profile or inference mode.

## Peer review and falsification

Neon proposed removing the intermediate store by recomputing the decay. The counterproposal preserved both writes. Recomputing matched valid rows in a separate experiment but left different row bytes on a non-finite first contraction. This fails the more conservative state comparison used here, even for unpublished staging storage. The selected transformation retains both writes. A second counterexample concerns a zipped producer crossing a carry boundary. Pulling from it before testing the current chunk for exhaustion can drop the next chunk's first value. The generated consumer visits the bounded chunk first.

The [release receipt](equivalence.json) links the parent, laws, source, checked outputs, service and browser through Prism Console. Host execution separately checked 16,384 random contractions, 1,589,924 state and score words, 8,192 normalizations and 4,096 hyper-connection cases. The browser test compares every recorded top score against the release oracle with a local checkpoint. This isolates inference from website discovery and downloads.

## Measurements

| Workload | RC 9 | RC 10 |
| --- | ---: | ---: |
| Chromium, first position | 10.94 s | 9.18 s |
| Chromium, eight-token control | 26.61 s | 35.31 s |
| Chromium, 48 uncached positions and one output | 58.27 s | 41.65 s |
| Linux, constrained 49-position structured request | 43.27 s | 43.80 s |
| Linux, isolated 48-position request | 34.45 s | 19.81 s |
| Linux, concurrent 48-position request | 42.33 s | 27.08 s |
| Linux, concurrent one-position request | 13.13 s | 6.36 s |

These are individual [previous](../equations/README.md) and [current](result.json) qualification trials under different load. The [reopened continuation](probe.json) reused nine positions and evaluated one. The [browser replay](browser.json) requested zero additional checkpoint bytes. The browser's fresh reader consumed 4,114,476,720 bytes. Reader traffic differs from physical disk traffic.

A [separate fresh comparison](comparison.json) ran the control, candidate, candidate and control in Chromium, each with 12 workers, 48 uncached positions, one generated token and 4,702,654,128 checkpoint-reader bytes. The control took 62.84 s and 52.22 s. The candidate took 44.72 s and 44.37 s. Mean elapsed time fell from 57.53 s to 44.54 s. These four trials exclude loading, use a local checkpoint and share a host with other processes. They do not isolate the compiler's contribution.

In separate paired tests the isolated projected update took 7.4% longer on Linux and 18.8% longer in standalone WASM. Replay took 2.0% less time on Linux and 1.7% more in WASM. The timing fixture uses both decay shapes at widths 127, 128 and 129 and reverses execution order. Those sizes are tests only. The evidence supports a reduction in logical row passes. It does not establish uniform acceleration.

## Reproducing the release

Run in the prepared [RC 9 build environment](../equations/README.md). The native tree and evidence directory must be new. The browser tree must contain the signed-rank build before equation lowering. The release tools bind the archived input specifically to the release compiler, leaving the active decoder untouched. The control relinks must reproduce the earlier WASM digests.

```sh
bash tools/stream/build.sh "$native" "$rc9"
bash tools/stream/browser.sh "$web"
bash tools/equations/site.sh "$web"
bash pages/stage.sh "$web"
bash tools/stream/qualify.sh "$native" "$web" "$evidence" 127 128 129
```

Replay verification and compare aggregate counters from the repository root.

```sh
node tools/stream/verify.mjs prism/stream
node tools/stream/materialize.mjs "$new_directory"
node .agents/skills/prism-host-performance/scripts/observations.mjs prism/equations prism/stream
```

For an independent paired comparison, supply the archived and rebuilt WASM paths in both orders. This runs fresh, uncached prefixes using the identical worker. Each profile must pass the score oracle. The microbenchmarks exercise the generated host source directly.

```sh
node tools/stream/fresh.mjs "$web" "$base" "$candidate" "$candidate" "$base" > "$fresh"
PRISM_BROWSER_ABI="$web/activations/src/lib.rs" bash tools/stream/check.sh 127 128 129 > "$native_log" 2> "$wasm_log"
node tools/stream/evidence.mjs prism/equations prism/stream "$native_log" "$wasm_log" "$fresh" "$comparison"
```
