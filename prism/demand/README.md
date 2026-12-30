# Routed weight demand on Linux and Chromium

The [Linux team trial](../../tools/check-teams.mjs) measures both requests concurrently before running them separately. Its second phase can reuse checkpoint pages and prepared representations. The [new driver](../../tools/demand/stage.mjs) derives both orders from that fixture. It verifies the released RC 11 executable, extracts its authenticated runtime and uses the existing admission, completion and numerical checks. It never attaches to the installed service.

## Linux measurements

Each row compares the same prompt, generated tokens and reported scores. The [untraced trials](source.json) ran in separate services with the release memory envelope, 12 available workers and no prompt cache hits.

| Execution order | Input + generated | Alone | Concurrent | Alone, OS read bytes | Concurrent, OS read bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| Alone first | 48 + 5 | 25.00 s | 29.47 s | 1,558,626,304 | 2,739,978,240 |
| Alone first | 1 + 2 | 4.45 s | 8.98 s | 400,777,216 | 176,566,272 |
| Concurrent first | 48 + 5 | 11.69 s | 19.40 s | 23,633,920 | 1,983,614,976 |
| Concurrent first | 1 + 2 | 1.95 s | 6.25 s | 125,382,656 | 1,848,385,536 |

Concurrent execution added 4.53 s and 4.29 s respectively to the small request. Its second worker recorded zero prepared hits in both orders. The isolated small request reused 412 and 443 prepared operands respectively. The small request also ran after the large one in each isolated phase. Worker identity, prior work, page cache state, scheduling and concurrent host activity all affect the comparison. These observations cannot isolate the cost of contention.

## What can be shared

A separate diagnostic matched 30,295 successful Linux source requests to the verified catalog. The [resolver](../../tools/demand/mappings.mjs) uses the mapped shard, actual system page size, exact aligned start and unrounded end. It rejects incomplete syscalls, unresolved coordinates and ambiguous graph assignments. A worker's entire sequence of source counts and payload bytes has to match its projection receipts. Each graph independently accounts for ordinary requests, pricing probes and prepared hits. The accounting law applies to RC 11's separate workers. A future in-flight join needs a separate counter.

| Diagnostic phase | Logical source requests, bytes | Distinct payload bytes | Payloads requested by both consumers | Shared payload bytes |
| --- | ---: | ---: | ---: | ---: |
| Alone | 6,642,499,584 | 5,054,177,280 | 981 | 416,538,624 |
| Concurrent | 6,228,549,632 | 5,054,177,280 | 1,089 | 462,249,984 |

The intersection describes common immutable inputs over each complete request. It excludes a second reference by the same consumer alone. These observations establish neither simultaneous readiness nor an opportunity to reuse computed products. Different activations still need independent results. Linux page advice describes requested ranges. The kernel can satisfy them from resident pages, perform read-ahead or reclaim pages. Per-worker I/O counters cannot identify physical reads of an individual payload. Raw traces stay local.

## Browser read schedule

The first uncached Linux graph and Chromium independently disclosed the same 11,067 payload identities in the same order. They cover 4,702,642,176 expert bytes. Other reads contribute 11,952 bytes. The immutable checkpoint stays intact.

The [compiler](../../tools/demand/kernel.mjs) extracts the transitive function closure of `uor_mixed_read_step` from the existing vRAM WASM. It requires zero imports. The [lowering](../../tools/demand/lower.mjs) reuses the host reader's mixed-read expression. Its domain is the current immutable source generation and the distinct, nonresident, already admitted leaves of one gather. Its capacity is exactly the sum of these lengths. No next route is predicted.

Adjacent requested intervals can share one Blob read. A gap, resident operand, source boundary or gather boundary ends the interval. This is the minimum number of contiguous reads for the ordered selection when no additional bytes can be fetched. Each leaf has a separate typed view during verification and a separate placement afterwards. Each successful proof belongs to its original immutable source and relative coordinate. Any failed constituent prevents publication of the batch. The transport buffer expires with the current gather.

The [worker confirmations](ranges.json) recorded 7,488 source reads for 11,067 leaves across 1,443 gathers. This removes 3,579 calls (32.3%) while preserving every leaf and the full byte count. The observer independently checked each gather against the checkpoint catalog. OpenTelemetry counts the read ranges through the source-run counter, with logical leaf reads and local gathers reported separately.

## Deployment decision

RC 11 remains deployed. The [two fresh Chromium pairs](paired.json) matched token and score checks. The candidate lost both comparisons on elapsed time and the measured materialization interval.

| Order | RC 11 elapsed | Candidate elapsed | RC 11 materialization | Candidate materialization |
| --- | ---: | ---: | ---: | ---: |
| Control first | 59.90 s | 69.00 s | 23.13 s | 27.31 s |
| Candidate first | 43.32 s | 96.08 s | 16.08 s | 35.08 s |

Each evaluation used 12 workers, 48 fresh positions and one generated token. All four read 4,702,654,128 source bytes, verified and installed 4,702,642,176 expert bytes and reported a 3,604,480-byte transport peak. Materialization includes hashing and sits inside elapsed time. The timed experiment isolates the worker change. The separate [application check](browser.json) also includes the revised host telemetry. The host was shared with other work. The four samples do not isolate the cause or predict future latency.

The [release check](../../tools/demand/decision.mjs) compares elapsed and materialization times independently in each order. A candidate must reduce elapsed time without increasing materialization time in either order to pass this gate. Conflicting observations remain unresolved. An improvement in operation count alone cannot pass. The [Console receipt](receipt.json) authenticates the comparison including the rejected candidate.

## Reproduction

Use the [RC 11 build inputs](../lanes/README.md), a local verified checkpoint, Binaryen on PATH, and the installed Chromium test dependencies. The Linux experiment also uses strace and a systemd user manager. These commands use disposable working directories. Keep the output directories distinct from published evidence.

```sh
bash tools/demand/observe.sh "$rc11" "$control" "$new_source_record"
bash tools/demand/qualify.sh "$control" "$new_trial_directory" "$new_source_record"
node tools/demand/verify.mjs prism/demand
node --test test/mapped-demand.test.mjs
```

The Console receipt binds the measured observations and their dependency graph. It cannot attest the state of the OS page cache. The Chromium fixture supplies the local checkpoint through the worker's verified file interface. It does not measure public checkpoint discovery or download.
