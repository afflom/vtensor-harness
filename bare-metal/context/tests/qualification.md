# Indexed execution qualification

Run the offline replay from the repository root with `bash bare-metal/check.sh --laws`. It verifies the typed graphs, model and board bindings, Lean terms, Rust differentials, lifecycle and integrity checks and recomputes [the measured results](../checks/indexed/result.json). The replay uses the committed guest records.

For the short measurement, build a fresh firmware launcher following the [board instructions](../../README.md). Place the previous launcher beside its own sealed volume. Use a fresh directory for the candidate launcher and sealed volume. Both versions must resolve the same model and raw input. In `bare-metal/context`, run

```bash
bash tests/rebuild.sh
bash tests/qualify.sh "$previous/prism-board-chat.pyz" "$candidate" "$evidence"
python3 -B tests/qualification.py "$evidence" | cmp - "$evidence/result.json"
python3 -B tests/models.py 128
python3 -B tests/workloads.py 128
rustc --edition=2021 -O tests/lexical.rs -o target/test-lexical
node tests/lexical.mjs | target/test-lexical
```

For the complete current qualification, use the [extended commands](#full-guest-comparison) below with a fresh evidence directory. The measurements use the raw fixture in `checks/shared/raw.txt`. Every timing trial launches a new guest with an empty prefix and generates two positions. The order is previous then candidate, followed by candidate then previous. The comparison checks the entire ordered score digests, model and weight image identities, emitted bytes, guest CPU count, clock frequency and RAM geometry. Host filesystem caching and concurrent machine usage can vary. A single inter-token interval cannot establish sustained throughput.

The separate continuity run includes exact repeats, suffix changes, extensions and resets. The pressure run sets private RAM from the live page count observed in the first run. Its shared mapped region is separate. The checkpoint test reconstructs every byte of the saved reference prefix and rejects a mutated copy before readiness. An independent reader reconciles the received byte count against the head and layer records. Full KV groups remain addressed until an observation requires them.

The evidence directory contains only the public fixture traces, byte outputs and computed summary. Keep the original session data local. The Python extractor removes launcher tracebacks and QEMU process information. The evidence cannot prove the integrity of a machine that produced it. Repeat the live tests to check a different machine.

## Recorded comparison

The [results](../checks/indexed/result.json) compare the launcher from `35dab49` with the firmware from `b1a0265`. QEMU 8.2.2 emulated six AArch64 CPUs on x86-64. The build used Rust 1.97.1, Node 22.23.2 and Python 3.12.3. Each paired run used 2,349 MiB of private guest RAM and a separate 1,825,767,424-byte sealed mapping.

| Elapsed seconds | Previous first | Candidate second | Candidate first | Previous second |
|---|---:|---:|---:|---:|
| Prepare mapping | 5.83 | 9.55 | 16.42 | 8.02 |
| Guest boot | 0.10 | 0.13 | 0.40 | 0.09 |
| First prediction | 17.02 | 29.87 | 21.76 | 28.09 |
| Following prediction | 11.73 | 11.23 | 10.61 | 7.11 |

Mean time from request to first prediction increased from 22.56 to 25.82 seconds. Mean time through the second prediction increased from 31.97 to 36.74 seconds. The first-prediction winner changed with execution order. These runs establish no speedup. Each run traversed 72,264,311 coefficient blocks and reported 841,154,560 direct read bytes. The candidate spent about 62% of its recorded request ticks in block streams. Guest counters measure execution intervals and logical access within the provider. They cannot establish physical disk traffic or isolate host scheduling costs.

Every full score digest and the emitted bytes matched across all four trials. In the separate [pressure trial](../checks/indexed/pressure.log), 542 MiB of private RAM plus the sealed mapping produced matching fresh, repeat and divergent results. The [restore trace](../checks/indexed/resume.log) recovered 45 positions from a 40-layer prefix. Independent reconstruction matched all 67,153,183 serialized bytes. The [corruption test](../checks/indexed/corrupt.log) rejected a modified extent before readiness.

The measured scope excludes physical board execution, sustained throughput, independent concurrent conversations and restoration between different numerical surface identities. A full repeat uses prior state. Its latency should never be used to describe fresh inference.

## Reproducing the cross-build continuation

The [controlled handoff](../checks/handoff.json) uses the writer at `e08a75f` and its successor with the admitted workspace expression. Place each launcher beside its sealed volume in a separate writable directory. Use empty session paths for this test. The one-token limit is a measurement fence at a causal boundary.

```bash
ram=$(cat checks/ram.mib)
turn() {
    python3 "$1/prism-board-chat.pyz" --trace --ram "$ram" --tokens 1 \
        --session "$1/$2.ctx" "$3" /quit >"$1/$2.out" 2>"$1/$2.log"
}
turn "$writer" chat hi
cp --reflink=auto "$writer/chat.ctx" "$writer/control.ctx"
cp --reflink=auto "$writer/chat.ctx" "$reader/restored.ctx"
turn "$writer" control ok
turn "$reader" restored ok
python3 tests/handoff.py "$writer" "$reader"
```

The writer evaluated eight positions after the 45-position prefix. Both follow-ups recovered all 53 positions, evaluated 14 new positions and emitted the same token. The bit patterns of all 248,320 scores were compared through the guest's full-vector digest. The independent verifier hashes the complete resulting files, excluding only the producer slot and the dependent footer digest. Both also read 67,343,872 bytes from the context device, including deferred groups once demanded. The comparison exercises two different compiled firmware identities with the same numerical dependencies. One timing per implementation gives no reliable speedup estimate. Offline replay checks consistency of the recorded summary. Only a live run re-reads the actual files.

## Checking activation and deferred ownership

The [activation trial](../checks/activation/result.json) compares the indexed firmware from `b453d68` with the decoder whose admission is pinned in [archived provider record](../checks/activation/provider.json). The [launcher test](coexist.py) starts two guests with different named contexts in the same directory. The first guest waits at its input boundary while the second publishes. A third process must fail to acquire the first destination before readiness. The test checks both clean commits and release of temporary resources. This demonstrates independent session ownership. It does not measure concurrent generation or sharing of weights across VMs.

In the [startup trace](../checks/activation/resume.log) the guest read 41 records and 66,268,672 bytes from a 67,169,792-byte checkpoint payload. The difference of 901,120 bytes is deferred KV transportation. The independent reader reconstructs the full prefix and derives the exact number of startup reads and aligned bytes from its serialized records. A [damaged layer](../checks/activation/corrupt.log) fails before readiness. A [damaged deferred group](../checks/activation/deferred.log) fails when a query first requires it. The launcher never publishes either failed transaction.

Reproduce with the commands above. The launcher and the sealed volume must come from the same linked layout. The two-session check requires sufficient host RAM for overlapping VMs and their mappings. The reported guest memory geometry excludes the host filesystem cache and QEMU overhead.

| QEMU trial | Previous first token | Current first token | Previous next token | Current next token |
|---|---:|---:|---:|---:|
| Previous first | 15.99 s | 13.15 s | 10.18 s | 5.14 s |
| Current first | 10.07 s | 10.46 s | 5.35 s | 5.55 s |

Both generations began from zero positions. Every run read 841,154,560 direct bytes and traversed 72,264,311 coefficient blocks. The current build spent 62–64% of its measured request ticks in block streams. The first pair overlapped other host work. The timing advantage reversed with trial order. These measurements establish numerical agreement and unchanged fresh arithmetic demand. They do not establish a speedup.

## Encoded operand comparison

The [field trials](../checks/fields/result.json) compare the launcher built at `259172c` with the [archived decoder](../checks/fields/provider.json) on the same sealed checkpoint and six emulated AArch64 CPUs. Each paired run started with zero positions, 2,349 MiB private RAM and 1,825,767,424 mapped bytes. First prediction time excludes mapping preparation and boot. Each following interval ends at the next prediction.

| Run order | Previous first | Candidate first | Previous following | Candidate following |
|---|---:|---:|---:|---:|
| Previous first | 11.36 s | 12.89 s | 6.87 s | 6.48 s |
| Candidate first | 14.10 s | 12.41 s | 7.60 s | 6.74 s |

Each trial traversed 72,264,311 blocks and reported 841,154,560 direct bytes. About two thirds of the candidate's request ticks fell inside coefficient streams. Inverting order changed which build reached the first prediction sooner. These samples cannot establish an improvement in first-token latency. The new reader changes the trusted numerical surface, so the checkpoint test uses the same candidate to save and restore. Keep the earlier launcher for sessions created with its contract.

To reproduce the longer comparison, run these commands after the qualification above, with a new directory for `stream`. The token count sets the end of the measurement. The runtime itself derives the supported sequence domain from model and provider admission.

```bash
python3 -B tests/continuation.py "$previous/prism-board-chat.pyz" \
    "$candidate/prism-board-chat.pyz" "$stream" "$(cat checks/shared/raw.txt)" --tokens 8
python3 -B tests/receipts.py "$stream" "$evidence/stream" --stream
python3 -B tests/qualification.py "$evidence" > "$evidence/result.json"
python3 -B tests/run.py "$candidate/prism.img"
```

| Eight predictions, one paired run | Previous | Candidate |
|---|---:|---:|
| First prediction | 12.20 s | 11.41 s |
| Throughput over seven subsequent intervals | 0.137 tokens/s | 0.160 tokens/s |
| Guest I/O time | 4.25 s | 1.31 s |
| Guest verification time | 6.50 s | 5.85 s |
| Coefficient streams | 41.92 s | 38.41 s |

The [previous](../checks/fields/stream/previous.log) and [candidate](../checks/fields/stream/candidate.log) traces matched all eight full-vector digests and output bytes. Each reported 222,972,263 blocks and 1,646,198,784 direct read bytes. The verifier checks continuity from the first frontier, ordered output delivery, provider identity and the contribution of each wire domain to the stream totals. The I/O difference is material. One pair in this order cannot separate the effect of the compiler from filesystem caching and host scheduling. Counters may overlap.

The x86-64 differential checked rows sampled from all 550 packed tensors, each physical bit of six representative blocks with two signed inputs (12,352 checks), 460 scalar table rows and 2,256 fragment boundaries. The independently generated executable and repeated build matched byte for byte. These checks cover the exercised inputs and the address laws described in the [runtime notes](../../RUNTIME.md#encoded-operands-before-activation).

## Reconstructing startup coverage

The [activation accounting](../checks/fields/readiness.json) records byte ownership and each measured request. The [runtime notes](../../RUNTIME.md#verifying-pre-input-demand) explain the units and the distinction between addressability and placement. Run the following from `bare-metal/context` after building the linked image.

```bash
python3 -B tests/series.py --linked
python3 -B tests/test_readiness.py
```

The clean rebuild performs the same comparison against its independently linked output. The offline suite checks the archived traces without needing a checkpoint or guest image. Counterexamples include interleaved invariant records, contiguous selected records, missing dependencies, broken accounting, overlapping physical spans and substituted page coordinates.

## Ordered row comparison

The [row trial](../checks/rows/result.json) compares the field compiler at `0fcacd4` with the [ordered row programs](../../RUNTIME.md#ordered-row-programs). Both used the same model, six emulated AArch64 CPUs, RAM, public raw prefix and observation. The comparison ran with no prior prefix state. Each digest covers the bit patterns of all 248,320 scores in one prediction. Every digest and output byte matched.

| Run order | Previous first | Candidate first | Previous following | Candidate following |
|---|---:|---:|---:|---:|
| Previous first | 11.35 s | 11.45 s | 6.05 s | 6.56 s |
| Candidate first | 10.99 s | 12.18 s | 5.87 s | 5.79 s |

| Eight predictions in one additional pair | Previous | Candidate |
|---|---:|---:|
| Mapping preparation | 4.69 s | 4.74 s |
| Guest boot | 0.083 s | 0.090 s |
| Request to first prediction | 12.64 s | 12.50 s |
| Subsequent predictions per second | 0.139 | 0.156 |
| Request interval on guest clock | 63.04 s | 57.39 s |
| Coefficient streams | 42.09 s | 39.46 s |
| I/O | 4.43 s | 2.40 s |
| Verification | 6.36 s | 6.07 s |

In the long trial each firmware traversed 222,972,263 reported blocks and installed 1,646,198,784 direct bytes. Dense block counters still count projected rows, independently of input width. The candidate consumes dense coefficients without materializing a decoded row. F32 and BF16 stream time combined was 2.00 seconds in the candidate and 2.58 seconds in the control. Both short trials showed a slower first prediction. The longer run showed lower total time and substantially different I/O costs. This sample does not establish an overall speedup.

The generated program table contains 635 contraction bindings across eight encodings. Five different numerical updates resolve to ten specialized worker bodies including the two shared correction realizations. The [instruction check](instructions.py) uses GNU nm, readelf and the pinned Rust distribution's shared LLVM library on Linux. It decodes the linked row worker symbols, reconciles their equation identifiers and multiplicities, checks for expected arithmetic instructions and rejects fused floating-point updates in those bodies. [Recorded counts](../checks/rows/instructions.json) describe static code, independent of iteration counts. Calls outside these symbols, dynamic paths, machine-level numerical equivalence and execution on physical hardware remain outside that check.

## Full guest comparison

Use fresh candidate and evidence directories. Build the control at `7f7e5a7`, the compatible writer at `5f92fee` and the negative control at `eb36e18`. Set `previous`, `candidate`, `writer` and `foreign` to the corresponding directories. Each needs the packaged launcher and matching `prism.img`. The control also supplies the diskless ELF and the Linux binary. Use a Linux host with `taskset` and QEMU, the linked guest and the release Linux target in this checkout. Run the following from `bare-metal/context`.

```bash
bash tests/qualify.sh "$previous/prism-board-chat.pyz" "$candidate" "$evidence"
node tests/processor.mjs --derive > "$candidate/scratch-input.json"
node tests/issue.mjs --record "$evidence/scratch.json" "$candidate/scratch-input.json"
node tests/processor.mjs "$evidence/scratch.json"
node tests/issue.mjs --verify system/board.json "$evidence/scratch.json" system/decoder.json > "$evidence/console-replay.log"
bash tests/compare.sh "$previous" "$candidate" "$writer" "$foreign" "$evidence"
python3 -B tests/ledger.py "$evidence"
node tests/observations.mjs "$evidence" --audit
node tests/observations.mjs "$evidence" --issue
node tests/observations.mjs "$evidence" --verify
python3 -B tests/qualification.py "$evidence" | cmp - "$evidence/result.json"
python3 -B tests/readiness.py --records "$evidence" --linked | cmp - "$evidence/readiness.json"
python3 -B tests/instructions.py | cmp - "$evidence/instructions.json"
python3 -B tests/dispatch.py | cmp - "$evidence/dispatch.json"
python3 -B tests/dma.py | cmp - "$evidence/dma.json"
python3 -B tests/partition.py | cmp - "$evidence/partition.json"
```

The [short run](qualify.sh) checks the packaged members against pinned inputs before boot. The [extended run](compare.sh) starts with its fresh receipts. It captures the row differential in `rows.log` and replays both the stream and phase checks before returning success. It includes two guest lifetimes in one launcher, both long comparison orders, Linux execution, checkpoint transfer and real CPU grants. Temporary session files are private to the transfer trial and removed on exit.

The issue and online replay steps use the public Console. For offline qualification, omit the online replay command. The physical workflow binds the linked firmware and its independently checked processor functions. To verify an existing physical receipt offline, copy `checks/ancestry/physical-flow.json` into the evidence directory and omit `--issue` in the observations command. This requires an exact artifact match. For an offline replay of the same board, replace the derivation and issue commands with `cp checks/ancestry/scratch.json "$evidence/"`. The local processor check still derives the expected grant and checks the complete candidate against the receipt.

The continuation comparison derives the measurement length and RAM from the previous firmware's recorded trajectory. Offline replay locates the current qualification by the decoder identity and follows the firmware chain through archived comparisons. For the [cross-contract trial](#verified-continuation-comparison), retain the original writer and an independent negative control. Keep older firmware for any sessions outside the admitted class.

## Traversal comparison

The [guest trials](../checks/traversal/result.json) compare `088be82` with the [indexed traversal](../../RUNTIME.md#traversal-before-input). Both firmware builds used the same public input, zero prior positions, six emulated AArch64 CPUs, 2,349 MiB of private RAM and the same sealed mapping. All 248,320 scores per prediction and all emitted bytes agreed. The short trials changed the order of execution.

| Order | Previous first prediction | New first prediction | Previous second prediction interval | New second prediction interval |
|---|---:|---:|---:|---:|
| Previous first | 11.19 s | 10.46 s | 5.07 s | 5.87 s |
| New first | 13.48 s | 12.51 s | 7.51 s | 8.92 s |

Time to the first prediction improved in both short trials. The following prediction took longer in both. Total times were 16.27 and 16.33 seconds in the first pair, then 20.99 and 21.43 seconds in the second. Each execution consumed 841,154,560 direct bytes and 3,638,372,608 logical bytes from the mapping. The fixture measures raw inference. A prediction may produce no visible text.

The [workspace test](traversal.mjs) probes the compiled plan for the smallest consumer count `m` requiring an external accumulator. Every nonempty physical stream consumes at least one distinct consumer and each stream with external state consumes at least `m - 1` additional activations. For `D` distinct demands and `S` streams, the number needing heap state is therefore at most `min(S, floor((D - S) / (m - 1)))` when `m > 1`. Hits counted in `D` can only loosen this bound. Here `m = 3`. At least 3,012 of 3,461 streams in the short comparison required no heap accumulator. This bound describes the allocation plan. It excludes column storage, worker stacks and the physical allocator's overhead.

| Eight predictions in one additional pair | Previous | New |
|---|---:|---:|
| Prepare mapping | 4.69 s | 4.55 s |
| Boot guest | 0.140 s | 0.082 s |
| Request to first prediction | 12.65 s | 11.93 s |
| Mean subsequent interval | 6.31 s | 5.72 s |
| Subsequent predictions per second | 0.158 | 0.175 |
| Request through eighth prediction | 56.85 s | 51.94 s |
| Row execution | 37.87 s | 35.93 s |
| I/O | 3.71 s | 0.78 s |
| Verification | 5.68 s | 6.05 s |

The [longer trace](../checks/traversal/stream/candidate.log) establishes at least 11,802 of 12,251 projection streams without heap accumulators. The two builds each consumed 14,533,243,136 logical bytes from the mapping and 1,646,198,784 direct bytes. The I/O timing difference alone was 2.93 seconds. The short results and variability in this emulated environment preclude a general throughput claim.

Reproduce the comparison with the commands in the preceding section using `088be82` as the previous build. The current [readiness witness](../checks/traversal/readiness.json) and [instruction audit](../checks/traversal/instructions.json) are checked against the linked image by `python3 -B tests/series.py --linked`. Run `bash bare-metal/check.sh --laws` from the repository root to check the allocation bound, numerical laws, negative tests and archived comparisons without model weights. Saved state remains scoped to its admitted contract. Keep the previous firmware to reopen prior sessions.

## Activation comparison

The [typed packet run](../checks/packets/result.json) compares firmware from `61f7054` with the [activation compiler](../../RUNTIME.md#typed-activation-preparation). Both builds started from the same raw input, zero prior positions, six emulated CPUs, 2,349 MiB private guest RAM and a 1,825,767,424-byte sealed mapping. The two short comparisons changed the run order.

| Order | Previous first | New first | Previous following | New following |
|---|---:|---:|---:|---:|
| Previous first | 9.22 s | 11.05 s | 5.30 s | 4.93 s |
| New first | 13.02 s | 8.64 s | 6.59 s | 5.40 s |

The following prediction took less time in both short trials. First-prediction timing varied in opposite directions. Each run prepared 5,509 grouped blocks. The previous source expressed a temporary byte packet per block. The new code directly constructs signed codes, the stored scale and the sum view. The machine compiler could already eliminate some temporary writes. These counts do not measure physical RAM traffic.

| Eight predictions in one additional pair | Previous | New |
|---|---:|---:|
| Mapping preparation | 4.94 s | 4.79 s |
| Guest boot | 0.076 s | 0.111 s |
| Request to first prediction | 13.07 s | 12.31 s |
| Mean subsequent interval | 6.55 s | 6.20 s |
| Subsequent predictions per second | 0.153 | 0.161 |
| Request through eighth prediction | 58.91 s | 55.68 s |
| Row execution | 40.65 s | 38.17 s |
| I/O | 1.42 s | 1.78 s |
| Verification | 6.67 s | 5.92 s |

Both [guest](../checks/packets/stream/candidate.log) and [control](../checks/packets/stream/previous.log) consumed 14,533,243,136 logical mapped bytes and 1,646,198,784 direct bytes. Each produced the same eight score digests and emitted bytes. The run includes 16,597 grouped packet blocks. Timing variation across these emulated trials prevents attributing the elapsed difference to packet lowering alone.

### CPU target agreement

The [x86-64 reference](../checks/packets/host.log) and the AArch64 guest agreed on all eight predictions. The [independent comparison](targets.py) requires the same model plan, execution surface, numerical bindings, zero prior positions, all 248,320 scores per position by digest, predicted tokens and emitted bytes. It permits a different platform admission and worker population. The reference used one worker with a file-backed cache and took 11.74 seconds to first text and 24.56 seconds in total. The two runs have different memory arrangements. The native executable here is the reference CLI in this directory. This test covers neither the OpenCode inference server nor a physical AArch64 board.

Follow the [ordered row instructions](#ordered-row-comparison) with `61f7054` as the previous version. After the extended comparison and native build, run these commands in `bare-metal/context`. The host test derives the prediction count and cache grant from the recorded guest trial. Use a fresh temporary directory for its results.

```bash
python3 -B tests/run.py "$candidate/prism.img"
python3 -B tests/targets.py "$evidence" --run "$candidate/prism.img" "$host_results"
python3 -B tests/targets.py "$evidence" --replay "$host_results"
cp "$host_results/host.log" "$host_results/host.out" "$evidence/"
```

The offline comparison chain requires the host trace for every decoder with admitted activation equations. The offline law suite also replays both platform admissions. Retain the prior launcher for sessions bound to its numerical implementation.

## Parameter binding comparison

The [binding compiler](../../RUNTIME.md#binding-invariant-parameters-before-readiness) consumes the admitted SSA uses before a prompt exists. The [candidate](../checks/bound/result.json) was compared with `15f7ab0` from the same raw two-position input, empty history, six emulated AArch64 CPUs and 2,349 MiB private guest RAM. Both builds used the same 1,825,767,424-byte sealed projection.

The board bound 225 unconditional whole parameters before readiness. It borrowed 6,728,192 bytes directly and converted 65,536 encoded bytes into 131,072 owned bytes. The previous provider decoded these parameters on their first use and stored their values by offset. Both implementations defer the 20 guarded values. The [independent witness](bindings.mjs) reconstructed the 27,858-page sealed union. The first projection workload visited 27,827 of those pages. The remaining 31 belong exclusively to pre-input consumption within that union. Adding both page counts would double count shared boundaries.

The first [continuity request](../checks/bound/board.log) consumed 2,880 scalar table bytes during inference, down from [6,796,608](../checks/packets/board.log). The full difference of 6,793,728 bytes is accounted for at activation. The two-prediction trials used 4,320 request-time table bytes, down from 6,798,048. These are logical scalar reader counts. A typed view still requires loads when used, and the projection work has a separate account.

| Order | Previous first | New first | Previous following | New following |
|---|---:|---:|---:|---:|
| Previous first | 12.69 s | 9.63 s | 6.53 s | 4.86 s |
| New first | 11.21 s | 12.61 s | 5.71 s | 6.92 s |

In both short trials the second build to run was faster. These results do not establish a repeatable latency gain. The [pressure run](../checks/bound/pressure.log) also completed fresh, repeated and divergent predictions with 521 MiB of private guest RAM in addition to the mapping.

| Eight predictions, one additional pair | Previous | New |
|---|---:|---:|
| Mapping preparation | 4.58 s | 4.86 s |
| Guest boot including parameter binding | 0.074 s | 0.080 s |
| Request to first prediction | 10.46 s | 13.37 s |
| Mean subsequent interval | 7.22 s | 7.48 s |
| Subsequent predictions per second | 0.139 | 0.134 |
| Guest request duration | 60.97 s | 65.70 s |
| Projection intervals | 40.87 s | 43.71 s |
| Device I/O | 3.67 s | 3.62 s |
| Exposed verification and join | 6.00 s | 6.87 s |
| Other request time | 10.44 s | 11.51 s |

The [candidate](../checks/bound/stream/candidate.log) spent 130,902 guest ticks, about 2.09 ms, binding parameters before accepting input. That interval is included in boot. The request used 18,080 scalar source bytes. The [control](../checks/bound/stream/previous.log) used 6,811,808. The candidate resolved 1,953 uses from prepared parameter slots compared with 1,728 prior hits. The earlier implementation also reused values after first access. Both runs still evaluated 222,972,263 projection blocks and filled 25,119 pages in 1,349 reads for 1,646,198,784 direct bytes. The longer candidate trial took 7.8% more request time. Timing variation and this single longer pair leave the cause unresolved.

The [Linux CPU reference](../checks/bound/host.log) bound the same parameters in 56.65 ms including I/O and verification, retaining 6,859,264 numerical bytes. It took 11.15 s from submission to first text and 23.40 s for the measured response. Every score vector matched the guest by digest, covering 1,986,560 scores, and emitted bytes were identical. This is a Linux reference CLI trial. It does not measure the browser, OpenCode, the inference service or physical AArch64 hardware.

Repeat the [activation comparison](#activation-comparison) using `15f7ab0` as the control. The Linux live command now also runs [the zero-input check](preinput.py). A sparse anonymous volume contains the authenticated header and only the 229 independently identified parameter pages. With no cache pages and no prompt, the provider must bind the parameters and settle zero requests. Flipping a bit on the first or last required page must prevent admission. This test never writes to the checkpoint. Check the linked coordinates and both CPU receipts with `node tests/bindings.mjs "$evidence" --linked` after copying the host results. The current continuation identity differs from the control, so retain the matching executable for existing sessions.

## Ordered release comparison

The [candidate](../checks/ordered/result.json) and `4a5b664` use the same model, empty prefix, public two-position input, six emulated AArch64 CPUs, 2,349 MiB private guest RAM and 1,825,767,424-byte sealed mapping. The [compiler](../../RUNTIME.md#ordered-release-of-routed-contributions) rewrites the private routed result into an ordered carry before the terminal projection. A carry owns the first selected row's allocation.

The [delivery test](relation.rs) covers all 13,700 ordered subsets of seven distinct producers, each paired with its reverse and an empty consumer. It compares every release with the latest producer of the required rank prefix and counts live rows independently. The [arithmetic differential](exact.rs) compares 96 outputs with an ordered reference loop, including cancellation, signed zero and an empty selected domain. [Lean](Rows.lean) checks prefix readiness, the run boundary and accumulation through ordered segments. These tests do not rely on floating-point associativity.

| Short run order | Previous first | New first | Previous following | New following |
|---|---:|---:|---:|---:|
| Previous first | 13.12 s | 10.61 s | 6.73 s | 5.68 s |
| New first | 12.70 s | 10.77 s | 6.58 s | 6.63 s |

The [continuity fixture](../checks/ordered/board.log) starts with 632 selected rows over 79 mixture consumers. Of those, 425 had to wait for a preceding rank. The shared computation began with 79 live carries. One layer still reached all 16 selected rows concurrently. The three-position input peaked at 23 of 24 rows. Repeating the same observation generated no new selected rows. A later branch hit 39 mixtures and required just eight selected contributions. The [pressure trial](../checks/ordered/pressure.log) matched the first three predictions and release counts at 521 MiB private RAM. The [receipt checker](ordered.py) reconciles the public fixture demands with layer geometry, terminal omissions and recorded mixture hits.

| Eight predictions, one additional pair per target | Previous | New |
|---|---:|---:|
| Sealed mapping preparation | 4.82 s | 4.46 s |
| Guest boot | 0.075 s | 0.080 s |
| Guest first prediction | 9.77 s | 10.11 s |
| Guest mean subsequent interval | 6.15 s | 6.23 s |
| Guest request duration | 52.84 s | 53.74 s |
| Guest projection intervals | 35.06 s | 36.15 s |
| Guest I/O | 3.01 s | 2.33 s |
| Guest exposed verification and join | 5.20 s | 5.57 s |
| Guest other request time | 9.57 s | 9.69 s |
| Linux reference parameter binding before input | 53.22 ms | 52.72 ms |
| Linux reference first text | 10.30 s | 9.69 s |
| Linux reference request duration | 22.09 s | 20.52 s |

The [new guest](../checks/ordered/stream/candidate.log) and [Linux CLI](../checks/ordered/host.log) agreed on 2,872 selected terms. Of those, 1,923 waited for an earlier rank. The provider released 2,513 rows before the corresponding terminal projections, carrying only 359 accumulators across those boundaries in total. Each row contains 8,192 numerical bytes. This cuts the number of rows surviving to that phase by 87.5%. The peak for completed routed rows still reached 131,072 bytes. These are phase-specific lifetimes. They exclude allocator metadata, pending slot descriptors, other activations and projection workspaces.

All 1,986,560 scores matched by digest, together with token identities and emitted bytes. The [previous guest](../checks/ordered/stream/previous.log) and new guest both streamed 222,972,263 projection blocks, consumed 14,526,449,408 logical mapped bytes and transferred 1,646,198,784 direct bytes. The [previous Linux CLI](../checks/ordered/control.log) and new CLI also performed the same projection work and each filled 62,920 pages. The Linux candidate ran first. The two longer comparisons moved in opposite directions, so they establish no general acceleration. Both Linux CLIs used the file-backed reference path with one worker. Neither is the deployed OpenCode service.

For reproduction, use the [guest comparison](#ordered-row-comparison) with `4a5b664` as the previous build. After the extended guest run, measure each native executable with its own matched surface. Run from `bare-metal/context` with a fresh host results directory. The host grant and trajectory length come from the guest receipts.

```bash
python3 -B tests/run.py "$candidate/prism.img"
python3 -B tests/targets.py "$evidence" --run "$candidate/prism.img" "$host_results"
python3 -B tests/targets.py "$evidence" --control "$previous/prism-chat" "$candidate/prism.img" "$host_results"
python3 -B tests/targets.py "$evidence" --replay "$host_results"
cp "$host_results"/{host,control}.{log,out} "$evidence/"
python3 -B tests/ordered.py "$evidence"
node tests/bindings.mjs "$evidence" --linked
```

The comparison uses the candidate's continuation contract for save and restore. Retain prior executables with their existing sessions.

## Integer contraction comparison

The [new model](../system/decoder.json) and the [control](../checks/ordered/decoder.json) at `87e5233` use the same checkpoint, public raw input and empty prefix. Both [guest trials](../checks/integer/result.json) used six emulated AArch64 CPUs, 2,349 MiB private RAM and a separate 1,825,767,424-byte sealed mapping. All times below exclude the creation of that mapping unless explicitly labeled.

The [integer compiler](../../RUNTIME.md#integer-contractions-before-input) emitted two programs for three coefficient bases. A local replay took 0.62 ms to lower the equations and produce 944 source bytes from already resolved field descriptions. This sample excludes admission, field compilation, Rust compilation, model binding and all execution. Reproduce it with `node tests/contract.mjs`. There is no corresponding planner call on input.

| Short run order | Control first prediction | New first prediction | Control next interval | New next interval |
|---|---:|---:|---:|---:|
| Control first | 10.24 s | 10.11 s | 5.90 s | 5.85 s |
| Candidate first | 9.64 s | 10.39 s | 5.19 s | 6.23 s |

The [AArch64 audit](../checks/integer/instructions.json) finds signed dots in all three workers consuming the integer result. Their combined static instruction count changed from 3,117 to 3,112. This counts instructions in their compiled bodies, independent of how often control reaches each instruction. The [instrumented tests](integer.rs) count coefficient reads on a separate provider with a different geometry. They also compare one, two and five active consumers, including coincident and extreme byte values, with an independent 64-bit computation.

A [pressure run](../checks/integer/pressure.log) at 521 MiB private RAM reproduced the same first three predictions and integer demand as the corresponding [continuity run](../checks/integer/board.log). The latter covers exact replay, extension, branching and reset. A 45-position save and restore matched the full checkpoint. The provider refused a corrupted required record before readiness and a corrupted deferred KV record at first demand. Keep previous executables with their matching sessions because this admission adds the integer equations to the numerical contract.

| Eight predictions in one additional QEMU pair | Control | Candidate |
|---|---:|---:|
| Mapping preparation | 4.57 s | 4.98 s |
| Guest boot | 76 ms | 80 ms |
| Parameter binding within boot | 2.09 ms | 2.27 ms |
| Request to first prediction | 10.92 s | 11.79 s |
| Subsequent predictions per second | 0.166 | 0.185 |
| Request duration | 53.09 s | 49.56 s |
| Projection intervals | 35.34 s | 33.98 s |
| Within projections, three affected formats | 17.06 s | 16.37 s |
| I/O | 2.86 s | 0.99 s |
| Exposed verification and join | 5.35 s | 5.43 s |
| Other request time | 9.54 s | 9.16 s |

The [control](../checks/integer/stream/previous.log) and [candidate](../checks/integer/stream/candidate.log) each used 14,526,449,408 logical mapped bytes and 1,646,198,784 direct bytes. The decrease in I/O time accounts for more than half the request time difference. Row times include coefficient interpretation and ordered reductions. They cannot isolate the integer arithmetic.

The [independent counter check](integer.py) reconstructs the byte product and coefficient group domains from the encoded record shapes and the per-format block counts. Both builds still required 13,063,389,184 logical byte products across the three affected formats. Each received 282,329,088 signed group demands and acquired 269,058,048 groups. The 13,271,040 repeat preparations avoided were already shared by the control. These observations describe an established reuse property preserved by the compiler.

All eight score digests covering 1,986,560 scores, predicted tokens and emitted bytes matched across the guest and the one-worker Linux reference CLI. The [pre-input check](preinput.py) booted the CPU provider with only the authenticated header and 229 required pages, no prompt and no prediction. Corrupting the first or last required page prevented admission.

| Linux CLI trial | Binding before input | First text | Total | Reads |
|---|---:|---:|---:|---:|
| [Candidate first](../checks/integer/host.log) | 55.49 ms | 10.28 s | 21.64 s | 26,469 |
| [Control second](../checks/integer/control.log) | 51.93 ms | 9.88 s | 20.37 s | 7,614 |
| [Control first](../checks/integer/cpu-reverse/control.log) | 50.90 ms | 9.46 s | 20.31 s | 26,469 |
| [Candidate second](../checks/integer/cpu-reverse/host.log) | 53.98 ms | 9.77 s | 20.14 s | 8,516 |

All four Linux trials verified 62,920 pages. Read coalescing varied even for the same binary. The candidate was slower to first text in both orders and total times moved in opposite directions. Neither this comparison nor the guest trials establish a general speedup. This is a change to the reference runtime. It does not measure physical AArch64, browser execution or the service used by OpenCode.

Repeat the [ordered release comparison](#ordered-release-comparison) with `87e5233` as the control. Then run the reverse Linux trial and the independent geometry check. Use fresh results directories for each trial.

```bash
python3 -B tests/targets.py "$evidence" --reverse "$previous/prism-chat" "$candidate/prism.img" "$evidence/cpu-reverse"
python3 -B tests/targets.py "$evidence" --replay "$evidence/cpu-reverse"
python3 -B tests/integer.py "$evidence" system/decoder.json
```

## Operand readiness

The [comparison](../checks/operands/result.json) uses control `7091df3`, the same raw two-position input, empty history, 2,349 MiB RAM grant and eight predictions. The guest also uses a separate 1,825,767,424-byte mapping. The Linux reference uses one worker and ordinary reads. The [grant check](preinput.py) starts from a sparse file with no prompt. It admits zero projection slots and grants of 16 and 5,440 pages, and refuses corrupted inputs before publishing readiness. These grants exercise the CLI's MiB granularity and the first split across adjacent grants.

| Linux CLI order | Pre-input projections + bindings | Request to first text | Request total | Request page verifications |
|---|---:|---:|---:|---:|
| [Candidate first](../checks/operands/host.log) | 13.148 s | 4.88 s | 22.47 s | 35,277 |
| [Control second](../checks/operands/control.log) | 0.108 s | 17.86 s | 39.48 s | 62,920 |
| [Control first](../checks/operands/cpu-reverse/control.log) | 0.103 s | 16.45 s | 33.84 s | 62,920 |
| [Candidate second](../checks/operands/cpu-reverse/host.log) | 10.458 s | 7.40 s | 25.65 s | 35,276 |

The candidate acquires 27,827 pages in 82 projection reads. Of the 229 pages for the unconditional parameters, 198 are already present. Including startup, the candidate verified 63,135 and 63,134 pages versus 63,149 for the control. Most of the change in latency is work transferred to activation. Adding recorded preparation to first text gives approximately 18.03 and 17.86 seconds for the candidate versus 17.97 and 16.55 for the control. These sums omit other launch costs. This improves time from an already running provider to first text in these samples. It does not establish a faster cold launch.

| Six-CPU QEMU trials | Previous | Candidate |
|---|---:|---:|
| First prediction, control first | 18.06 s | 15.44 s |
| First prediction, candidate first | 17.81 s | 14.71 s |
| Long pair, mapping preparation | 6.96 s | 8.16 s |
| Long pair, first prediction | 18.21 s | 22.97 s |
| Long pair, mean following interval | 9.09 s | 13.50 s |
| Long pair, total request | 81.84 s | 117.43 s |
| Long pair, inclusive projection interval | 54.25 s | 78.23 s |

The longer guest trial regressed. Timing varied across runs and the trials did not isolate host contention. The guest already mapped these operands, so this change removed no guest projection reads at activation. Every ordered score digest covering 1,986,560 values and each emitted byte agreed. These results apply to the reference executors. Browser, OpenCode and physical board latency remain unmeasured here.

Repeat the [ordered comparison](#ordered-release-comparison) against `7091df3`. Run the [reverse CPU comparison](#integer-contraction-comparison) before the final binding check, which now needs both orders.

```bash
node tests/bindings.mjs "$evidence" --linked
node tests/contract.mjs
```

## Linked boot placement

The [platform contract](../system/board.json) and [linked layout](../../RUNTIME.md#image-placement-from-linked-demand) replace the fixed 64 MiB input-bank boundary. The public control for the [decoder comparison](../checks/layout/result.json) is `60f696c`. The firmware prefix at the QEMU RAM origin still belongs to the board ABI. The heap begins after the actual linked image, primary stack, boot data and secondary stacks.

### Single-file test

[The independent matrix workload](../checks/layout/diskless.json) booted from a directory containing one 990,080-byte ELF. The test derives the smallest whole-MiB grant leaving a nonempty heap. For the six-CPU topology in this run the heap started 945,904 bytes above RAM origin, leaving 102,672 bytes in a 1 MiB guest. The input supplied the vector and matrices via UART. The answer was `[-45]` and the guest reached orderly shutdown. Repeated builds produced identical ELF bytes. Worker claims may differ with scheduling.

[The independent verifier](placement.py) checks the memory extent reported by readelf against the stack symbol, the appended segment against the expected boot bytes, and the guest against the linked addresses. A grant ending exactly at the last stack is refused. Damaged ELF headers and inconsistent guest boundaries are also rejected. [Lean](Placement.lean) verifies disjointness and minimality for a declared aligned per-CPU reservation. Neither test derives the workload's maximum stack usage from its instruction stream.

### Decoder measurements

| Quantity | Control | Candidate |
|---|---:|---:|
| Bank offset from RAM origin | 67,108,864 B | 18,601,952 B |
| Stack reservation per CPU | 8,095,600 B | 65,536 B |
| Page capacity after first raw prediction | 34,319 | 35,087 |
| Page capacity after checkpoint save | 33,356 | 34,124 |
| Pressure trial private grant | 521 MiB | 473 MiB |
| Separate immutable mapping | 1,825,767,424 B | 1,825,767,424 B |

The [raw trial](../checks/layout/board.log) and [checkpoint trial](../checks/layout/save.log) each gained 768 usable 65,536-byte slots compared with the [raw control](../checks/operands/board.log) and [save control](../checks/operands/save.log). This measures page capacity after allocator rounding. The [pressure test](../checks/layout/pressure.log) derives a smaller grant from the measured first live page set. It checks fresh execution, an identical request with zero new reads, and a divergent request. These are guest capacity measurements. Host peak RSS was not measured.

The [linked footprint](../checks/layout/footprint.json) independently reconstructs which coefficient pages belong to each dependency class, resolves overlapping page identities once and counts distinct SHA-256 leaves. All 27,858 invariant pages are distinct, requiring 1,825,701,888 bytes before the directory. The union over all admitted branches contains 275,352 distinct pages, or 18,045,468,672 bytes. This union includes conditional and expert choices across possible requests. It is larger than a single request's live set. Deduplication at the current page granularity alone cannot fit this representation in 1 GiB. This calculation places no lower bound on a different exact encoding. Full inference still requires an external sealed mapping, coefficient volume and history device.

| Two-prediction QEMU trial | Control first prediction | Candidate first prediction | Control second interval | Candidate second interval |
|---|---:|---:|---:|---:|
| Control first | 20.68 s | 17.07 s | 12.48 s | 7.34 s |
| Candidate first | 17.93 s | 15.93 s | 8.86 s | 9.09 s |

Both orders read 841,154,560 direct bytes per execution and matched every score digest. These intervals start after activation. Each guest had six emulated CPUs, 2,349 MiB private RAM and the separate mapping. The two-position input had no reused history.

| Eight-prediction QEMU trial | Control | Candidate |
|---|---:|---:|
| Mapping preparation | 8.69 s | 5.40 s |
| Boot | 0.12 s | 0.09 s |
| First prediction | 22.34 s | 10.50 s |
| Mean following interval | 9.00 s | 7.16 s |
| Total request duration | 85.34 s | 60.59 s |
| Inclusive projection interval | 55.64 s | 41.15 s |
| Direct reads | 1,646,133,248 B | 1,646,133,248 B |
| Page verifications | 25,119 | 25,119 |

All eight score digests and emitted bytes matched. The same control executable previously took 117.43 seconds on this input. The new comparison does not isolate host load. A change in page capacity is established independently of the timings.

| Linux reference order | Preparation | First text after admission | Request total |
|---|---:|---:|---:|
| [Candidate first](../checks/layout/host.log) | 9.47 s | 7.27 s | 25.25 s |
| [Control second](../checks/layout/control.log) | 9.50 s | 5.97 s | 24.84 s |
| [Control first](../checks/layout/cpu-reverse/control.log) | 16.02 s | 9.41 s | 38.71 s |
| [Candidate second](../checks/layout/cpu-reverse/host.log) | 14.17 s | 6.67 s | 28.84 s |

Preparation sums the recorded OPERANDS and BINDINGS intervals. The one-worker Linux reference does not use the AArch64 boot layout. All four executions matched the eight predictions, emitted bytes and score digests covering 1,986,560 scores. This comparison does not measure OpenCode, the browser or physical AArch64.

Repeat the [ordered release comparison](#ordered-release-comparison) against `60f696c`, including the [reverse Linux trial](#integer-contraction-comparison) before checking bindings. The extended run also builds and boots the standalone ELF twice. After linking, verify the evidence from the context directory.

```bash
python3 -B tests/placement.py "$evidence" --linked
python3 -B tests/footprint.py | cmp - "$evidence/footprint.json"
node tests/bindings.mjs "$evidence" --linked
```

## Precision and SIMD joins

The [decoder admission](../system/decoder.json) and [linked integer plans](../checks/precision/carriers.json) bind three encoded formats to two exact programs. The two dictionary formats share a weighted calculation. Each retains its own encoded fields and page identities. [Independent reconstruction](integer.py) derives the gain extrema from the record bits, recovers the index domains, checks the selected width and join, and rejects changes to the recorded plan. The [Lean laws](Precision.lean) cover disjoint partial sums, scale bounds, the largest safe count of complete instructions and the result of joining segments.

[Seven generated trials](precision.mjs) exercised three independent activations on both sides of the 32-bit and 64-bit boundaries. An independent flat integer sum checked signed extremes and mixed coordinates. The scalar test used overflow checks. The AVX2 trial used the physical byte-dot instructions. The [checkpoint row checks](../checks/precision/rows.log) also exercised each of the three admitted result widths separately through the ordered floating-point consumers. Each run checked 4,400 packed cases from six formats. Only the 32-bit results were required by the actual checkpoint. The wider trials used isolated test realizations without changing the published firmware.

The [control audit](../checks/precision/control-instructions.json) uses the exact archived firmware from `b22b681`. It checks the decoder bytes and every previously recorded worker field before reporting the additional instruction counts. In the [candidate](../checks/precision/instructions.json) the two affected AArch64 worker bodies each retain 22 signed dot instructions. Each now has four horizontal integer sums instead of eleven, with ten vector multiply-add instructions. The third signed dot worker has four horizontal sums in both builds. These are static counts. They do not establish how many times a loop ran or how long it took.

[Two-prediction trials](../checks/precision/result.json) started with no reused positions, six emulated CPUs, 2,349 MiB private RAM and a separate 1,825,767,424-byte sealed mapping. Each run read 841,154,560 direct bytes. The predictions, all 248,320 scores per prediction by digest and emitted bytes agreed. Times begin after admission.

| QEMU order | Control first prediction | Candidate first prediction | Control total | Candidate total |
|---|---:|---:|---:|---:|
| Control first | 18.41 s | 21.36 s | 26.98 s | 36.52 s |
| Candidate first | 33.42 s | 32.19 s | 44.82 s | 42.42 s |

The [pressure trial](../checks/precision/pressure.log) used 473 MiB private RAM plus the same separate mapping. It matched fresh, repeated and divergent requests. The [restoration trial](../checks/precision/resume.log) restored 45 positions across 40 layers. The [independent diskless matrix test](../checks/precision/diskless.json) still runs with 1 MiB. The [full decoder](../checks/precision/footprint.json) still needs external weight and context storage. The arithmetic transformation leaves the unique coefficient pages unchanged.

The [long control](../checks/precision/stream/previous.log) and [candidate](../checks/precision/stream/candidate.log) produced identical bytes, token IDs and eight full score digests covering 1,986,560 scores. Each evaluated 222,972,263 projection blocks, used 14,526,449,408 logical mapped bytes and read 1,646,133,248 direct bytes.

| Eight predictions under QEMU | Control | Candidate |
|---|---:|---:|
| Mapping preparation | 6.23 s | 9.61 s |
| Boot | 0.10 s | 0.17 s |
| First prediction | 17.32 s | 21.13 s |
| Following predictions per second | 0.0993 | 0.0957 |
| Total request duration | 87.82 s | 94.25 s |
| Projection intervals | 56.63 s | 59.92 s |
| Of which signed dot formats | 26.83 s | 28.39 s |
| I/O | 7.44 s | 9.39 s |
| Exposed verification and join | 9.03 s | 9.32 s |
| Other guest request time | 14.73 s | 15.63 s |

The longer request took 7.3% more elapsed time in this run. The three signed formats accounted for 1.56 s of the 6.43 s increase. The remaining projection formats and I/O also took longer. These intervals include the cost of interpreting each block. Host contention varied across the trials, and the shorter comparisons changed direction with execution order. The evidence supports exact execution across the declared widths. It does not establish a speedup.

| Linux reference order | Operand preparation and binding | First text | Total request |
|---|---:|---:|---:|
| [Candidate first](../checks/precision/host.log) | 8.86 s | 5.69 s | 21.49 s |
| [Control second](../checks/precision/control.log) | 7.73 s | 5.21 s | 18.59 s |
| [Control first](../checks/precision/cpu-reverse/control.log) | 7.08 s | 4.09 s | 16.74 s |
| [Candidate second](../checks/precision/cpu-reverse/host.log) | 7.14 s | 4.04 s | 16.84 s |

All four one-worker Linux reference trials matched the guest predictions, scores and bytes. Each started with two input positions and zero reused positions. Preparation sums the OPERANDS and BINDINGS intervals. The three signed formats required 13,063,389,184 logical byte products in each execution. Existing sharing avoided 13,271,040 group preparations. The short raw prompt and emulated CPU trials provide no measure of physical AArch64 or of a tool-enabled OpenCode request.

To reproduce, retain the previous board and Linux executables from `b22b681`. Follow the [paired guest and audit commands](#ordered-row-comparison), [host checks](#ordered-release-comparison) and [reverse host comparison](#integer-contraction-comparison). The extended guest trial now records the control audit and linked plans. The checkpoint row checks build each width in a temporary tree. The recorded row log contains the numerical checks and format counts with the per-run timing samples. Compare the plans and audit exactly, and rerun timing measurements on the target system.

```bash
node tests/carriers.mjs --evidence --linked | cmp - "$evidence/carriers.json"
python3 -B tests/instructions.py --previous "$previous/prism-board-chat.pyz" | cmp - "$evidence/control-instructions.json"
python3 -B tests/integer.py "$evidence" system/decoder.json
bash ../check.sh --laws
bash tests/rebuild.sh
```

## Diskless frame comparison

The [comparison](../checks/frames/streaming.json) uses the standalone image from `58fc99c` and the new [matrix image](../checks/frames/diskless.json). Each guest had 1,048,576 bytes of RAM, six emulated CPUs, one ELF and no storage device. The host supplied identical data by serial port. Given RAM size `R`, the fixture uses input width `floor(sqrt(R))` and one more row than the entire guest could hold at that width. A second layer consumes all first-layer outputs. Independent Python integer arithmetic supplies the expected results.

| Observation | Control | Generated frame |
|---|---:|---:|
| Sealed ELF bytes | 990,080 | 991,912 |
| First matrix coefficient bytes | 1,049,600 | 1,049,600 |
| First request | Rejected for capacity | 81 |
| Following request | 5 | 5 |
| First request including serial transport | 14.675 s | 14.619 s |

The candidate leased 6,144 bytes of input for six simultaneous row consumers. Its next matrix required 1,025 bytes. These figures measure live coefficient spans only. They exclude the input vector, outputs, CPU state, stacks, linked sections and allocator overhead. Both guests consumed the entire frame, including discarded bytes on refusal. The timings compare different outcomes.

The [bank pressure trial](../checks/frames/frame-pressure.json) has 103,200 bytes between the beginning of the heap and the RAM limit. Each independent row needs 17,201 input bytes. Six rows would exceed even that initial grant. The guest processed seven rows with five simultaneous consumers and an 86,005-byte lease. A single oversized row was refused. The next request produced all seven expected prefix energies and reclaimed the same lease. The [Lean terms](Frames.lean) establish the bound for a positive width and an available byte count after existing reservations.

The [programs](../checks/frames/programs.json) bind six observations from four Console admissions. The [artifact receipts](../checks/frames/program-images.json) identify their linked ELFs before installation of machine topology. The same prefix-energy computation appears under two acquisition plans. A different expression over the same input span can use the same generated transport. The pressure and matrix tests independently check linked placement, numerical output and settlement. The [workload test](workloads.py) checks program identities and raw executable digests, simultaneous carries, pair differences, overflow and recovery.

### Full decoder comparison

The [full trial](../checks/frames/result.json) compares the same decoder computations with the new platform binding. Each run started from two input positions and no reused positions. The eight predictions agreed on all 1,986,560 scores, emitted bytes and token IDs. Both guests evaluated 222,972,263 projection blocks, read 1,646,133,248 direct bytes and referenced 14,526,449,408 mapped bytes. The [pressure trial](../checks/frames/pressure.log) retained correctness at 473 MiB private RAM. The [restart check](../checks/frames/resume.log) restored 45 positions across 40 layers. These tests use a separate immutable mapping and block storage.

| QEMU observations | Control | Candidate |
|---|---:|---:|
| Two predictions, control first | 35.65 s | 23.24 s |
| Two predictions, candidate first | 33.09 s | 28.08 s |
| Eight predictions, mapping preparation | 7.72 s | 8.93 s |
| Boot | 0.14 s | 0.29 s |
| First prediction | 18.30 s | 19.16 s |
| Following predictions per second | 0.0862 | 0.0662 |
| Eight predictions total | 99.47 s | 124.97 s |
| Projection intervals | 66.90 s | 83.13 s |
| I/O | 7.08 s | 10.11 s |
| Exposed verification and join | 9.32 s | 11.19 s |
| Other guest request time | 16.18 s | 20.56 s |

The long trial took 25.6% more elapsed time for the candidate. Both short trials favored the candidate. Other workloads ran concurrently on the host, including compiler tests and separate emulated guests. The numerical work and demand counts stayed constant. These timings do not establish a decoder speedup. The [linked footprint](../checks/frames/footprint.json) includes 1,825,701,888 bytes of invariant coefficient pages and 18,045,468,672 distinct encoded bytes across admitted branches. They describe the current representation. They do not establish a lower bound on all exact representations.

| Single-worker Linux order | Preparation and binding | First text | Total request |
|---|---:|---:|---:|
| [Candidate first](../checks/frames/host.log) | 10.29 s | 7.78 s | 31.80 s |
| [Control second](../checks/frames/control.log) | 12.26 s | 7.57 s | 27.73 s |
| [Control first](../checks/frames/cpu-reverse/control.log) | 11.33 s | 6.54 s | 24.55 s |
| [Candidate second](../checks/frames/cpu-reverse/host.log) | 13.03 s | 7.15 s | 29.46 s |

Both Linux pairs matched all scores and output bytes. The candidate was slower in both orders. The arithmetic workload was identical. Placement and I/O varied, including 26,005 reads in the reversed control run versus 5,374 in the reversed candidate. These Linux executables do not consume the new diskless stream grammar. The runs measure the one-worker fixture and cannot predict OpenCode latency.

### Reproducing the frame tests

Retain the previous `prism-linear.elf` alongside its launcher and volume. For the initial control, build that ELF with `python3 -B tests/diskless.py "$previous/prism-linear.elf"` in the `58fc99c` board checkout using the same topology and toolchain. Use fresh candidate and evidence directories. Follow the [paired commands](#ordered-row-comparison), the [Linux comparison](#ordered-release-comparison) and the [reverse Linux comparison](#integer-contraction-comparison). The extension command builds the diskless matrix twice, checks the same executable bytes and observations, qualifies all programs, runs both memory tests and preserves the sealed ELF beside the candidate launcher. Its control digest must match the archived trial.

From `bare-metal/context`, the following commands replay the published evidence, regenerate the linked artifacts and run the workload checks.

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
python3 -B tests/streaming.py checks/precision checks/frames
python3 -B tests/frame_pressure.py checks/frames
python3 -B tests/workloads.py 8
```

To rerun the diskless measurements alone, copy `result.json` and `diskless.json` from the candidate's checks into an empty trial directory. Leave the published evidence intact.

```bash
python3 -B tests/programs.py --record "$trial" "$previous/prism-linear.elf" "$candidate/prism-linear.elf"
cmp "$trial/programs.json" checks/frames/programs.json
cmp "$trial/program-images.json" checks/frames/program-images.json
```

For an online replay of the six public definitions against the current Prism Console, run `node tests/issue.mjs --verify system/board.json examples/*.json system/decoder.json`. This transmits the public definitions to the Console and checks the admitted addresses and actual emitted WASM bytes without rewriting any pins. The [recorded replay](../checks/frames/console-replay.log) matched across specification versions 1.60.0 and 1.60.2. Each line gives the model, address, executable byte count, pinned specification version and replayed version. The Console check covers admission and lifecycle emission. Local linking, numerical differentials and guest execution supply separate evidence.

## Processor entry comparison

The [firmware comparison](../checks/entry/result.json) uses `30fc656` as its control. Both images ran with six QEMU TCG processors, 2,349 MiB private RAM, a 1,825,767,424-byte immutable mapping and the same checkpoint volume. Each started with the same two fresh input tokens. The short comparisons reverse launch order. Each comparison checked all 248,320 scores per prediction and the output bytes.

| Trial | Control first | Candidate first | Control through last | Candidate through last |
|---|---:|---:|---:|---:|
| Control first, two predictions | 14.39 s | 12.80 s | 22.02 s | 20.59 s |
| Candidate first, two predictions | 14.15 s | 13.52 s | 21.75 s | 21.02 s |
| Eight predictions | 14.49 s | 14.04 s | 75.79 s | 71.39 s |

In the long trial, launcher preparation took 5.72 and 5.75 seconds respectively, and boot took 94 and 135 ms. Those costs are separate from the table. After the first prediction, generation averaged 0.114 and 0.122 predictions per second. Both guests reported 1,646,133,248 bytes installed and 65,536 transient bytes, 14,526,449,408 mapped bytes and 222,972,263 streamed blocks. Mapped bytes measure accesses to views, not distinct physical reads. I/O alone changed from 7.31 to 3.96 seconds, verification from 7.44 to 7.66 seconds and coefficient streams from 48.39 to 47.95 seconds. This sample cannot attribute the elapsed difference to the reset implementation. The remaining request time includes synchronization and other decoder work.

The candidate prepared 27,827 invariant pages and 225 active bindings before accepting input. The [readiness record](../checks/entry/readiness.json) separates invariant, conditional and excluded demand. The 473 MiB pressure trial also requires the immutable mapping and backing volume. The [continuation check](../checks/entry/coexist.json) covers restoration at position 45 and simultaneous ownership of distinct sessions. The full decoder still depends on external storage.

The [Linux CPU trial](../checks/entry/host.log) and its [reverse order](../checks/entry/cpu-reverse/host.log) used one worker and the same input. All eight readouts matched the guest in both orders. Each launch reported zero reused positions. The table separates preparation of operands and bindings from request latency. This executable shares the decoder and runs under Linux. The generated A64 entry runs only in the bare-metal trials.

| Order | Build | Preparation | First text | Request total |
|---|---|---:|---:|---:|
| Candidate first | Candidate | 6.82 s | 4.09 s | 16.22 s |
| Candidate first | Control | 7.11 s | 4.22 s | 17.09 s |
| Control first | Control | 7.52 s | 4.32 s | 17.61 s |
| Control first | Candidate | 7.23 s | 4.13 s | 16.78 s |

The [planning record](../checks/entry/planning.json) covers one invocation of the host compiler. Its six measured phases total 396.14 ms. Compiler and projection setup took 128.13 ms, base and dispatch admission 9.85 ms, lifecycle compilation and replay 121.44 ms, arithmetic 3.14 ms, decoder and platform 46.70 ms and lexical lowering 86.88 ms. The timer excludes Node startup, network admission, the final Rust build, image assembly and the comparison of all 27 regenerated products with their linked sources. Source-only replay regenerates the 26 products that require no vocabulary and checks the structure of the lexical receipt. Linked replay and the independent clean build regenerate all 27, including the lexical product from authenticated checkpoint tables. Replay compares the bytes and timing dimensions without requiring identical elapsed times.

The [alternate platform](../checks/entry/scratch.json) uses the first sufficient prefix of the reversed volatile register grant. This lowering needed two live temporaries, x15 and x14. Both platforms use the same architecture. All six diskless programs changed their executable addresses and binary digests while retaining their computation and transport identities. Each booted and passed its numerical checks. In the [larger frame trial](../checks/entry/streaming.json), the matrix occupied 1,049,600 logical bytes with 6,144 live coefficient bytes in a 1 MiB guest. The responses were 81 and then 5. The guest used serial input without a block device.

The [entry audit](../checks/entry/processor.json) checks 58 instructions and 64 literal bytes across nine symbols. The verifier rejected every one of 2,368 individual bit changes and the independent inventory refused three additional processor operations injected elsewhere in the executable. See the [trust boundary](../../RUNTIME.md#processor-entry-and-ownership) for the limits of those checks.

To reproduce the processor entry comparison, check out `8c9f7b1`. After building the candidate, replay from `bare-metal/context` with the same SDK and toolchain. The final command contacts Prism Console with the public models. The other checks can use committed receipts.

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
node tests/planning.mjs checks/entry/planning.json
python3 -B tests/processor.py | cmp - checks/entry/processor.json
python3 -B tests/registers.py checks/entry
node tests/issue.mjs --verify system/board.json checks/entry/scratch.json system/decoder.json
```

To repeat the alternate guest trial independently, copy `scratch.json`, `programs.json`, `program-images.json` and `diskless.json` from `checks/entry` into an empty directory and run `python3 -B tests/registers.py "$trial" --run` with that directory. The test isolates the candidate pins and regenerates each executable in a temporary tree. The [recorded online replay](../checks/entry/console-replay.log) verifies both board admissions and the decoder against Console 1.60.2. ELF semantics and numerical comparisons are local checks.

## Physical observation comparison

The control is `8c9f7b1`. The [new board](../system/board.json) supplies the interrupt, DMA and counter facts. The [52-step workflow](../checks/signals/physical-flow.json) starts from one shared board admission, then resolves nine physical observation programs and the shared interrupt routing equations. The final step binds the firmware digest, checked functions and the inventory of remaining executable bytes. Prism Console verified the queued graph with no contradictions. This receipt checks the declared dependencies. Guest traces and the independent ELF decoder supply execution evidence.

Both launch orders used the [same two fresh input tokens](../checks/shared/raw.txt) on six emulated AArch64 processors with 2,349 MiB of private memory, 1,825,767,424 bytes of immutable mapping and the same external volume. All 248,320 scores per prediction and all output bytes matched. [Request durations](../checks/signals/result.json) exclude preparation and boot.

| Trial | Control first | Candidate first | Control total | Candidate total |
|---|---:|---:|---:|---:|
| Control first, two predictions | 11.75 s | 13.58 s | 18.09 s | 21.12 s |
| Candidate first, two predictions | 13.55 s | 11.91 s | 20.81 s | 18.53 s |
| Eight predictions | 13.15 s | 12.96 s | 63.79 s | 67.08 s |

The short trials favored the first guest in both orders. In the longer trial, generation after the first prediction averaged 0.138 predictions/s in the control and 0.129 predictions/s in the candidate. Preparation took 5.57 and 5.27 seconds respectively. Boot took 91 and 90 ms. The candidate took 3.29 seconds longer from request to final prediction. The comparison cannot isolate the cost of moving inlined operations behind shared physical calls.

| Long request counter | Control | Candidate |
|---|---:|---:|
| I/O | 2.73 s | 5.11 s |
| Verification | 6.85 s | 7.00 s |
| Coefficient streams | 43.32 s | 43.73 s |
| Remaining request interval | 10.89 s | 11.23 s |
| Directly installed bytes | 1,646,133,248 | 1,646,133,248 |
| Transient bytes | 65,536 | 65,536 |
| Mapped view bytes | 14,526,449,408 | 14,526,449,408 |
| Blocks evaluated | 222,972,263 | 222,972,263 |

The remaining interval includes synchronization and other execution. Mapped view bytes measure consumption across repeated visits. The pressure comparison passed at 473 MiB private memory with the same separate mapping. The [checkpoint trial](../checks/signals/coexist.json) restored 45 positions across 40 layers and refused duplicate ownership. The [standalone matrix](../checks/signals/streaming.json) streamed 1,049,600 logical coefficient bytes with 6,144 live coefficient bytes in 1 MiB RAM and produced 81 and then 5. This guest has no block device. The full decoder still requires one.

The [Linux comparison](../checks/signals/host.log) and [reverse order](../checks/signals/cpu-reverse/host.log) each processed the same two new positions with one worker and generated eight predictions. Every score digest and output byte agreed with the corresponding guest trial. The Linux executable shares the numerical decoder and uses its host timing facilities. These measurements do not exercise the A64 observation instructions.

| Launch order | Linux executable | Operand and binding preparation | First text | Total after submission |
|---|---|---:|---:|---:|
| Candidate first | Candidate | 6.68 s | 3.82 s | 16.41 s |
| Candidate first | Control | 7.71 s | 4.25 s | 17.02 s |
| Control first | Control | 7.46 s | 4.16 s | 16.50 s |
| Control first | Candidate | 6.94 s | 4.26 s | 17.95 s |

One [compiler invocation](../checks/signals/planning.json) measured 405.85 ms across its six disjoint phases. Setup, dispatch, lifecycle verification, arithmetic, decoder and board compilation, and lexical lowering took 116.45, 5.83, 142.77, 2.19, 46.02 and 92.60 ms. These intervals exclude process startup, Console transport, the final compiler and linker, and the comparison with the 27 linked products.

The [processor audit](../checks/signals/processor.json) covers 114 instructions in 18 functions with 64 literal bytes. The verifier refused all 4,160 single-bit changes to that region. It also refused all 17 tested duplicate system effects outside the region. The remaining executable spans 484,668 bytes, with 7 traps, 45 clear-exclusive instructions, 3 instruction synchronization barriers and 1,240 no-ops in the system instruction inventory. The previous decoder had 57 virtual counter reads outside the checked region. The new firmware has one counter read inside the shared program.

The six [diskless programs](../checks/signals/program-images.json) share 16 identical board function bodies with the decoder. The two reset branches use their own linked destinations. The [alternate board](../checks/signals/registers.json) changes temporary register ownership and moves the private signal from line 0 to line 15. The signal and listener instructions must change. Claim, completion, DMA and counter instructions must remain identical. The arithmetic and transport addresses are independent of these grants.

At `e8d1025`, from `bare-metal/context` with the linked image and pinned dependencies, run the following checks. The final two commands contact the public Console. The other commands use local evidence.

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
python3 -B tests/assignments.py
python3 -B tests/processor.py | cmp - checks/signals/processor.json
python3 -B tests/registers.py checks/signals
node tests/observations.mjs checks/signals
node tests/observations.mjs checks/signals --verify
node tests/issue.mjs --verify system/board.json checks/signals/scratch.json system/decoder.json
```

The [register tests](interrupts.rs) check all 988 shared interrupt IDs at each trigger polarity. The [assignment test](assignments.py) assembles 240 private signal and scratch choices and checks the resulting 7,200 instructions without executing unadmitted images. To rerun both admitted boards, copy `scratch.json`, `programs.json`, `program-images.json` and `diskless.json` from `checks/signals` into an empty directory and run `python3 -B tests/registers.py "$trial" --run`. The [notification trial](../checks/signals/notifications.log) also exercises an unrelated device completion before a worker notification.

## Interrupt ownership comparison

The control is `e8d1025`. The [board contract](../system/board.json) declares the publication and dispatch paths. The [82-step Console workflow](../checks/claims/physical-flow.json) covers both the platform and the linked dispatcher. Its guards describe mutually exclusive possibilities. The workflow verifies dependencies. The [binary check](dispatch.py), [register oracle](interrupts.rs) and guest executions check different aspects of physical realization.

### Ownership storage

Both QEMU workloads reported 288 controller lines and 32 discovered ports. The previous `AtomicPtr` array required 2,304 bytes before allocator rounding or any per-owner boxes. The new [decoder](../checks/claims/candidate.log) requests one 8-byte word. The [standalone guest](../checks/claims/diskless.json) requests zero bitmap bytes. The device map was already present in the immutable input bank. The general map header, grants held in device objects and allocator metadata are outside this comparison. The decoder's [linked end](../checks/claims/footprint.json) moved up by 1,056 bytes. These numbers establish a reduction in mutable registration storage only.

The [notification trial](../checks/claims/notifications.log) exercises a foreign device line while the primary awaits a private signal. The primary must resume the wait. It then raises and consumes its private signal. The [other assignment](../checks/claims/registers.json) changes the signal number and scratch grant. Device-tree tests reject duplicate addresses, duplicate lines, misalignment and short regions. They also exchange two valid line assignments and check the resulting order. A separate register file covers zero and nonzero status, invalid status, wrong owners, duplicate grants and a port set larger than an atomic word.

The [linked dispatch record](../checks/claims/dispatch.json) covers 202 instructions and all four direct branches to claim and completion in the decoder. Replacing each of 14 selected instructions individually with an A64 NOP failed verification. The [compiler tests](claims.mjs) rejected 550 invalid variants. The [consumer tests](grants.py) compiled the bound wait and rejected six attempts to forge a grant, move it twice, change its address, use a bare line or install a callback. The [Lean proofs](Claims.lean) establish the effect of inserting one ordinal into an arbitrary bitmap and the preservation of the requested observation across finite prefixes of other retirements. See the [trust boundary](../../RUNTIME.md#interrupt-ownership) for the scope of these checks.

### Comparison method

The [paired measurements](../checks/claims/result.json) use two fresh input positions, six emulated AArch64 CPUs, 2,349 MiB private RAM and a separate immutable mapping of 1,825,767,424 bytes. The two-prediction trial runs in both launch orders. The long comparison uses the previous release's eight-prediction trajectory. First prediction and total time exclude preparation and boot.

| QEMU trial | Control first | Candidate first | Control total | Candidate total |
|---|---:|---:|---:|---:|
| Control runs first, two predictions | 14.83 s | 14.51 s | 22.21 s | 22.52 s |
| Candidate runs first, two predictions | 14.76 s | 15.16 s | 23.00 s | 23.03 s |
| Eight predictions | 15.15 s | 14.29 s | 72.73 s | 71.66 s |

Each score digest covers all 248,320 numerical scores. Both firmware builds agreed at every measured position and emitted identical bytes. In the long run, the seven subsequent predictions averaged 0.122 predictions/s in both builds. The short runs were slightly slower overall in the candidate. There is no demonstrated throughput improvement.

| Eight-prediction demand | Control | Candidate |
|---|---:|---:|
| Launcher preparation | 6.26 s | 5.61 s |
| Boot | 103 ms | 95 ms |
| Coefficient streams | 49.04 s | 48.04 s |
| I/O | 2.82 s | 3.37 s |
| Verification | 8.18 s | 7.56 s |
| Remaining request interval | 12.69 s | 12.70 s |
| Directly installed bytes | 1,646,133,248 | 1,646,133,248 |
| Transient bytes | 65,536 | 65,536 |
| Mapped view bytes | 14,526,449,408 | 14,526,449,408 |
| Blocks | 222,972,263 | 222,972,263 |

The request interval comes from guest ticks. Its remainder includes synchronization and other execution. Mapped view bytes count repeated visits. The [planning measurement](../checks/claims/planning.json) covered 27 artifacts and 437.31 ms in six disjoint compiler phases, including 47.58 ms for the decoder and platform. This excludes Console transport, process startup, Rust compilation and linking.

The [pressure run](../checks/claims/pressure.log) retained the separate mapping while reducing private RAM to 473 MiB. The [overlap check](../checks/claims/coexist.json) resumed 45 positions and refused duplicate ownership. The [diskless matrix](../checks/claims/diskless.json) ran in 1 MiB, without a block device. This does not establish a diskless full decoder.

### Linux control

The [one-worker Linux reference](../checks/claims/host.log) runs the numerical program on the host. It does not execute the guest interrupt program. Each of the four runs matched the same 1,986,560 scores by digest and the same output bytes. Preparation sums the operand and binding intervals, separately from request time.

| Order | Build | Preparation | First text | Eight predictions | Reader calls |
|---|---|---:|---:|---:|---:|
| Candidate first | Candidate | 7.57 s | 4.55 s | 17.57 s | 6,877 |
| Candidate first | Control | 7.84 s | 4.65 s | 17.74 s | 26,005 |
| Control first | Control | 7.54 s | 4.33 s | 17.21 s | 26,005 |
| Control first | Candidate | 7.58 s | 4.30 s | 18.03 s | 26,005 |

The first run used a different read plan. The [reverse run](../checks/claims/cpu-reverse/host.log) did not repeat that reduction. An interrupt ownership change cannot explain a Linux reader speedup.

### Reproduction

At `1a1a2c0`, run the [full guest comparison](#full-guest-comparison) with the `e8d1025` control, then the Linux comparisons in both orders. For the current linked firmware run the following commands in `bare-metal/context`. The last two contact the public Console.

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
python3 -B tests/dispatch.py | cmp - checks/claims/dispatch.json
python3 -B tests/placement.py checks/claims --linked
python3 -B tests/registers.py checks/claims
node tests/observations.mjs checks/claims
node tests/observations.mjs checks/claims --verify
node tests/issue.mjs --verify system/board.json checks/claims/scratch.json system/decoder.json
```

## Transport ownership comparison

The control is `1a1a2c0`. The [board](../system/board.json) now declares the dependency graph from stable device observation through queue withdrawal. The [177-step Console workflow](../checks/transport/physical-flow.json) binds the platform, projections and audited regions. Local closure checks rejected 437 invalid contracts. All six permitted publication orders for the three address tables compiled and ran against an [independent bus](device.rs). For the test queue with five live chains, the oracle ran all 120 completion orders and all 16 partitions of each order into notifications across cursor wrap. Bad status, head, length, credits, role and capacity observations have separate refusal cases.

The [Lean proofs](Queue.lean) cover the arithmetic and single-use laws. The [linked record](../checks/transport/dma.json) covers 2,924 bytes of activation, 1,668 of submission and 712 of withdrawal. Removing each of 53 selected instructions individually made the checker reject the image. The [dispatch check](../checks/transport/dispatch.json) covers 206 instructions and refused 18 more substitutions. These are targeted checks of the linked compiler output. In particular, the submission checker tracks visibility across both edges of conditional branches. It relies on the bound on whole chains to rule out the compiler's zero-count exit after notification. It does not prove that bound from machine instructions. Rust pointer validity, device conformance and liveness remain assumptions.

### Guest observations

The [paired runs](../checks/transport/result.json) start with two fresh input positions under QEMU TCG with six AArch64 CPUs, 2,349 MiB private RAM and a separate 1,825,767,424-byte immutable mapping. First text and total exclude launcher preparation and boot.

| Trial | Control first text | Candidate first text | Control total | Candidate total |
|---|---:|---:|---:|---:|
| Control first, two predictions | 11.89 s | 11.80 s | 18.57 s | 18.70 s |
| Candidate first, two predictions | 12.83 s | 12.46 s | 20.33 s | 19.79 s |
| Eight predictions | 13.43 s | 14.20 s | 71.75 s | 57.11 s |

Output bytes and the digests of all 248,320 scores agreed at every prediction. The seven subsequent predictions averaged 0.120 predictions/s in the control and 0.163 in the candidate. The longer run took 20.4% less elapsed time, with a slower first result. The short comparisons changed direction across launch orders. One longer pair cannot establish a sustained improvement or isolate the effect of transport changes.

| Eight-prediction demand | Control | Candidate |
|---|---:|---:|
| Launcher preparation | 5.43 s | 5.85 s |
| Boot | 91 ms | 101 ms |
| Coefficient streams | 46.03 s | 38.55 s |
| I/O | 6.35 s | 2.47 s |
| Verification | 7.19 s | 6.30 s |
| Remaining request interval | 12.20 s | 9.79 s |
| Directly installed bytes | 1,646,133,248 | 1,646,133,248 |
| Transient bytes | 65,536 | 65,536 |
| Mapped view bytes | 14,526,449,408 | 14,526,449,408 |
| Blocks | 222,972,263 | 222,972,263 |

Guest counters measure elapsed intervals. The remainder includes synchronization and other work. Mapped bytes count repeated visits. The [planning phases](../checks/transport/planning.json) summed to 393.22 ms for 27 artifacts, excluding remote admission, process startup, Rust compilation and linking.

The [pressure run](../checks/transport/pressure.log) kept the mapping and reduced private memory to 473 MiB. Repeat, extension, reset and truncation matched. The [continuation test](../checks/transport/coexist.json) resumed 45 positions across 40 layers and rejected a duplicate session. The [standalone matrix](../checks/transport/diskless.json) booted from a reproducible 997,464-byte ELF in 1 MiB with no attached storage. The full decoder still requires [external operands](../checks/transport/footprint.json) and block devices.

The [readiness partition](../checks/transport/readiness.json) assigns 730 invariant operands before receiving any prompt. Their current representation alone spans 1,822,419,456 logical bytes, exceeding 1 GiB. This is a property of that encoding and demand set. It establishes no information-theoretic lower bound for another verified encoding. The remaining conditional and selected operands still require input-dependent resolution. A [corrupted continuation](../checks/transport/corrupt.log) failed its identity check.

### Host reference

The [Linux reference](../checks/transport/host.log) exercises the numerical program directly on one worker. It bypasses the guest device path. Preparation sums operand and binding intervals. Each trial compared 1,986,560 scores by digest and checked output bytes.

| Order | Build | Preparation | First text | Eight predictions | Reader calls |
|---|---|---:|---:|---:|---:|
| Candidate first | Candidate | 7.19 s | 4.19 s | 16.90 s | 5,438 |
| Candidate first | Control | 7.28 s | 4.15 s | 16.32 s | 26,005 |
| Control first | Control | 6.59 s | 3.79 s | 15.18 s | 26,005 |
| Control first | Candidate | 6.87 s | 3.91 s | 16.28 s | 26,005 |

The [second order](../checks/transport/cpu-reverse/host.log) did not repeat the first run's lower read count. Both Linux candidate runs took longer than their controls. No native speedup is established.

### Reproducing the queue checks

At `ec5078b`, use the [full guest comparison](#full-guest-comparison) with the `1a1a2c0` control and the Linux comparisons in both launch orders. From `bare-metal/context`, with the linked candidate in place, replay the checks below. The last two commands contact the public Console.

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
python3 -B tests/dma.py | cmp - checks/transport/dma.json
python3 -B tests/dispatch.py | cmp - checks/transport/dispatch.json
python3 -B tests/placement.py checks/transport --linked
python3 -B tests/registers.py checks/transport
node tests/observations.mjs checks/transport
node tests/observations.mjs checks/transport --verify
node tests/issue.mjs --verify system/board.json checks/transport/scratch.json system/decoder.json
```

## Physical interval comparison

The control is `ec5078b`. The [linear board model](../checks/span/board.json) specifies the complement of live allocations and active loans. The same record width governs the linked reservation and the guest allocator. The [194-step workflow](../checks/span/physical-flow.json) binds these relationships to the projected platform and the firmware. The [linked owner check](../checks/span/partition.json) covers the allocation and release symbols. It checks the affinity barrier, foreign refusal and confinement of observed non-stack writes to the primary path. It assumes the panic ABI and stack and does not prove the contents of individual writes.

The [Lean laws](Intervals.lean) cover interval difference, conservation, union, least aligned placement, fragment capacity, recovered pages and descending leases. The [independent oracle](intervals.rs) matched 594,432 placement queries per layout across two field orders, with every occupancy mask in the eight-cell test domain. The link and reservation checks rejected 196 invalid definitions. The occupancy verifier also checks byte and page conservation in the recorded guest traces.

### Private memory

The [two launch orders](../checks/span/result.json) used six AArch64 CPUs under QEMU TCG, two fresh input positions, 2,349 MiB private RAM and a 1,825,767,424-byte immutable mapping. The [pressure trial](../checks/span/pressure.log) derives its RAM grant from the first observation in the full run. It exercises misses, exact repeat, divergence and overflow under pressure. The smaller grant is a successful test point, not an exhaustive minimum. The standalone [diskless workload](../checks/span/diskless.json) uses 1 MiB without either external operand mapping or block storage.

| Memory measure | Control | Interval representation |
|---|---:|---:|
| Linked end offset in bytes | 18,586,432 | 18,557,568 |
| Modeled workspace bytes per position | 858,216 | 839,888 |
| Private RAM in pressure case | 473 MiB | 423 MiB |
| Weight slots after two predictions | 34,834 | 35,754 |
| Weight slots after eight predictions | 33,482 | 34,921 |

Each weight slot is 65,536 bytes. In the [long guest run](../checks/span/stream/candidate.log) the maximum live payload was 156,163,355 bytes. Rounded storage peaked at 156,212,608 bytes and the highest occupied address spanned 156,623,648 bytes from the aligned heap base. The extrema can occur at different times. They exclude the linked image, stacks, immutable mapping and weight slots. The [eleven-request run](../checks/span/board.log) needed 48,345,265 interval visits for 133,057 successful grants, including visits during release. In the long run the allocator visited 74,616,163 records for 105,813 grants. These counts identify search work without assigning all remaining elapsed time to it.

### Elapsed time

| Guest trial | Control first text | Candidate first text | Control total | Candidate total |
|---|---:|---:|---:|---:|
| Control first, two predictions | 12.99 s | 10.91 s | 20.49 s | 17.69 s |
| Candidate first, two predictions | 9.76 s | 10.07 s | 15.12 s | 16.05 s |
| Eight predictions | 9.83 s | 13.07 s | 58.22 s | 67.02 s |

The seven following predictions averaged 0.145/s and 0.130/s respectively. The candidate took 15.1% longer in the long comparison. Short results changed direction across launch orders. All output bytes and all 248,320 scores per prediction matched by digest.

| Eight-prediction demand | Control | Candidate |
|---|---:|---:|
| Launcher preparation | 4.64 s | 5.24 s |
| Boot | 76 ms | 93 ms |
| Coefficient streams | 36.28 s | 37.43 s |
| I/O | 6.66 s | 2.63 s |
| Verification | 5.42 s | 5.92 s |
| Remaining guest interval | 9.86 s | 21.07 s |
| Directly installed bytes | 1,646,133,248 | 1,646,133,248 |
| Transient bytes | 65,536 | 65,536 |
| Mapped view bytes | 14,526,449,408 | 14,526,449,408 |
| Blocks | 222,972,263 | 222,972,263 |

Guest ticks cover the request. The remainder includes allocation, synchronization and other computation. The [compiler phases](../checks/span/planning.json) summed to 336.49 ms across 27 artifacts, excluding process startup, Console requests, Rust compilation and linking. The updated implementation has its own continuation contract. Its [45-position restoration](../checks/span/coexist.json) used a checkpoint written by this same implementation.

### Linux reference and reproduction

The [Linux reference](../checks/span/host.log) and [reverse comparison](../checks/span/cpu-reverse/host.log) use the same debit rules with the host allocator. Each matched the 1,986,560 numerical scores and emitted bytes. Preparation sums the operand and binding times.

| Order | Build | Preparation | First text | Eight predictions | Reader calls |
|---|---|---:|---:|---:|---:|
| Candidate first | Candidate | 6.81 s | 3.88 s | 15.73 s | 5,394 |
| Candidate first | Control | 6.65 s | 3.69 s | 15.05 s | 5,448 |
| Control first | Control | 6.64 s | 3.75 s | 15.17 s | 26,005 |
| Control first | Candidate | 6.35 s | 3.68 s | 15.14 s | 26,005 |

At `61ee80c`, use the [full guest comparison](#full-guest-comparison) with `ec5078b` as control and run both host orders. The following checks operate from `bare-metal/context` with a staged image. The last two contact the public Console.

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
node tests/intervals.mjs
python3 -B tests/partition.py | cmp - checks/span/partition.json
python3 -B tests/series.py --linked
node tests/observations.mjs checks/span --verify
node tests/issue.mjs --verify system/board.json checks/span/scratch.json system/decoder.json
```

## Indexed physical interval comparison

This comparison uses `61ee80c` as the linear control. Both builds use the least aligned free address, merge adjacent returns and delay publication of weight capacity until revocation. The [indexed board](../checks/tree/board.json) adds a subtree maximum and a height bound. The four-word representation charges 32-byte quanta on this target. The linear control charged 16-byte quanta. Inserting or removing a gap can change several records. A visit counts an inspection of a nonempty record, including maintenance during release. Per-visit instruction cost differs across implementations.

### Physical verification

The [206-step workflow](../checks/tree/physical-flow.json) binds the search and update laws, executable sources, direct-call closure and stack evidence. The [independent audit](../checks/tree/partition.json) checks the linked guard and refusal paths, 13 direct call and tail sites, and 89 non-stack store sites. It rejects mutations of the five guard sites, the direct edges and the initial stack reservations. The linked allocator and its helpers require at most 12,416 stack bytes under the subtree descent and ABI assumptions. This local bound excludes other callers, interrupts and non-returning panic code.

The [Lean proofs](Intervals.lean) establish that pruning preserves first eligible placement even with position-dependent alignment. They also cover rotation order, maximum width, local balance, height bounds and the packed height representation. These results assume well-formed input trees and the stated splice preconditions. The [byte oracle](intervals.rs) checked 1,315,840 aligned queries in each of two record layouts and reconstructed all maximal gaps after interleaved splits, grants and returns. The compiler refused 288 malformed extent contracts. The [recorded evidence](../checks/tree/board.log) includes 11 settlements. Seven further settlements across the other cases bring the total to 18.

### Memory and search work

| Measure | Linear | Indexed |
|---|---:|---:|
| Linked end offset in bytes | 18,557,568 | 18,561,616 |
| Workspace debit per input position in bytes | 839,888 | 840,096 |
| Pressure trial private RAM | 423 MiB | 423 MiB |
| Visits over 133,057 grants in 11 requests | 48,345,265 | 16,543,228 |
| Visits over 105,813 grants in eight predictions | 74,616,163 | 13,591,920 |
| Eight predictions, peak payload bytes | 156,163,355 | 156,163,355 |
| Peak rounded bytes | 156,212,608 | 156,321,760 |
| Maximum span in bytes | 156,623,648 | 156,673,984 |
| Available weight pages after two predictions | 35,754 | 35,754 |
| Available weight pages after eight predictions | 34,921 | 34,920 |

The [long guest control](../checks/tree/stream/previous.log) and [candidate](../checks/tree/stream/candidate.log) used identical private memory, immutable mappings, input positions and numerical demand. Record visits decreased by 81.8%. The increase in peak rounded bytes was 109,152. One fewer 65,536-byte weight slot remained after settlement. The grant in the [pressure case](../checks/tree/pressure.log) follows from observed page demand and does not establish the minimum possible RAM.

### Guest timing

The [paired trials](../checks/tree/result.json) ran under QEMU TCG with six AArch64 CPUs, 2,349 MiB of private RAM and a 1,825,767,424-byte immutable mapping. Each measured generation began with an empty prefix and two input positions. The separate [restore trial](../checks/tree/coexist.json) resumed 45 positions under the candidate's own continuation contract.

| Order and output count | Linear first text | Indexed first text | Linear total | Indexed total |
|---|---:|---:|---:|---:|
| Linear first, two predictions | 15.63 s | 16.29 s | 24.57 s | 24.73 s |
| Indexed first, two predictions | 15.59 s | 17.04 s | 25.36 s | 26.32 s |
| Linear first, eight predictions | 18.11 s | 14.63 s | 82.30 s | 65.66 s |

The long run completed 20.2% sooner. The seven following predictions averaged 0.109/s and 0.137/s. Both short comparisons took longer with the index. The long comparison has a single launch order and host load can vary. These measurements do not establish a general latency improvement. Emitted bytes and all 248,320 scores per prediction matched by digest.

| Eight-prediction demand | Linear | Indexed |
|---|---:|---:|
| Launcher preparation | 5.94 s | 5.17 s |
| Boot | 88 ms | 100 ms |
| Coefficient streams | 45.97 s | 45.47 s |
| I/O | 3.99 s | 1.40 s |
| Verification | 7.34 s | 6.98 s |
| Remaining guest interval | 25.04 s | 11.82 s |
| Directly installed bytes | 1,646,133,248 | 1,646,133,248 |
| Transient bytes | 65,536 | 65,536 |
| Mapped view bytes | 14,526,449,408 | 14,526,449,408 |

The remainder includes allocation, synchronization and other computation. The [measured compiler phases](../checks/tree/planning.json) totaled 395.22 ms. They exclude process startup, Console access, Rust compilation and linking.

### Linux comparison and diskless builds

The [Linux traces](../checks/tree/host.log) and [second launch order](../checks/tree/cpu-reverse/host.log) matched every score and emitted byte on the eight-prediction path. Linux uses its host allocator. This comparison measures the complete linked build with the revised workspace debit. It does not exercise the AArch64 free index.

| Order | Build | Preparation | First text | Eight predictions | Reader calls |
|---|---|---:|---:|---:|---:|
| Indexed first | Indexed | 7.51 s | 4.42 s | 18.07 s | 26,005 |
| Indexed first | Linear | 7.98 s | 4.83 s | 17.36 s | 26,005 |
| Linear first | Linear | 7.67 s | 3.91 s | 16.26 s | 11,495 |
| Linear first | Indexed | 7.18 s | 4.25 s | 17.35 s | 26,005 |

Each of the [six linked observations](../checks/tree/program-images.json) and its [detached processor build](../checks/tree/registers.json) carries a digest of the independent heap audit. When the compiler inlines the global allocator, the audit requires a single-entry guarded path to each direct partition call. It assumes ELF function boundaries and no indirect entry into those blocks. The [diskless trial](../checks/tree/diskless.json) booted with 1 MiB and no block or operand mapping. The full decoder still requires external operands.

At `fa24821`, use the [full guest comparison](#full-guest-comparison) with `61ee80c` as control and run both host orders. This revision's reproducible frame builds use a temporary directory outside the checkout. Building directly under the checkout can include a temporary path in Rust diagnostic metadata. Run the following from `bare-metal/context` with a staged image. The final two commands contact the public Console.

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
node tests/intervals.mjs
python3 -B tests/partition.py | cmp - checks/tree/partition.json
python3 -B tests/series.py --linked
node tests/observations.mjs checks/tree --verify
node tests/issue.mjs --verify system/board.json checks/tree/scratch.json system/decoder.json
```

## Frame compilation comparison

The control is `fa24821`. The [frame unit](../system/unit.mjs) resolves the configuration export through the board's declared source dependencies. The board and decoder receipts change. The indexed heap and decoder arithmetic are unchanged. All [six diskless programs](../checks/unit/program-images.json) were linked inside and outside the checkout. Each program retained its exact bytes, addresses, processor audit and heap evidence across these two locations. The [detached admission](../checks/unit/registers.json) independently exercises the same workloads under a different register and interrupt binding.

At `fa24821`, compiling two copies under the checkout could put distinct temporary directory names in Rust file locations. The outer checkout remap captured a nested generated file first. Source roots now resolve in order of specificity, with the innermost match taking precedence. The [rebuild check](programs.py) compares both output locations and verifies that the declared configuration field is a unique read-only, file-backed word with the same value in the ELF and the runtime loader. The source locations are independent of staging. Rust compiler semantics and instruction selection still belong to the trusted bootstrap.

The [Console workflow](../checks/unit/physical-flow.json) verifies 221 relationships and 14 outputs. The [local workflow replay](observations.mjs) rejected 41 substitutions and missing edges in frame composition. The [compiler tests](unit.mjs) independently refused 51 malformed declarations. The [11-request guest](../checks/unit/board.log) served 133,057 grants with 16,543,228 record visits. The pressure trial used 423 MiB private RAM. The [45-position checkpoint](../checks/unit/coexist.json) was restored within its own continuation contract.

### Request accounting

[Request replay](costs.py) checks each recorded host and guest invocation against the corresponding page width. Installed and transient bytes are disjoint destinations of verified fills. Their sum measures data received from the reader, independently of any underlying disk cache. Mapped and raw view bytes measure logical accesses and include resident reuse. Borrowed and stitched bytes partition the same logical demand at a different boundary. Adding these views to physical fill traffic would double-count work.

This revision records `installedBytes`, `transientBytes` and their sum `readBytes` in [result.json](../checks/unit/result.json). In earlier results the historical `readBytes` field measures installations alone. The replay checks the original archived field and reconstructs the complete demand from the traces. Compiler phases, activation, prefix restoration and the fresh generation interval remain separate measurements.

### Guest trials

Each run started with an empty prefix and two new input positions, six virtual CPUs, 2,349 MiB of private RAM and a 1,825,767,424-byte read-only mapping. Timings include the wait for each observation from the client. Launcher preparation and guest boot precede the request.

| Order and output count | Control first text | Candidate first text | Control total | Candidate total |
|---|---:|---:|---:|---:|
| Control first, two predictions | 12.80 s | 13.47 s | 19.56 s | 20.21 s |
| Candidate first, two predictions | 10.52 s | 9.85 s | 17.16 s | 15.27 s |
| Control first, eight predictions | 11.64 s | 11.98 s | 51.86 s | 51.64 s |

The [control](../checks/unit/stream/previous.log) and [candidate](../checks/unit/stream/candidate.log) matched all 1,986,560 scores by digest and every emitted byte. The control averaged 0.174 subsequent predictions/s and the candidate 0.176. The two short trials changed direction with launch order. The longer comparison used one launch order. The evidence establishes artifact reproducibility and numerical agreement. It does not establish a latency improvement.

| Eight-prediction demand | Control | Candidate |
|---|---:|---:|
| Launcher preparation | 4.73 s | 4.59 s |
| Boot | 83 ms | 85 ms |
| Coefficient streams | 34.60 s | 32.91 s |
| I/O | 1.91 s | 3.52 s |
| Verification | 5.57 s | 5.42 s |
| Remaining guest interval | 9.79 s | 9.79 s |
| Verified fills in bytes | 1,646,198,784 | 1,646,198,784 |
| Mapped view bytes | 14,526,449,408 | 14,526,449,408 |
| Raw view bytes | 3,483,230,112 | 3,483,230,112 |

Both builds issued 1,349 reader calls and verified 25,119 pages, including one 65,536-byte transient page. Each evaluated 222,972,263 projection units and prepared 203,118,912. Grouping avoided 1,598,208,000 logical traversal bytes against the unshared projection demand. The remainder includes synchronization and other computation. The [compiler phases](../checks/unit/planning.json) totaled 346.72 ms excluding process startup, Console access, Rust compilation and linking.

### Linux trials and reproduction

All four Linux requests matched the guest score sequence and output bytes. Each received 2,310,209,536 verified fill bytes during the measured request, including 872,087,552 installed bytes and 1,438,121,984 transient bytes. These measurements use a Linux process with host allocation and a different physical mapping. They do not establish throughput on physical AArch64 hardware.

| Order | Build | Preparation | First text | Eight predictions | Reader calls |
|---|---|---:|---:|---:|---:|
| Candidate first | Candidate | 6.04 s | 3.50 s | 14.99 s | 21,173 |
| Candidate first | Control | 6.57 s | 3.87 s | 15.12 s | 26,005 |
| Control first | Control | 6.50 s | 3.91 s | 15.37 s | 26,005 |
| Control first | Candidate | 6.75 s | 3.92 s | 15.57 s | 26,005 |

To reproduce this historical trial, use the [full guest comparison](#full-guest-comparison) at `9e1d8aa` with the control from `fa24821`. At the current revision, replay the archived receipt from `bare-metal/context`.

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
node tests/unit.mjs
python3 -B tests/programs.py
python3 -B tests/costs.py checks/unit
python3 -B tests/series.py --linked
node tests/observations.mjs checks/unit --input <system/board.json
```

## Scalar and scan comparison

The control is [9e1d8aa](https://github.com/afflom/vtensor-harness/commit/9e1d8aa) with its [archived decoder](../checks/unit/decoder.json). The [new decoder](../system/decoder.json) defines ordered scalar operations, total alternative handling and a shared position scan. The platform receipt is unchanged. The [workflow](../checks/wave/physical-flow.json) binds 330 relationships and 15 outputs. Local replay rejected 334 substitutions and dependency omissions across the numerical and frame portions. The [contract tests](scalars.mjs) rejected 29 invalid forms and distinguished 16 well-typed changes to binary64 coefficients or operations.

The [independent interpreter](scalar_oracle.rs) and [differential](scalar_trial.rs) compared 11,253 softplus inputs, 8,193 circular pairs and 119 position scans. The [three carrier runs](../checks/wave/rows.log) checked the same cases and the original packed rows. A separate admitted-language exercise changes the recurrence, observation count and layout to a scaled three-plane permutation. That exercise runs locally with the same compiler. It has no independent Console receipt.

The [phase count](phases.py) is a logical count derived from model dimensions and the frontiers in the fresh eight-prediction traces. The first two positions share one traversal. Seven single-position traversals follow. The ten attention layers consume 90 keys, 89 output queries and 20 pooled keys. The final layer omits one prompt query. The sparse selection boundary is beyond this fixture.

| Quantity | Separate phase calculations | Shared position scan |
|---|---:|---:|
| Active-position scans | 179 | 9 |
| Compressed anchors before the traversal | 20 | 20 |
| Circular pairs at 32 coordinates per scan | 6,368 | 928 |
| Peak payload of the shared position array | 0 B | 512 B |
| Workspace reservation per position | 840,096 B | 840,352 B |

The extra reservation reduces the initial capacity estimate from 2,901 to 2,900 positions per batch on the measured guest. The declared context remains 1,048,576 positions. The shared array is scoped to one traversal. Earlier anchors are calculated on demand for each layer. The count excludes intermediate stack storage, the cost of reading shared pairs and allocator overhead. It does not measure executed machine instructions or the guest's total memory peak.

### Fresh inference

The [comparison](../checks/wave/result.json) uses the same two fresh input positions, six emulated AArch64 CPUs, 2,349 MiB private memory and 1,825,767,424 bytes of shared read-only mapping. Each guest starts from an empty prefix. Elapsed intervals below begin at submission and exclude preparation and boot.

| Trial order | Decoder | First text | Next interval | Two predictions |
|---|---|---:|---:|---:|
| Control first | Control | 10.44 s | 4.89 s | 15.33 s |
| Control first | Candidate | 10.60 s | 7.01 s | 17.61 s |
| Candidate first | Candidate | 14.25 s | 7.17 s | 21.42 s |
| Candidate first | Control | 12.56 s | 6.84 s | 19.40 s |

Both short comparisons were slower with the candidate. All four received 841,154,560 fill bytes and accessed 3,631,578,880 mapped view bytes. The [pressure trial](../checks/wave/pressure.log) ran fresh, repeated and divergent requests at 423 MiB private RAM with the shared mapping still attached. The [checkpoint trial](../checks/wave/coexist.json) restored 45 positions within the new numerical contract. Prior sessions stay bound to the previous firmware.

### Extended guest trials

Each fresh run covered eight predictions and 1,986,560 ordered scores. The rate covers the seven intervals after first text. Preparation and boot are outside the response interval. The final three columns are components of guest request time.

| Launch order | Decoder | Prepare | Boot | First text | Following per second | Total response | Projections | I/O | Verify |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.97 s | 0.089 s | 13.38 s | 0.143 | 62.32 s | 41.23 s | 3.82 s | 6.23 s |
| Control first | Candidate | 6.17 s | 0.113 s | 14.88 s | 0.108 | 79.54 s | 52.59 s | 5.05 s | 7.75 s |
| Candidate first | Candidate | 5.32 s | 0.168 s | 14.99 s | 0.130 | 68.71 s | 46.89 s | 2.36 s | 7.19 s |
| Candidate first | Control | 5.38 s | 0.100 s | 13.85 s | 0.093 | 89.42 s | 61.74 s | 4.29 s | 8.42 s |

All four trials received 1,646,198,784 bytes of verified fills for the request and accessed 14,526,449,408 bytes of mapped views. They reported 222,972,263 projection units. All ten [worker inventories](../checks/wave/instructions.json) matched the [control](../checks/wave/control-instructions.json) on the recorded instruction metrics. The remaining guest interval, including synchronization and other computation, ranged from 11.04 to 14.98 seconds. The [compiler phases](../checks/wave/planning.json) totaled 486.74 ms excluding process startup, Console calls, Rust compilation and linking.

The faster decoder changed with launch order. In both pairs the second guest took longer overall. First text was slower with the candidate in each pair. Projection time changed by more than the corresponding change in the other cost components combined. These two pairs establish neither a causal explanation for that timing variation nor a reliable improvement in response latency. Routing and numerical demand remained equal. Reducing the cost of the dominant projection streams and measuring time spent waiting for them remain separate work.

### Linux comparison

The reference CLI ran the same number of new input positions and generated scores. Both orders matched all guest score digests, predicted tokens and bytes. Linux uses one worker in these runs. Preparation sums the operand and parameter binding clocks. The reported request time starts after activation.

| Order | Decoder | Preparation | First text | Eight predictions | Fill bytes | Reader calls |
|---|---|---:|---:|---:|---:|---:|
| Candidate first | Candidate | 8.45 s | 5.00 s | 18.87 s | 2,311,847,936 | 5,352 |
| Candidate first | Control | 7.38 s | 4.16 s | 16.68 s | 2,310,209,536 | 26,005 |
| Control first | Control | 7.46 s | 4.46 s | 17.33 s | 2,310,209,536 | 26,005 |
| Control first | Candidate | 14.06 s | 4.36 s | 17.90 s | 2,310,209,536 | 26,005 |

The first candidate trial retained 22 transient pages and verified 25 extra pages. Fewer reader calls did not make it faster. The other three trials had identical fill demand. Operand verification alone took 12.77 seconds during activation of the last candidate. These runs establish numerical continuity and a reduction in logical phase demand. Neither the Linux trials nor this QEMU setup establish a speedup on physical AArch64 hardware. The OpenCode service and browser were outside this comparison.

### Reproducing the scalar and scan comparison

Use the [full guest comparison](#full-guest-comparison) with a control built at `9e1d8aa`. The [extension](extend.py) runs the long trajectory in both launch orders. It derives the prediction count and RAM grant from the control record, compares full scores and bytes, and retains both elapsed intervals. Run the following from `bare-metal/context` with the matching Linux binaries and a fresh host directory.

```bash
python3 -B tests/run.py "$candidate/prism.img" > "$evidence/rows.log"
python3 -B tests/targets.py "$evidence" --run "$candidate/prism.img" "$host_results"
python3 -B tests/targets.py "$evidence" --control "$previous/prism-chat" "$candidate/prism.img" "$host_results"
cp "$host_results"/{host,control}.{log,out} "$evidence/"
python3 -B tests/targets.py "$evidence" --reverse "$previous/prism-chat" "$candidate/prism.img" "$evidence/cpu-reverse"
python3 -B tests/phases.py "$evidence" system/decoder.json
python3 -B tests/costs.py "$evidence"
```

For the published run, replay `bash ../check.sh --laws` without weights. A complete build can also run `bash tests/rebuild.sh`. For an online replay of these archived definitions, check out `e2a718b` and run `node tests/observations.mjs checks/wave --verify` and `node tests/issue.mjs --verify system/board.json checks/wave/scratch.json system/decoder.json`.

## Ordered stream comparison

The control was `e2a718b`. The [decoder model](../system/decoder.json) adds the ordinal predicate, nested index folds and grouped observation recurrence. The [Console workflow](../checks/fold/physical-flow.json) covers 353 relationships and 16 outputs. [Independent replay](observations.mjs) refused 421 changed payloads and omitted dependencies across frame and numerical nodes. The [compiler tests](streams.mjs) rejected 27 malformed stream contracts. Five [Lean results](Streams.lean) cover iteration and indexing under explicit assumptions. These checks have different scopes from the [numerical comparison](attention.rs).

### Selection, restoration and allocation

The [host test](../checks/fold/observed.log) advanced 2,567 positions with no observation, then compared three independently ranked selections in each of two index placements. The tests checked every selected half word, the pending tail and every output bit. The reference reconstructed values from the expected positions. Each selected fold requested exactly one allocation of 16,384 bytes for 4,096 binary32 outputs. The measurement starts after preparing the query and resolving selection. It includes observing the selected rows and finalization. It excludes the context directory, the key index, normalization, data restoration and the rest of inference. Appending within a preallocated group requested no additional storage.

The full-domain test covers selection across 1,048,576 logical positions. The generated suffix also matched exhaustive short intervals and cases ending at the host address limit. Full-context generation remains untested. The [correlation fixture](correlation.mjs) used the same stream lowering with the terminal field first, a single counter, an unrectified dot product and a weighted mean. This is a second local compiler test. The [diskless programs](../checks/fold/program-images.json) have their own admitted definitions.

The [checkpoint](../checks/fold/resume.log) restored all 45 positions and 67,153,183 serialized bytes. The [deferred corruption case](../checks/fold/deferred.log) refused the damaged group at first demand. The [pressure run](../checks/fold/pressure.log) matched the fresh, repeated and divergent predictions with 423 MiB private RAM and a separate 1,825,767,424-byte immutable mapping. The [ownership test](../checks/fold/coexist.json) covered simultaneous independent owners and duplicate refusal. It does not measure concurrent generation.

### Fresh two-prediction trials

Each [QEMU trial](../checks/fold/result.json) used six virtual CPUs, 2,349 MiB of private memory, the same immutable mapping and two new input positions. Response time starts after readiness. The timing includes no reuse of a previous prompt.

| Launch order | Decoder | First text | Second interval | Response |
|---|---|---:|---:|---:|
| Control first | Control | 13.41 s | 8.10 s | 21.51 s |
| Control first | Candidate | 16.59 s | 13.40 s | 30.00 s |
| Candidate first | Candidate | 14.00 s | 6.84 s | 20.83 s |
| Candidate first | Control | 11.34 s | 6.51 s | 17.85 s |

The candidate took longer in both short trials. Both versions produced the same ordered scores and output bytes. Each request received 841,154,560 bytes of verified fills.

### Extended guest trials

Each fresh run covered eight predictions and 1,986,560 ordered scores. The rate covers the seven intervals after first text. Preparation and boot are outside the response interval. The final three columns are components of guest request time.

| Launch order | Decoder | Prepare | Boot | First text | Following per second | Total response | Projections | I/O | Verify |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.86 s | 0.076 s | 11.02 s | 0.147 | 58.70 s | 38.24 s | 4.04 s | 5.67 s |
| Control first | Candidate | 4.99 s | 0.097 s | 14.37 s | 0.129 | 68.78 s | 44.16 s | 3.73 s | 6.69 s |
| Candidate first | Candidate | 5.76 s | 0.086 s | 17.16 s | 0.128 | 71.66 s | 46.06 s | 3.44 s | 7.42 s |
| Candidate first | Control | 5.25 s | 0.103 s | 14.04 s | 0.121 | 71.74 s | 48.17 s | 3.90 s | 7.15 s |

All four trials received 1,646,198,784 bytes of verified fills for the request and accessed 14,526,449,408 bytes of mapped views. They reported 222,972,263 projection units. All ten [worker inventories](../checks/fold/instructions.json) matched the [control](../checks/fold/control-instructions.json) on the recorded instruction metrics. The remaining guest interval, including synchronization and other computation, ranged from 10.76 to 14.74 seconds. The [compiler phases](../checks/fold/planning.json) totaled 385.31 ms excluding process startup, Console calls, Rust compilation and linking.

The forward comparison ran the control first. A process interruption ended the first reverse attempt before the control finished. Both reverse trials were run again from fresh boots. The table reports only complete pairs. The candidate reached first text later in each pair. The second pair had almost equal elapsed time. The projection interval accounts for about 64% of each candidate request.

[Frontier reconstruction](streams.py) counts 90 key/value commits, 89 observed queries, 449 history row visits, 7,184 head updates and 1,839,104 scalar products in the attention dots. The candidate passes 184,320 bytes of half values directly into the history extents and borrows 2,916,352 bytes of packed fields. The two changes eliminate 3,100,672 bytes of temporary payload on this trajectory. These quantities count the original elements, excluding allocation overhead and any capacity growth. None of these short histories called the sparse scorer. Its measurements are separate.

The [control](../checks/fold/stream/previous.log) requested 105,821 heap grants and the [candidate](../checks/fold/stream/candidate.log) requested 104,751. The [reverse order](../checks/fold/stream-reverse/candidate.log) reproduced those counts. Visits to the free interval index increased from 13,770,400 to 13,781,676. Peak live bytes stayed at 156,163,355 and peak occupied bytes at 156,321,760. These guest counters exclude the immutable mapping and device storage.

The independent [diskless image](../checks/fold/diskless.json) reproduced byte for byte in two builds and returned `[-45]` with a 1 MiB RAM grant. The full decoder still requires external backing. Its [distinct invariant pages](../checks/fold/footprint.json) alone occupy 1,825,701,888 bytes in the current page representation. This measurement gives no general lower bound on alternative encodings.

### Linux delivery and reproduction

The [first pair](../checks/fold/host.log) and [reverse pair](../checks/fold/cpu-reverse/host.log) matched all 1,986,560 scores and output bytes against their corresponding AArch64 trials. The activation column sums operand preparation and parameter binding. The response interval begins with the fresh input after activation. Request fills count installed and transient pages once each.

| Launch order | Decoder | Activation | First text | Response | Verified fill bytes | Reader calls |
|---|---|---:|---:|---:|---:|---:|
| Candidate first | Candidate | 7.35 s | 4.64 s | 20.28 s | 2,311,913,472 | 5,308 |
| Candidate first | Control | 7.80 s | 4.96 s | 19.77 s | 2,310,471,680 | 6,591 |
| Control first | Control | 7.93 s | 4.43 s | 17.21 s | 2,310,209,536 | 26,005 |
| Control first | Candidate | 6.73 s | 3.79 s | 16.16 s | 2,310,209,536 | 14,181 |

First text arrived earlier in both Linux comparisons. Total response time changed direction with launch order. Preparation, scheduling, page placement and external load varied. These samples establish payload and grant reductions under the measured conditions. They do not establish sustained acceleration, physical disk traffic, physical AArch64 performance, or any change to the deployed browser or OpenCode service.

For a fresh comparison follow [full guest comparison](#full-guest-comparison) and the [Linux reproduction steps](#reproducing-the-scalar-and-scan-comparison) with the previous launcher, diskless image and Linux binary built at `e2a718b`. Keep each build with its matching continuation identity. Run the following additional checks from `bare-metal/context` after building the Linux and board binaries.

```bash
bash tests/context.sh "$evidence" > "$evidence/observed.log"
python3 -B tests/streams.py "$evidence" system/decoder.json
python3 -B tests/series.py --linked
bash tests/rebuild.sh
```

The context script also runs an intentional rejection test and writes diagnostic logs. Only the six selected scan receipts and their fixture summary in `observed.log` are needed for this comparison. Replay the committed records with `bash ../check.sh --laws`. To verify this historical comparison online, check out `9e8c5f0` and run `node tests/observations.mjs checks/fold --verify` and `node tests/issue.mjs --verify system/board.json checks/fold/scratch.json system/decoder.json`.

## Recurrent state comparison

The control is `9e8c5f0`. The candidate derives initial state, live transition, optional readout and restoration from [one admitted equation](../system/decoder.json). The [physical workflow](../checks/evolve/physical-flow.json) binds the generated artifacts, their dependencies and the linked firmware. The Console verified three checkpoints. Independent composition verified 376 relationships and 17 outputs. Removing dependencies or changing the bound content failed in 481 mutation tests. [Source attribution](../checks/boundary.json) separates this evidence from the trusted implementation.

### Work established before and after input

The [startup calculation](../checks/evolve/readiness.json) places 730 invariant operands before input. In the [extended guest](../checks/evolve/stream/candidate.log), 27,827 required pages were already addressable at operand activation. The guest issued no additional reads for this phase. The launcher prepared a separate 1,825,767,424-byte mapping. The [footprint audit](../checks/evolve/footprint.json) counted 27,858 distinct pages in that mapping, plus its directory. Those pages alone exceed 1 GiB using this encoding. This measures the present layout. It cannot bound the size of every equivalent representation.

The [independent replay](evolution.py) derives 270 frames, 8,640 head updates and 1,105,920 captured rows from the nine positions in each extended run. The zero predecessor eliminates 122,880 reductions. The remaining key and query contractions account for 267,386,880 scalar product terms. Each of these trials requested all recurrent readouts. The state-only path receives separate coverage in [differential tests](corrections.rs).

A recorded frame now takes ownership of the normalized key vector. This removes a logical copy of 2,211,840 bytes across the extended run. Keys and queries now have separate allocations. Logical payload, allocation count, peak live bytes and physical traffic are distinct measurements. The [branch trace](../checks/evolve/board.log) reconstructed 491,520 rows in total. Exact repeats consumed no recurrent frames. The [checkpoint test](../checks/evolve/resume.log) recovered a 45-position prefix across 40 layers, and [deferred corruption](../checks/evolve/deferred.log) prevented publication. The [pressure trial](../checks/evolve/pressure.log) used 423 MiB private RAM in addition to the mapping.

The separate [diskless image](../checks/evolve/diskless.json) reproduced 1,000,416 bytes in two builds and returned `[-45]` with 1 MiB guest RAM. The [streamed matrix](../checks/evolve/streaming.json) processed 1,049,600 logical bytes with 6,144 live input bytes. The full decoder continues to use the sealed mapping and block devices.

### Short guest trials

The four [fresh trials](../checks/evolve/result.json) used six virtual CPUs and 2,349 MiB of private memory. Each produced two predictions, mapped 3,631,578,880 logical bytes and received 841,154,560 verified fill bytes during the request.

| Launch order | Decoder | Prepare | Boot | First text | Next text interval | Total response |
|---|---|---:|---:|---:|---:|---:|
| Control first | Control | 4.43 s | 0.073 s | 9.72 s | 4.67 s | 14.39 s |
| Control first | Candidate | 4.51 s | 0.075 s | 9.66 s | 4.67 s | 14.33 s |
| Candidate first | Candidate | 4.48 s | 0.072 s | 10.11 s | 5.73 s | 15.84 s |
| Candidate first | Control | 4.53 s | 0.078 s | 9.48 s | 5.00 s | 14.48 s |

### Extended guest trials

Each fresh run covered eight predictions and 1,986,560 ordered scores. The rate covers the seven intervals after first text. Preparation and boot are outside the response interval. The final three columns are components of guest request time.

| Launch order | Decoder | Prepare | Boot | First text | Following per second | Total response | Projections | I/O | Verify |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.46 s | 0.074 s | 10.51 s | 0.194 | 46.68 s | 29.30 s | 2.37 s | 4.59 s |
| Control first | Candidate | 4.40 s | 0.072 s | 10.18 s | 0.193 | 46.44 s | 30.84 s | 1.55 s | 5.09 s |
| Candidate first | Candidate | 4.14 s | 0.083 s | 8.82 s | 0.164 | 51.58 s | 35.05 s | 1.73 s | 5.23 s |
| Candidate first | Control | 4.47 s | 0.074 s | 9.69 s | 0.184 | 47.72 s | 30.60 s | 1.67 s | 4.93 s |

All four trials received 1,646,198,784 bytes of verified fills for the request and accessed 14,526,449,408 bytes of mapped views. They reported 222,972,263 projection units. All ten [worker inventories](../checks/evolve/instructions.json) matched the [control](../checks/evolve/control-instructions.json) on the recorded instruction metrics. The remaining guest interval, including synchronization and other computation, ranged from 8.96 to 10.53 seconds. The [compiler phases](../checks/evolve/planning.json) totaled 336.21 ms excluding process startup, Console calls, Rust compilation and linking.

Recurrent frame intervals fell from 3.672 to 2.406 seconds with the control first and from 3.787 to 2.745 seconds in the reverse order. These intervals include dispatch and settlement. They are part of the remaining guest interval above. The mean fell by 30.9%. Projection time rose in both comparisons and accounted for 66–68% of candidate request time. First text arrived earlier in both long candidate trials. Mean response time rose from 47.20 to 49.01 seconds. The short trials also changed direction with order. There is no demonstrated end-to-end speedup.

All four extended trials reported 104,751 heap grants, 156,163,355 peak live bytes and 156,321,760 peak occupied bytes. Maximum extent decreased from 156,684,736 to 156,615,232 bytes. Heap index visits increased from 13,781,676 to 13,922,585. The avoided key copy did not reduce peak live storage on this fixture.

### Linux comparison

The [first pair](../checks/evolve/host.log) and [reverse pair](../checks/evolve/cpu-reverse/host.log) use the same firmware inputs and score trajectory. Activation adds the operand and parameter binding intervals before the first request. Following rate is estimated from the seven intervals between the rounded first and last times. The recurrent column is included in response time. Verified fills sum direct and transient payloads.

| Launch order | Decoder | Activation | First text | Following per second | Response | Recurrent | Fill bytes | Reader calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Candidate first | Candidate | 5.93 s | 3.40 s | 0.682 | 13.67 s | 0.955 s | 2,310,209,536 | 26,005 |
| Candidate first | Control | 5.95 s | 3.54 s | 0.639 | 14.50 s | 1.002 s | 2,310,471,680 | 6,585 |
| Control first | Control | 6.15 s | 3.42 s | 0.697 | 13.47 s | 0.937 s | 2,310,209,536 | 26,005 |
| Control first | Candidate | 6.16 s | 3.45 s | 0.647 | 14.27 s | 0.992 s | 2,310,209,536 | 26,005 |

The Linux binary used one worker. The two candidate responses averaged 13.97 seconds against 13.99 seconds for the control. First text, total time and recurrent time all changed direction with order. Neither target establishes a general speedup. These comparisons cover QEMU and a standalone Linux binary. Physical board performance, browser deployments and the local OpenCode service were outside this trial.

### Reproduction

Use the [full guest comparison](#full-guest-comparison) and [Linux steps](#reproducing-the-scalar-and-scan-comparison) with the control launcher, diskless image and Linux binary from `9e8c5f0`. Each build requires a continuation under its own numerical contract. Run these checks from `bare-metal/context` after recording both orders.

```bash
bash tests/context.sh "$evidence" > "$evidence/observed.log"
python3 -B tests/evolution.py "$evidence" system/decoder.json
python3 -B tests/series.py --linked
bash tests/rebuild.sh
bash ../check.sh --laws
```

The last command also works offline on the committed records. To check these historical receipts online, check out `eb36e18` and run `node tests/observations.mjs checks/evolve --verify` and `node tests/issue.mjs --verify system/board.json checks/evolve/scratch.json system/decoder.json`.

## Ordered residue comparison

The control was `eb36e18`. The candidate at `4875d96` compiles the ordered integer lanes of the signed and affine coefficient formats from [one expression](../checks/stripe/decoder.json). Its [plan](../checks/stripe/residues.json) covers three physical formats and two distinct programs. The [Console receipt](../checks/stripe/physical-flow.json) consists of four checkpoints. The local verifier composed 395 relationships and 18 outputs and rejected 529 substitutions and dependency omissions.

### Verification of the generated instructions

The [instruction check](residue_isa.py) disassembles each affected AArch64 worker and counts widening operations at each precision. [All five workers](../checks/stripe/residue-isa.json) use the ratio derived from gain incidence and safe subtotal size. Removing a widening operation or inserting a saturating addition failed the inventory test. Instruction counts measure static code and do not establish dynamic execution order or timing.

| Worker inventory | [Control](../checks/stripe/control-instructions.json) | [Candidate](../checks/stripe/instructions.json) |
|---|---:|---:|
| Instructions in the five affected workers | 13,289 | 9,747 |
| Stack references in those bodies | 2,175 | 1,387 |
| [Linked end offset](../checks/stripe/footprint.json) in bytes | 18,566,656 | 18,552,512 |

The [row differential](../checks/stripe/rows.log) compared signed row fixtures from 550 tensors, single-bit perturbations and activation boundary values against the independent SDK. The [separate scalar realization](residues.rs) used three ordered lanes and six input bytes per vector. It tested one, two and five consumers against a flat 64-bit oracle, counting one acquisition per group. At coefficient magnitude 63, two paired subtotals fit a signed 16-bit sum. Raising the bound to 64 requires two separate gain updates. Both cases and the signed magnitude 127 case passed.

### Fresh guest response

Each pair used six virtual CPUs, 2,349 MiB of private memory and the same 1,825,767,424-byte sealed mapping. [All durations](../checks/stripe/result.json) are seconds. Rate measures predictions per second after first text. Preparation and boot precede the response. The three affected formats contribute the residue column within the full projections interval. Other time is the guest request interval less projections, I/O and verification. It includes synchronization and remaining computation. The shorter runs measure a single interval after first text.

| Order | Decoder | Prepare | Boot | First text | Rate | Response | Residue | Projections | I/O | Verify | Other |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.64 | 0.073 | 8.64 | 0.187 | 14.00 | 4.07 | 8.45 | 0.65 | 2.20 | 2.70 |
| Control first | Candidate | 4.43 | 0.082 | 9.26 | 0.188 | 14.57 | 4.45 | 8.92 | 0.25 | 2.39 | 3.01 |
| Candidate first | Candidate | 4.33 | 0.085 | 11.91 | 0.144 | 18.86 | 6.30 | 12.13 | 0.34 | 2.95 | 3.45 |
| Candidate first | Control | 4.27 | 0.075 | 8.87 | 0.202 | 13.81 | 3.98 | 8.67 | 0.13 | 2.30 | 2.71 |

Each extended run covered eight predictions and 1,986,560 scores. Its rate spans the seven intervals following first text. Each run received 1,646,198,784 bytes of verified fills and accessed 14,526,449,408 bytes of mapped views, with 222,972,263 projection units. The three residue formats accounted for 15,765,340,160 logical integer products per trial.

| Order | Decoder | Prepare | Boot | First text | Rate | Response | Residue | Projections | I/O | Verify | Other |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.20 | 0.074 | 8.81 | 0.182 | 47.24 | 14.45 | 31.14 | 2.48 | 4.74 | 8.88 |
| Control first | Candidate | 4.39 | 0.086 | 10.61 | 0.162 | 53.70 | 18.33 | 35.08 | 3.09 | 5.00 | 10.55 |
| Candidate first | Candidate | 4.26 | 0.081 | 9.07 | 0.165 | 51.37 | 17.66 | 34.20 | 2.16 | 4.66 | 10.36 |
| Candidate first | Control | 4.40 | 0.072 | 8.97 | 0.185 | 46.86 | 14.34 | 31.22 | 1.60 | 4.87 | 9.18 |

**Both extended QEMU pairs regressed.** Mean response time increased from 47.05 to 52.54 seconds. Mean first text increased from 8.89 to 9.84 seconds. Format 12 changed from 5.76 to 5.84 seconds, format 13 from 4.53 to 5.74 seconds and format 14 from 4.11 to 6.42 seconds. The signed worker has four variable vector shifts inside backward branch spans. Its [control](../checks/stripe/control-residue-isa.json) had none. This is a candidate for compile-time coordinate specialization. These static counts cannot establish individual instruction costs. Timing varied in other paths too, including the unchanged recurrent equation.

Each extended guest made 104,751 heap grants with 156,163,355 peak live bytes and 156,321,760 peak occupied bytes. The largest heap extent changed from 156,615,232 to 156,612,480 bytes. The [compiler timings](../checks/stripe/planning.json) cover 578.30 ms across six phases, excluding process startup, Console requests, Rust compilation and linking.

The [pressure test](../checks/stripe/pressure.log) passed with 423 MiB of private RAM plus the separate mapping. [Checkpoint restoration](../checks/stripe/resume.log) covered 45 positions. A modified backing extent [failed on first demand](../checks/stripe/deferred.log). The [independent diskless guest](../checks/stripe/diskless.json) reproduced its ELF in two builds and returned `[-45]`. The [full decoder](../checks/stripe/footprint.json) still requires its external mapping and block devices.

### Linux response

The Linux tests use the same eight predictions and compare every score digest against the guest. Activation sums the operand and parameter binding times before the request. Following rate uses the seven intervals between rounded first and last times. Fills include direct and transient payload bytes. They do not measure physical disk traffic.

| Launch order | Decoder | Activation | First text | Following per second | Response | Recurrent | Fill bytes | Reader calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Candidate first | Candidate | 6.09 s | 3.57 s | 0.669 | 14.03 s | 0.940 s | 2,311,847,936 | 5,374 |
| Candidate first | Control | 5.86 s | 3.40 s | 0.666 | 13.91 s | 0.946 s | 2,311,847,936 | 5,373 |
| Control first | Control | 6.01 s | 3.30 s | 0.659 | 13.92 s | 0.967 s | 2,310,209,536 | 26,005 |
| Control first | Candidate | 6.37 s | 3.75 s | 0.655 | 14.44 s | 0.972 s | 2,310,209,536 | 26,005 |

Both Linux pairs used one worker. Mean response time increased by 0.32 seconds. The comparison covers the standalone Linux provider and emulated AArch64 guest. It does not establish physical board performance or a change in the browser or local inference service.

### Reproducing the ordered residue comparison

Build the control at `eb36e18`. Follow the [guest steps](#full-guest-comparison) and [Linux comparison](#reproducing-the-scalar-and-scan-comparison) in both orders with separate session paths. The extension script records the new residue plans and disassembly evidence. From `bare-metal/context`, verify the current sources, ELF and comparison with the following commands.

```bash
node tests/residue-plan.mjs --linked | cmp - "$evidence/residues.json"
python3 -B tests/residue_isa.py | cmp - "$evidence/residue-isa.json"
python3 -B tests/residue_isa.py "$previous/prism-board-chat.pyz" | cmp - "$evidence/control-residue-isa.json"
python3 -B tests/residues.py "$evidence" system/decoder.json
bash tests/context.sh "$evidence" > "$evidence/observed.log"
python3 -B tests/series.py --linked
bash tests/rebuild.sh
bash ../check.sh --laws
```

Replay the archived observations offline with `bash ../check.sh --laws`. At `4875d96`, online verification uses `node tests/observations.mjs checks/stripe --verify` and `node tests/issue.mjs --verify system/board.json checks/stripe/scratch.json system/decoder.json`.

## Specialized operand comparison

The control is `4875d96`. The candidate resolves the [within-packet addresses](../../RUNTIME.md#specializing-immutable-coordinates) from field and gain incidence during compilation. A previous group loop has become eight ordered views for these particular layouts. Input values, consumer count, expert selection, row number and sequence position remain runtime dependencies.

The [physical workflow](../checks/ordinal/physical-flow.json) adds a view relation for each participating layout. Prism Console verified four checkpoints with 128, 128, 128 and 17 entries. The local verifier composed the 398 original steps and 18 outputs and rejected 538 mutations. The [arithmetic verifier](residues.py) derives the start of each activation view by finding the first flat coordinate with the required gain and lane. Substituting any single group, activation or gain origin in its last view failed for each format.

The [scalar address test](residue_address.rs) runs the emitted functions with two independent one-hot activations at opposite positions in the packet. It pulses the coordinate bits of the weight and gain separately and checks all output lanes. Tests also deliberately changed the coefficient, activation, gain and consumer reads in otherwise valid programs. Each compiled and failed the differential. These checks complement [the SDK comparison](../checks/ordinal/rows.log) across 550 actual tensors.

| Inventory | [Control](../checks/ordinal/control-residue-isa.json) | [Candidate](../checks/ordinal/residue-isa.json) |
|---|---:|---:|
| Variable vector shifts | 4 | 0 |
| Instructions in the five affected workers | 9,747 | 13,423 |
| Stack references in those workers | 1,387 | 2,287 |
| [Linked end offset](../checks/ordinal/footprint.json) in bytes | 18,552,512 | 18,567,200 |

These counts describe the linked code. They do not measure executed instructions or establish the cause of a timing change. The six measured [compiler phases](../checks/ordinal/planning.json) took 349.23 ms in this trial. They exclude startup, Console calls, Rust compilation and linking.

### Fresh inputs under emulation

The [raw fixture](../checks/shared/raw.txt) entered each fresh guest with no reused positions. Each had six CPUs, 2,349 MiB of private RAM and 1,825,767,424 additional mapped bytes. The [timings](../checks/ordinal/result.json) are seconds except for rate, measured as predictions per second after first text. Preparation and boot precede the request. Residue time is part of projection time. Other time includes synchronization and other computation. The first four trials demonstrate a single following interval each.

| Order | Decoder | Prepare | Boot | First text | Rate | Response | Residue | Projections | I/O | Verify | Other |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.26 | 0.074 | 8.67 | 0.195 | 13.80 | 4.33 | 8.62 | 0.11 | 2.17 | 2.90 |
| Control first | Candidate | 4.20 | 0.071 | 8.15 | 0.180 | 13.70 | 4.10 | 8.84 | 0.11 | 2.09 | 2.67 |
| Candidate first | Candidate | 4.56 | 0.114 | 11.04 | 0.206 | 15.89 | 4.69 | 10.23 | 0.12 | 2.74 | 2.82 |
| Candidate first | Control | 4.29 | 0.072 | 9.83 | 0.218 | 14.43 | 4.50 | 9.03 | 0.11 | 2.30 | 2.99 |

The longer trials each covered eight predictions. All 1,986,560 scores matched by full-vector digest. Each trial required 15,765,340,160 logical residue products. The following rate spans the seven intervals after first text.

| Order | Decoder | Prepare | Boot | First text | Rate | Response | Residue | Projections | I/O | Verify | Other |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.50 | 0.085 | 9.50 | 0.142 | 58.80 | 20.89 | 39.56 | 2.60 | 5.39 | 11.26 |
| Control first | Candidate | 4.57 | 0.083 | 10.39 | 0.165 | 52.75 | 16.68 | 35.53 | 2.24 | 5.46 | 9.54 |
| Candidate first | Candidate | 4.48 | 0.073 | 8.26 | 0.189 | 45.34 | 13.78 | 30.05 | 1.98 | 4.60 | 8.72 |
| Candidate first | Control | 4.75 | 0.076 | 9.22 | 0.161 | 52.77 | 18.10 | 34.51 | 3.12 | 4.70 | 10.45 |

The candidate finished the longer response sooner in both launch orders. The mean fell from 55.79 to 49.05 seconds. First text changed from 9.36 to 9.33 seconds and the winner depended on launch order. The two shorter pairs split. The unchanged recurrent equation also varied, from 4.09 to 2.48 seconds on average. Among the longer responses the three affected formats together dropped from 19.49 to 15.23 seconds. The signed format changed from 6.89 to 4.30 seconds. Other intervals also changed. These timings cannot isolate the contribution of any instruction.

In the [prior comparison](#ordered-residue-comparison), the same control executable used here averaged 52.54 seconds and its predecessor at `eb36e18` averaged 47.05 seconds. The two comparisons used separate launches. The present result recovers much of the observed slowdown without demonstrating an advantage over the original implementation.

### Physical capacity

The [settlement verifier](settlement.py) reconstructs each simultaneous ownership split from the guest's boot, allocator, transport, residency and extent records. It rejected an overlapping ROM base, excessive resident population, changed publication and missing extent observation. [Lean](Placement.lean) proves the aligned grant bound and byte conservation. Both eight-prediction candidate runs had this final placement.

| Charge | Bytes |
|---|---:|
| Image through primary stack | 18,567,200 |
| Boot data | 944 |
| Secondary stacks | 327,680 |
| Live heap payload | 155,150,048 |
| Heap overhead | 152,480 |
| Retained private pages | 1,646,133,248 |
| Sealed mapping, including its directory | 1,825,767,424 |
| **Assigned** | **3,646,099,024** |
| Unused page grant | 642,449,408 |
| Remaining private space including gaps | 324,016 |

The measured peak occupied heap was 156,321,760 bytes. The peak heap extent was 156,612,480 bytes. Neither value belongs in the same sum as the final heap occupancy. The 65,536-byte transient fill is traffic outside the retained private page count. The two extended guests each prepared 203,118,912 of 222,972,263 evaluated projection units and avoided 19,853,351 preparations.

The [pressure run](../checks/ordinal/pressure.log) used 423 MiB of private RAM plus the mapping. The [footprint](../checks/ordinal/footprint.json) identifies 27,858 distinct immutable pages before even counting the conditional and routed dependencies. Those pages require 1,825,701,888 bytes in this encoding. Page deduplication alone cannot make this a self-contained 1 GiB decoder. This is a constraint of the current representation. It does not bound alternative exact representations. The [separate diskless image](../checks/ordinal/diskless.json) booted with 1 MiB, accepted its matrix operands in the input frame and reproduced its 1,000,416-byte ELF.

### Linux comparison

The Linux binaries run the same eight-prediction fixture with a single worker. Activation, first text, total response, recurrent time and reader calls have the [same definitions](#linux-response) as in the preceding comparison.

| Launch order | Decoder | Activation | First text | Following per second | Response | Recurrent | Fill bytes | Reader calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Candidate first | Candidate | 6.90 s | 4.08 s | 0.641 | 15.00 s | 0.964 s | 2,311,847,936 | 5,404 |
| Candidate first | Control | 5.88 s | 3.40 s | 0.640 | 14.34 s | 0.968 s | 2,310,209,536 | 26,005 |
| Control first | Control | 6.34 s | 3.46 s | 0.674 | 13.84 s | 0.934 s | 2,310,209,536 | 26,005 |
| Control first | Candidate | 5.77 s | 3.28 s | 0.696 | 13.34 s | 0.910 s | 2,310,209,536 | 26,005 |

The Linux response mean changed from 14.09 to 14.17 seconds. The faster implementation changed with launch order. These measurements do not establish a Linux improvement. The Linux reference is distinct from the installed OpenCode inference service. The measurements cover no physical AArch64 board or browser.

### Checkpoint boundary

Within the candidate, [restoration](../checks/ordinal/resume.log) recovered 45 positions. The earlier [checkpoint](../checks/stripe/save.log) failed the candidate's contract comparison before readiness. Its SHA-256 remained `d8414ff63c618516d103030c0e175970e6808265476bbf1afc344ebe9465e74b`. The [contract](../system/continuity.mjs) includes the numerical program and emitted code. Both the coordinate realization and the generated residue program changed.

An independent comparison of the writer's file with the [candidate's own prefix](../checks/ordinal/save.log) included all bytes except for the contract, producer and dependent root digest. The 67,169,757 remaining bytes in each had SHA-256 `8b8306917f2dcfc77bb8db610bdf684a4764442f53491d3e9a93267943c3641c`. This observation is specific to the saved prefix. The verifier cannot authorize a different checkpoint or change its provenance.

### Reproduction

Build the control at `4875d96`. Follow the [comparison procedure](#reproducing-the-ordered-residue-comparison) using that control, the candidate sources and fresh session paths. For the live cross-build check, keep the candidate prefix created by [qualification](qualify.sh). Use a fresh temporary directory for the writer's test file.

```bash
work=$(mktemp -d)
ram=$(cat checks/ram.mib)
python3 "$previous/prism-board-chat.pyz" --trace --ram "$ram" --session "$work/prior.ctx" /new /quit
sha256sum "$work/prior.ctx" >"$work/before.sha"
if python3 "$candidate/prism-board-chat.pyz" --trace --ram "$ram" --session "$work/prior.ctx" /quit 2>"$work/read.log"
then
  exit 1
fi
grep '^FAIL .*different model contract' "$work/read.log"
if grep -q '^READY ' "$work/read.log"; then exit 1; fi
sha256sum --check "$work/before.sha"
python3 -B tests/prefix_evidence.py checks/stripe checks/ordinal "$work/prior.ctx" "$candidate/prefix.ctx"
rm -- "$work/prior.ctx" "$work/before.sha" "$work/read.log"
rmdir "$work"
```

Offline replay uses `bash ../check.sh --laws`. At `c0729c9`, inspect the placement records and reverify the corresponding public receipts online from `bare-metal/context`.

```bash
python3 -B tests/settlement.py checks/ordinal
node tests/observations.mjs checks/ordinal --verify
node tests/issue.mjs --verify system/board.json checks/ordinal/scratch.json system/decoder.json
```

## Verified continuation comparison

The [writer](../checks/stripe/candidate.log) from `4875d96` traverses packet groups symbolically. The current guest uses the immutable views introduced in `c0729c9`. That earlier release refused the writer's contract. The [new witness](../checks/fiber/continuation.json) establishes that both programs perform the same ordered updates. The reader derives the two addresses from its own admitted dependencies. It checks the observed address before decoding the causal fields. The producer remains separately identifiable.

### Restart with a new representation

The [first guest](../checks/fiber/transfer/chat.log) reused its 45-position system prefix and processed eight new positions for `hi`. It emitted `Hi` in 37.82 seconds, saved 53 positions and shut down. Two independent guests received copies of that file and the follow-up `ok`. Each turn stopped at one prediction to compare the same frontier. The visible fragment `Let` is only the first prediction.

| [Restart trial](../checks/fiber/transfer.json) | [Original writer](../checks/fiber/transfer/control.log) | [Replacement](../checks/fiber/transfer/restored.log) |
|---|---:|---:|
| Positions restored | 53 | 53 |
| New positions | 14 | 14 |
| New recurrent frames | 420 | 420 |
| Block products | 310,590,243 | 310,590,243 |
| Coefficient preparations | 37,664,040 | 37,664,040 |
| Verified fill bytes | 1,791,295,488 | 1,791,295,488 |
| History bytes received | 67,343,872 | 67,343,872 |
| Assigned bytes including mapping | 3,877,038,768 | 3,877,054,832 |
| Seconds to first prediction | 53.37 | 60.11 |

Both guests emitted token 9764 with the same digest over all 248,320 scores. The [successor comparison](handoff.py) verifies the raw contract, producer, footer geometry and reported root before using the normal contract for the comparison digest. It excludes the producer and dependent digest. Every other byte participates. Separately, the first 67,341,312 bytes preceding the old directory had identical digests in all three files. The writer replaces that directory at its original offset in each staged copy. Both successors wrote 66,581,504 bytes from that offset. The resulting normalized successor SHA-256 was `bd6d5b69b3f9626d1e52706e7b7b18a2bdfc72dae63a3da808caffb9ad012ef5` on both paths. This trial demonstrates numerical and causal continuity. Both processes still loaded coefficient extents. The replacement was slower in this pair.

The [negative writer](../checks/fiber/transfer/foreign.log) from `eb36e18` used the same model image. The [reader](../checks/fiber/transfer/denied.log) rejected its unproved contract before readiness. The checkpoint SHA-256 remained unchanged. Authentication of the input root still depends on trusted storage. No session files are published.

### Admission and execution

The [Console workflow](../checks/fiber/physical-flow.json) contains 409 original steps with 19 outputs. Four checkpoints include three connecting steps. The local replay refused 566 changes. The [guard test](guard.mjs) checks both programs, 512 one-bit neighbors, 24 changes to emitted reads and control, 11 invalid certificates and ten changes to dependencies. The [Lean proofs](Continuation.lean) cover the ordered observation and substitution rules under their stated hypotheses. These checks do not prove every linked instruction. The six timed [compiler phases](../checks/fiber/planning.json) took 836.63 ms in this run, excluding startup, remote verification, Rust compilation and linking.

The [fresh guest trials](../checks/fiber/result.json) compare `c0729c9` with the current guest on [the public raw fixture](../checks/shared/raw.txt), without a prior conversation. Each guest had six emulated AArch64 CPUs, 2,349 MiB private RAM and 1,825,767,424 mapped bytes. Times are seconds. Rate counts predictions per second after first text. Preparation and boot precede submission. Residue time is included in projection time. Other time covers remaining computation and synchronization. Each short trial has one following interval.

| Order | Decoder | Prepare | Boot | First text | Rate | Response | Residue | Projections | I/O | Verify | Other |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 5.10 | 0.081 | 11.28 | 0.153 | 17.80 | 5.48 | 11.48 | 0.37 | 2.83 | 3.13 |
| Control first | Candidate | 4.90 | 0.082 | 12.57 | 0.130 | 20.28 | 6.19 | 12.84 | 0.74 | 3.17 | 3.54 |
| Candidate first | Candidate | 6.20 | 0.102 | 13.75 | 0.153 | 20.29 | 6.17 | 13.15 | 0.18 | 3.34 | 3.63 |
| Candidate first | Control | 4.64 | 0.084 | 11.68 | 0.148 | 18.43 | 5.87 | 12.14 | 0.14 | 2.99 | 3.17 |

The longer trials each covered eight predictions. All 1,986,560 scores matched by full-vector digest. Each trial required 15,765,340,160 logical residue products. The following rate spans the seven intervals after first text.

| Order | Decoder | Prepare | Boot | First text | Rate | Response | Residue | Projections | I/O | Verify | Other |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.48 | 0.079 | 10.14 | 0.179 | 49.34 | 15.21 | 32.71 | 2.24 | 5.02 | 9.38 |
| Control first | Candidate | 4.94 | 0.089 | 10.60 | 0.161 | 54.10 | 16.41 | 34.84 | 3.96 | 5.22 | 10.08 |
| Candidate first | Candidate | 4.54 | 0.078 | 11.63 | 0.156 | 56.54 | 17.33 | 36.95 | 3.55 | 5.77 | 10.28 |
| Candidate first | Control | 4.80 | 0.083 | 13.28 | 0.162 | 56.50 | 17.50 | 37.09 | 3.64 | 5.81 | 9.97 |

The two longer responses averaged 52.92 seconds on the control and 55.32 seconds on the candidate. First text averaged 11.71 and 11.11 seconds respectively. Both short responses were slower on the candidate. The [control](../checks/fiber/control-residue-isa.json) and [candidate](../checks/fiber/residue-isa.json) each have 13,423 static instructions in the five residue workers. These samples do not isolate the cost of any individual change.

The [pressure run](../checks/fiber/pressure.log) used 423 MiB of private RAM in addition to the mapping. The [full decoder](../checks/fiber/footprint.json) still needs 27,858 distinct invariant pages in this representation. The [diskless workload](../checks/fiber/diskless.json) reproduced its 1,000,416-byte image on two builds with the same observed result. Its operands arrive in the input frame.

### Linux execution

Each process used the same raw fixture as the longer guest trial. Activation includes binding the operands and parameters. Rate uses the seven intervals after the first text, derived from rounded times. Fill bytes combine direct and transient reads. The counts describe traffic through the provider reader.

| Launch order | Decoder | Activation | First text | Following per second | Response | Recurrent | Fill bytes | Reader calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Candidate first | Candidate | 6.48 s | 3.57 s | 0.587 | 15.49 s | 1.005 s | 2,311,847,936 | 5,410 |
| Candidate first | Control | 6.48 s | 3.64 s | 0.627 | 14.80 s | 0.989 s | 2,311,847,936 | 5,432 |
| Control first | Control | 6.89 s | 3.62 s | 0.608 | 15.14 s | 1.035 s | 2,310,209,536 | 10,088 |
| Control first | Candidate | 6.12 s | 3.60 s | 0.634 | 14.64 s | 1.002 s | 2,310,275,072 | 7,300 |

The guest and Linux processes agreed on every prediction, emitted byte and score digest. Linux response time went up by 0.69 seconds in one order and down by 0.50 seconds in the other. These runs use a single Linux worker. They establish no sustained speedup and provide no physical-board, browser or installed-service measurement.

### Reproducing the verified continuation comparison

For this historical measurement use the scripts from `41a898b`. Build the control at `c0729c9`, the writer at `4875d96` and the negative control at `eb36e18` with identical admitted operands. Set `previous`, `writer`, `foreign` and `candidate` to their respective build directories. Follow [the guest steps](#full-guest-comparison) with a new evidence directory and run [the Linux comparison](#reproducing-the-scalar-and-scan-comparison) in both orders. Preserve the prefix beside each launcher. The following live trial runs from `bare-metal/context` with QEMU available. The final path must be new. It holds local checkpoint files for inspection.

```bash
work=$(mktemp -d)
python3 -B tests/transfer.py "$evidence" \
  "$writer/prism-board-chat.pyz" "$candidate/prism-board-chat.pyz" \
  "$foreign/prism-board-chat.pyz" "$work/session"
node tests/guard.mjs "$evidence" --linked
python3 -B tests/transfer.py "$evidence"
```

Remove the temporary session directory after inspection. The [trial verifier](transfer.py) publishes only controlled fixture events and digests. To replay the archived measurements and proofs without weights, run `bash ../check.sh --laws`. To compare a complete build against the linked evidence, run `bash tests/rebuild.sh`. At `41a898b`, the online checks for these receipts are as follows.

```bash
node tests/observations.mjs checks/fiber --verify
node tests/issue.mjs --verify system/board.json checks/fiber/scratch.json system/decoder.json
```

## Immutable acquisition comparison

The [control](../checks/fiber/decoder.json) at `41a898b` verified the packed pages in sequence. The [candidate](../checks/accord/decoder.json) admits a bounded parallel map over the same sealed bytes. Each trial starts a new launcher. The [guest receipts](../checks/accord/result.json) use the same public input, empty conversation, 2,349 MiB of private RAM, six emulated CPUs and 1,825,767,424 bytes of read-only mapping. Preparation includes opening the volume, matching the replacement ELF, resolving the page cover, staging the bytes and checking the frozen image. Boot ends at guest readiness. First prediction starts at submission.

| Mean of four paired launches | Control | Candidate |
|---|---:|---:|
| Preparation | 4.752 s | 1.566 s |
| Boot to readiness | 0.084 s | 0.085 s |
| Submission to first prediction | 11.721 s | 10.574 s |
| Sum of these timed phases | 16.557 s | 12.224 s |

Preparation dropped 67.05% in the paired sample. The sum excludes interpreter startup, archive extraction before measurement and gaps between the timed intervals. In the candidate the cover took 1.77 ms on average, acquisition and sealing took 0.548 seconds and parallel observation through the join took 0.769 seconds. The observation loops used 8.233 aggregate thread CPU-seconds per launch. This measurement overlaps elapsed time. The previous release did not measure this CPU quantity. Lower elapsed time alone cannot establish lower total work.

The [independent reconstruction](preparation.py) resolves the source runs from the admitted graph. All 27,858 pages were checked in each new process. On the full grant, 12 logical assignments intersected the runs in 61 intervals with no more than 2,322 pages in any assignment. The [two-boot trial](../checks/accord/boots.log) verified one sealed image, attached twice, performed independent fresh predictions and matched the same full score digest. The projection set contained 27,827 pages. Whole-parameter consumers account for the extra pages in the union.

### Paired guest execution

Seconds are elapsed times. Rate counts predictions per second after the first prediction. The residue interval is included in projection time. I/O and verification are guest request costs, separate from activation. Other time includes synchronization and remaining computation.

| Order | Decoder | Prepare | Boot | First text | Rate | Response | Residue | Projections | I/O | Verify | Other |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.53 | 0.078 | 12.37 | 0.155 | 18.81 | 5.93 | 12.27 | 0.14 | 3.04 | 3.37 |
| Control first | Candidate | 1.71 | 0.085 | 11.99 | 0.182 | 17.49 | 5.17 | 11.08 | 0.13 | 3.05 | 3.24 |
| Candidate first | Candidate | 1.54 | 0.079 | 9.69 | 0.177 | 15.35 | 4.70 | 9.74 | 0.12 | 2.50 | 2.99 |
| Candidate first | Control | 4.93 | 0.078 | 11.94 | 0.152 | 18.52 | 5.80 | 12.01 | 0.13 | 2.96 | 3.42 |

The longer trials each covered eight predictions. All 1,986,560 scores matched by full-vector digest. Each trial required 15,765,340,160 logical residue products. The following rate spans the seven intervals after first text.

| Order | Decoder | Prepare | Boot | First text | Rate | Response | Residue | Projections | I/O | Verify | Other |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Control first | Control | 4.86 | 0.083 | 10.75 | 0.158 | 54.99 | 17.16 | 36.48 | 2.38 | 5.66 | 10.47 |
| Control first | Candidate | 1.53 | 0.098 | 10.35 | 0.161 | 53.70 | 16.70 | 36.25 | 1.71 | 5.51 | 10.23 |
| Candidate first | Candidate | 1.49 | 0.079 | 10.27 | 0.153 | 55.88 | 18.09 | 38.18 | 1.58 | 5.66 | 10.46 |
| Candidate first | Control | 4.68 | 0.098 | 11.82 | 0.161 | 55.33 | 17.83 | 37.73 | 1.39 | 5.94 | 10.28 |

The two longer responses averaged 55.16 seconds for the control and 54.79 seconds for the candidate. After first text the corresponding mean rates were 0.160 and 0.157 predictions per second. The new code changes startup. The guest still evaluated 222,972,263 block products and filled 1,646,198,784 bytes on each of the four long runs. Its mean projection interval was 37.21 seconds. The paired results do not establish higher sustained throughput.

### Linux reference

The single-worker Linux reference matched the full guest predictions, emitted bytes and score digests. It uses its own file-backed activation path. The table derives activation from binding and operand durations, then reports the same eight predictions in both launch orders. Fill bytes measure reader traffic.

| Launch order | Decoder | Activation | First text | Following per second | Response | Recurrent | Fill bytes | Reader calls |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Candidate first | Candidate | 6.47 s | 3.73 s | 0.610 | 15.21 s | 1.015 s | 2,311,847,936 | 5,453 |
| Candidate first | Control | 6.54 s | 3.59 s | 0.640 | 14.52 s | 0.991 s | 2,311,847,936 | 5,377 |
| Control first | Control | 6.50 s | 3.74 s | 0.640 | 14.67 s | 0.994 s | 2,310,209,536 | 26,005 |
| Control first | Candidate | 6.07 s | 3.54 s | 0.650 | 14.31 s | 0.976 s | 2,310,209,536 | 26,005 |

The two Linux pairs favored different builds. This experiment does not measure the browser, installed API or physical AArch64 hardware.

### Verification boundaries

The [Console workflow](../checks/accord/physical-flow.json) binds 419 steps to 20 outputs, including the acquisition authority, extent geometry, observation, reduction and publication edges. Local replay refused 591 payload changes and omitted dependencies. The [package verifier](launcher.py) reconstructs the importable Python module set and checks code objects against the source inputs. The [record](../checks/accord/launcher.json) covers the uncompressed members. ZIP timestamps and compressed bytes are outside that identity. Offline replay derives the exact replacement size by rounding the independently recorded end of the ELF descriptor up to a page boundary. The backing volume can carry a different prefix. The linked replay checks the size and digest against the rebuilt file, re-parses the ELF descriptor and verifies all padding bytes. Replaying the record offline requires the trusted repository. Live qualification additionally checks the actual ZIP, its firmware, the selected volume and the prefix against the Rust compiler's BLAKE3 result.

The [cover tests](covers.py) enumerate 9,162 placement problems, 37 malformed contracts and 192 sealed joins. The latter vary participant capacity and every corruption subset on a fragmented fixture. The first failing source coordinate is observable regardless of thread completion order. A failed launch of an observation worker also prevents publication. The [proof](Cover.lean) and [recorded axioms](../checks/cover-axioms.log) concern the mathematical partition and join. They do not establish an optimal elapsed time under contention.

### CPU grants and measured costs

The [affinity trial](affinity.py) restricted the launcher process and its descendants using Linux CPU affinity. It derived the three distinct grants from one available CPU, one representative of every visible physical core and all available siblings. The [six real boots](../checks/accord/affinity.json) used these grants in ascending and descending order. Each guest stopped at readiness with no user input. The mapping and continuation identities stayed fixed.

| Logical CPUs granted | Largest assignment in pages | Mean parallel observation | Mean loop CPU time | Mean preparation |
|---:|---:|---:|---:|---:|
| 1 | 27,858 | 4.184 s | 4.178 s | 5.062 s |
| 6 | 4,643 | 1.013 s | 5.005 s | 1.836 s |
| 12 | 2,322 | 0.863 s | 8.051 s | 1.692 s |

Using all siblings produced the shortest mean observation time here. Compared with one thread per physical core it saved 0.150 seconds while consuming 3.046 more aggregate CPU-seconds. These two trials per grant describe this host. The equal-unit objective does not optimize the opportunity cost of that extra CPU time under competing demand.

### Conversation handoff

The [restart](../checks/accord/transfer.json) preserved all 53 saved positions and processed 14 new positions. Both providers matched the digest over 248,320 scores, token 9764, the retained history bytes and the normalized successor. The [original](../checks/accord/transfer/control.log) took 57.59 seconds to its first prediction. The [candidate](../checks/accord/transfer/restored.log) took 53.98 seconds. Both evaluated 310,590,243 products and verified 1,791,295,488 bytes of additional fills. The measured turn begins after readiness. The acquisition change cannot explain that single timing difference.

The [negative trial](../checks/accord/transfer/denied.log) refused the unrelated contract before readiness. The [footprint](../checks/accord/footprint.json) still includes 1,825,701,888 distinct invariant bytes before the separate mapping header. Parallel verification reduces elapsed time without making this a self-contained diskless decoder.

### Reproduction

Use the [full comparison](#full-guest-comparison) at `10324b4` for this historical trial. The [readiness record](../checks/accord/readiness.json) separates acquisition from request execution. Replay the checked-in evidence with `bash ../check.sh --laws` and verify the active build with `bash tests/rebuild.sh`. To repeat the public verification from `bare-metal/context`, run

```bash
node tests/observations.mjs checks/accord --verify
node tests/issue.mjs --verify system/board.json checks/accord/scratch.json system/decoder.json
python3 -B tests/preparation.py checks/accord
python3 -B tests/affinity.py checks/accord
```

## Aligned dictionary comparison

The [control](../checks/accord/decoder.json) at `3364a99` and the [candidate](../checks/words/decoder.json) use the same checkpoint. The [representation change](../../RUNTIME.md#immutable-dictionary-entries) specializes the alignment and extent of each immutable coefficient entry before input. The emitted integer source grew from 1,354 to 11,186 bytes, including the literal magnitude data. Both targets still charge 6,144 bytes for the linked dictionary. The [planning record](../checks/words/planning.json) includes 60.93 ms for the combined decoder and platform stage. It does not isolate the packing pass.

### Linked instructions and exact work

The [first inventory](../checks/words/control-instructions.json) and [second inventory](../checks/words/instructions.json) count instructions in the two AArch64 dictionary workers. The [linked check](alphabet.py) locates the read-only tables and reconstructs the address constants formed by ADR or ADRP and ADD. It checks each worker against its own sign family and tests displaced origins. This establishes static addresses. Verification of every dynamic pointer remains outside that check.

| Static count across both workers | Control | Candidate |
|---|---:|---:|
| Instructions | 2,455 | 1,540 |
| LDRB | 456 | 72 |
| ORR | 324 | 12 |
| Stack references | 416 | 329 |
| SDOT | 44 | 44 |
| Vector gain additions | 20 | 20 |

An earlier local trial expanded groups at compile time. It preserved two prediction digests but grew the two bodies to 11,559 instructions with 3,704 stack references. The dictionary interval increased from 319,909,586 to 521,135,802 guest ticks with a compiler running concurrently. That pilot was discarded. Its timings are excluded from the paired comparison.

### Fresh guest trials

The [raw fixture](../checks/shared/raw.txt) entered each six-CPU QEMU guest with zero reused positions. Each guest had 2,349 MiB private RAM plus a separate 1,825,767,424-byte sealed mapping. Each [long observation](../checks/words/result.json) covered 222,972,263 blocks, 9,034,530,816 logical dictionary byte products and 1,646,198,784 verified fill bytes. The four observations agreed on every output byte and each digest over 248,320 scores for eight predictions. Each row below reports seconds. The dictionary interval is the sum of the two dictionary stream counters divided by the guest clock frequency. It overlaps the request interval.

| Eight predictions | Mapping | Boot | First prediction | Dictionary | Whole request |
|---|---:|---:|---:|---:|---:|
| Control first | 1.868 | 0.087 | 12.481 | 14.217 | 57.527 |
| Candidate second | 2.004 | 0.091 | 12.268 | 7.248 | 52.990 |
| Candidate first | 1.744 | 0.081 | 11.166 | 7.171 | 52.160 |
| Control second | 1.960 | 0.089 | 12.963 | 16.103 | 63.725 |

Mean dictionary time fell from 15.16 to 7.21 seconds. Mean first prediction fell from 12.72 to 11.72 seconds and mean request time from 60.63 to 52.58 seconds. Dividing the 14 following predictions by their pooled intervals gives 0.146 and 0.171 predictions per second. Mean I/O increased from 2.58 to 3.09 seconds. Mean exposed verification fell from 6.27 to 5.98 seconds. The latter counters include waiting time and cannot establish physical disk bandwidth or CPU utilization.

In the separate two-prediction comparison the dictionary interval also fell, from 3.47 to 2.03 seconds. Mean first prediction rose from 9.53 to 9.65 seconds and mean total time rose from 14.26 to 14.99 seconds. Two trials in each condition establish neither sustained generation speed nor a general latency improvement.

### Linux and transport

The single-worker Linux runner matched the guest on 1,986,560 scores and all output bytes per trial. The [first pair](../checks/words/host.log) ran the candidate before the [control](../checks/words/control.log). The [reverse pair](../checks/words/cpu-reverse/host.log) ran it after the [control](../checks/words/cpu-reverse/control.log). Candidate totals were 17.00 and 14.66 seconds. Control totals were 15.10 and 15.21 seconds. Mean time to first text increased from 3.70 to 3.95 seconds. The pooled subsequent rate decreased from 0.611 to 0.589 predictions per second.

The same control binary used 5,402 reads in the first pair and 26,005 in the second. Both candidate trials used 26,005 reads. All four traversed the same 18,009,679,520 logical bytes. The [independent check](bindings.mjs) separates physical extents, queued waves and completed verification groups. One direct extent gets one active price observation. A grouped verification can span several waves. The verifier rejects an invented observation even when the page and timing totals still match. These receipts cannot reconstruct the winning plan at every intermediate decision. The measured Linux result includes changes in transportation and host load. This runner does not exercise the OpenCode service.

### Handoff and memory

The [cross-build transfer](../checks/words/transfer.json) retained 53 positions and processed 14 new ones in each reader. Both returned token 9764, matched the digest over all 248,320 scores and agreed on the retained history and normalized successor. The original reader took 59.945 seconds to the first prediction and the replacement took 60.055 seconds. Both evaluated 310,590,243 blocks and verified 1,791,295,488 bytes of additional fills. A [foreign contract](../checks/words/transfer/denied.log) was rejected before readiness with the input preserved.

The [pressure replay](../checks/words/pressure.log) matched fresh, repeated and divergent results with 423 MiB private RAM plus the separate mapping. The [footprint](../checks/words/footprint.json) counts 1,825,701,888 bytes of distinct invariant pages and 18,045,468,672 bytes across admitted branches under the current encoding. Deduplicating whole pages alone cannot put this workload into 1 GiB. These are representation-specific counts. They do not establish an information-theoretic lower bound on equivalent encodings.

### Reproduction

The [Prism Console record](../checks/words/physical-flow.json) covers 426 dependencies and 20 outputs across four checkpoints. Local replay rejected 612 payload changes and edge omissions. It checks that the firmware and Linux executable agree on dictionary contents and binds their separate addresses. Console verification concerns the declared graph. The independent linked checks exercise the numerical and physical claims.

At `43555cb`, use `3364a99` as the control and writer. The [row oracle](../checks/words/rows.log) checks the reference calculations. From `bare-metal/context` repeat the offline, linked and public checks with

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
python3 -B tests/alphabet.py | cmp - checks/words/alphabet.json
python3 -B tests/alphabet.py --host target/release/prism-chat | cmp - checks/words/host-alphabet.json
python3 -B tests/costs.py checks/words
node tests/observations.mjs checks/words --verify
node tests/issue.mjs --verify system/board.json checks/words/scratch.json system/decoder.json
```

The Linux executable digest and addresses depend on the build environment. Use the same Rust toolchain and CPU features for a binary comparison. A new build on another host requires independent qualification.

## Placement comparison

The [control](../checks/words/decoder.json) at `43555cb` and the [candidate](../checks/lease/decoder.json) use the same coefficient dictionary, ordered contractions, model, fixture and physical grants. The [placement compiler](../../RUNTIME.md#placement-from-disclosed-demand) lowers the admitted issue and displacement relations. It no longer prices an undisclosed future run by the historical count of equal lengths. The [planning receipt](../checks/lease/planning.json) records 66.33 ms for the decoder and platform stage, including the new program. It does not isolate its compilation or runtime planning time.

The [ARM comparisons](../checks/lease/result.json) started with an empty causal prefix in each run. Each order compared all 248,320 scores per prediction by digest and checked the emitted bytes. Durations below exclude acquisition and boot. Rates use the seven intervals after the first prediction.

| Eight positions | Control first | Candidate first | Control total | Candidate total | Control positions/s | Candidate positions/s |
|---|---:|---:|---:|---:|---:|---:|
| Control first | 12.12 s | 12.13 s | 62.89 s | 57.21 s | 0.138 | 0.155 |
| Candidate first | 11.13 s | 10.23 s | 55.72 s | 51.98 s | 0.157 | 0.168 |

For the longer pairs, mean acquisition was 1.85 s and 1.71 s, boot 86.9 ms and 83.2 ms, exposed verification 6.47 s and 6.45 s, and I/O 2.93 s and 1.64 s respectively. Each guest read 1,646,198,784 bytes and traversed 222,972,263 blocks. The two-position trials took 16.53 and 15.42 s in the first order, then 18.30 and 15.54 s in the second. Each read 841,154,560 bytes. These trials show timing variation at equal traffic. The measurements cannot establish a causal speedup from the new selector.

The [diskless instrument](../checks/lease/standalone.json) reserved 948,880 bytes below the heap on a 1 GiB board. Two evaluations returned 11,726,961,341,289. Changing only the last sample changed the result to 11,727,655,347,305. A malformed frame settled with a refusal and the next request recovered the original result. The [independent verification](standalone.py) uses the multiplicities of signed sample values. The [proof](Moments.lean) establishes the algebraic identity over mathematical integers. The admitted guest uses checked i128 and the fixture satisfies that range.

On the Linux reference, the control reached first text in 4.45 and 4.74 s and finished in 18.63 and 17.96 s. The candidate reached first text in 4.33 and 4.51 s and finished in 17.62 and 17.03 s. All 1,986,560 scores per trajectory matched the ARM guest. This path does not execute the ARM gather selector. The [host log](../checks/lease/host.log) and [reverse order](../checks/lease/cpu-reverse/host.log) use the comparison executable, separate from the local API.

The [checkpoint trial](../checks/lease/transfer.json) restored 53 positions and evaluated 14 new ones in each reader. Both retained the original 67,341,312 bytes, read 67,343,872 history bytes and computed 310,590,243 products. The full score digest, token 9764 and successor digest matched. First prediction took 62.35 s on the control and 62.65 s on the candidate. The reader refused the foreign checkpoint before readiness and preserved its bytes.

### Pressure and restoration costs

The [paired pressure runner](pressure_pair.py) executes the original three requests in each firmware order. Each boot has 423 MiB private RAM and a separate 1,825,767,424-byte sealed mapping. The table shows physical reads, submissions to the device and guest request time. A submission may include multiple reads. Every repeat had zero page reads and zero new score reductions.

| Guest trace | Fresh reads | Fresh submissions | Fresh time | Divergent reads | Divergent submissions | Divergent time |
|---|---:|---:|---:|---:|---:|---:|
| [Control first](../checks/lease/lease/0-previous.log) | 552 | 275 | 12.79 s | 291 | 253 | 7.28 s |
| [Candidate second](../checks/lease/lease/1-candidate.log) | 543 | 264 | 12.37 s | 265 | 259 | 6.94 s |
| [Candidate first](../checks/lease/lease/2-candidate.log) | 543 | 264 | 12.97 s | 273 | 267 | 7.48 s |
| [Control second](../checks/lease/lease/3-previous.log) | 549 | 271 | 12.46 s | 306 | 266 | 7.73 s |

All fresh evaluations verified 666,435,584 bytes. On divergence the candidate verified 294,977,536 bytes in each run. The control verified 295,436,288 and 296,681,472 bytes. The candidate made fewer reads in both orders but submitted more often on divergence. Mean fresh request time was 12.62 s for the control and 12.67 s for the candidate. The results support a reduction in read count. They leave steady-state latency and optimal synchronization open.

### Reproducing the placement evidence

The [full comparison](#full-guest-comparison) builds the instrument and runs both pressure orders. At `584f59b` the pressure runner required a shared filesystem for temporary input links. The current runner accepts each launcher directly. The [Console graph](../checks/lease/physical-flow.json) comprises 436 dependencies and 21 outputs. Four checkpoints include three linking steps. Local verification refused 642 payload changes and dependency omissions. The [Console replay](../checks/lease/console-replay.log) covers the platform, scratch evidence and current provider. The [row differential](../checks/lease/rows.log) covers independently extracted operands from 550 tensors.

From `bare-metal/context`, replay the local evidence and verify the public Console checkpoints with

```bash
bash ../check.sh --laws
bash tests/rebuild.sh
python3 -B tests/standalone.py checks/lease
python3 -B tests/pressure_pair.py checks/lease
node tests/observations.mjs checks/lease --verify
node tests/issue.mjs --verify system/board.json checks/lease/scratch.json system/decoder.json
```

## Ordered input comparison

The [control](../checks/lease/cursor-control.json) at `584f59b` and the [candidate](../checks/scan/cursor.json) received the same 1,048,577 signed samples in one frame, then three samples in a second frame. Both machines ran the same QEMU command with six virtual CPUs, 1,048,576 bytes of private RAM and only the linked ELF. The test disabled networking, default devices and attached storage. The program addresses changed. The model, observation, command line, input digests and independent expected values were identical across each pair.

| Observation | Control result | Candidate result | Next frame on both | Candidate boot reservation | Remaining bytes at heap start | Candidate first frame |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Sum of squared inclusive prefixes | Refused for capacity | 94,590,033,992,367,873 | 16,139 | 946,448 B | 102,128 | 8.986 s |
| Sum of squared pair differences | Refused for capacity | 6,004,730,383,302,656 | 97,578 | 946,560 B | 102,016 | 10.298 s |

Reservation covers the physical address range from RAM origin to heap start, including the image, boot data, alignment and stacks. The remainder is the initial heap interval. Neither measure establishes dynamic peak usage. Durations include host writes, emulated serial transport, execution and settlement. The control consumed the transport to recover from refusal. Its time cannot serve as the duration of a successful computation. These runs establish capacity and correctness.

The [oracle](cursor.py) independently computes prefix energy by accumulation and pair variation by multiplicity. An altered final byte makes omission of the tail visible. Each guest must issue exactly one outcome, settle, return to readiness, observe the second frame and shut down. The [workflow](../checks/scan/physical-flow.json) binds the actual boot grant and program, each frame and its result, the readiness dependency between requests and the release. [Lean](Cursor.lean) proves the product law for independent carries, suffix continuity and the information bound described in the [runtime contract](../../RUNTIME.md#frame-ownership-and-demand).

From a prepared checkout of `b5368d6` in `bare-metal/context`, replay the receipts and rebuild the control from its original Git revision. The reproduction script uses a temporary source tree. It compares the complete control trials except for elapsed time and checks both launches against the candidate. The [full comparison](#full-guest-comparison) regenerates the candidate. To run only its two observations, supply a fresh directory containing the linked program inventory and the diskless launch.

```bash
python3 -B tests/cursor.py checks/scan
bash tests/cursor-control.sh 584f59b checks/lease checks/scan
(
  export HARNESS="$(realpath ../..)"
  trial=$(mktemp -d)
  trap 'rm -rf -- "$trial"' EXIT
  cp checks/scan/{diskless,programs,program-images}.json "$trial/"
  python3 -B tests/cursor.py "$trial" --run
  python3 -B tests/cursor.py "$trial"
)
```

### Full decoder control

The [paired record](../checks/scan/result.json) covers two and eight predictions, launched in both orders from empty causal prefixes. QEMU ran six CPUs, 2,463,105,024 private bytes, a separate 1,825,767,424-byte sealed mapping and attached block storage. The Linux comparison used the single-worker reference. Each longer trial checked all 1,986,560 scores by per-position digest and compared emitted bytes. The [row checks](../checks/scan/rows.log) use samples from 550 tensors.

| Eight predictions | Control first | Candidate first | Control total | Candidate total | Control following positions/s | Candidate following positions/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| QEMU, control launched first | 12.93 s | 13.58 s | 63.34 s | 63.90 s | 0.139 | 0.139 |
| QEMU, candidate launched first | 13.94 s | 14.99 s | 65.13 s | 71.72 s | 0.137 | 0.123 |
| Linux, control launched first | 4.74 s | 4.86 s | 19.38 s | 18.43 s | 0.478 | 0.516 |
| Linux, candidate launched first | 4.68 s | 5.38 s | 19.26 s | 20.33 s | 0.480 | 0.468 |

The QEMU columns start at request submission and use the seven intervals after the first prediction for the rate. Linux uses time to first text and the reported request duration. On the longer QEMU pairs, control and candidate means were 2.35 and 2.50 s for acquisition, 134 and 141 ms for boot, 7.45 and 7.94 s for verification and 3.60 and 3.51 s for I/O. The [planning record](../checks/scan/planning.json) measured 84.54 ms for the decoder and platform compilation stage. Compilation, pre-input work, request totals and overlapping counters must be accounted separately.

Each longer guest trial read 1,646,198,784 bytes for 222,972,263 coefficient blocks. In the [candidate trace](../checks/scan/stream/candidate.log), 13,149 demands resolved to 12,251 streams. There were 25,119 distinct page fills. The mean QEMU request took 67.81 s versus 64.24 s for the control. Linux means were 19.38 s versus 19.32 s. Two-position QEMU means were 19.13 s versus 19.24 s with 841,154,560 bytes read per trial. These measurements show no decoder speedup. The ordered serial reduction concerns a separate physical input relationship. Physical hardware and a self-contained diskless deployment of the full decoder remain unverified.

### Checkpoint and pressure evidence

The [transfer](../checks/scan/transfer.json) used the old producer, the old reader as a control and the newly linked reader. Both readers retained 53 positions, advanced 14, read 67,343,872 history bytes and evaluated 310,590,243 products. Both produced token 9764, identical score and successor digests and identical visible bytes. The control took 84.91 s to its first prediction and the new reader took 77.62 s in this single pair. The foreign checkpoint failed before readiness and its bytes were unchanged.

The [contract witness](../checks/scan/continuation.json) binds the new platform stamp and the prior platform projection. The [independent guard check](guard.mjs) reverses exactly the stamp substitution on the emitted bytes and compares the prior artifact digest. The old authority, numerical operands, wire contract, ordered reductions and each applicable placement or dictionary substitution still need their own evidence. A platform address alone cannot authorize a prior continuation.

In [four pressure runs](../checks/scan/lease/) with 423 MiB of private RAM and the separate sealed mapping, every fresh request made 543 reads and verified 666,435,584 bytes. Every repeat performed zero page reads and zero new score reductions. For the divergent request, both control runs issued 265 reads and verified 294,977,536 bytes. The candidate issued 287 and 265 reads and verified 294,846,464 and 294,912,000 bytes respectively. The reduction in verified bytes did not consistently reduce the number of reads.

The [Console checkpoints](../checks/scan/physical-flow.json) cover 453 physical relationships and 22 outputs. They contain 128, 128, 128 and 72 steps including three links. The local verifier rejected 689 substitutions and missing dependencies. This establishes graph and receipt integrity. Separate tests check executable results and machine behavior in QEMU.

## Dependent boot bank comparison

The [board contract](../system/board.json) defines the authorized fields and extent relationships. The [bank compiler](../system/bank.mjs) derives one checked address graph for two physical consumers. The loader evaluates the graph over the scattered input fields. The ARM guest executes the compiled operations, borrowing only the immutable spans and using the computed heap interval. The linked application's configuration width remains external. No workload identity participates in placement.

The [independent ABI oracle](bank.py) compared both projections with 774 grants, including 678 refusals. The tests cover each alignment residue, single and multiple CPUs, empty grants, unaligned counts, missing words, a heap with one byte left, address overflow and insufficient stack space. The [generated reader test](bank.mjs) rejects 15 invalid ownership, unit and binding changes, removes each of the 21 terms and independently changes every operand edge. [Lean](Bank.lean) checks minimal alignment, indexed read bounds, adjacent spans, stack placement and checked advance. These results concern the indicated laws and dependency graph. They do not prove all machine instructions correct.

The [independent guest trial](bank_guest.py) changes a single granted word in a separate copy of the original diskless ELF for each boot. The [nine cases](../checks/bank/bank-refusals.json) cover short grants, excessive vector counts, an empty processor set and no room for the heap. The first observable event on each boot was `FAIL invalid boot bank`. The normal ELF remained unchanged. The following commands reproduce both the host comparison and the refusal cases after installing the [build prerequisites](../README.md).

```bash
export HARNESS="$(realpath ../..)"
node tests/bank.mjs
(
  set -e
  trial=$(mktemp -d)
  trap 'rm -rf -- "$trial"' EXIT
  python3 -B tests/diskless.py "$trial/prism-linear.elf" >"$trial/diskless.json"
  python3 -B tests/bank_guest.py "$trial" "$trial/prism-linear.elf"
  python3 -B tests/bank_guest.py "$trial"
)
```

### Physical lifetime and compatibility

The [control](../checks/scan/program-images.json) at `b5368d6` and [candidate](../checks/bank/program-images.json) link the same six observations. Removing the temporary affinity vector changed the linked allocator. Four observers only need boot-lifetime allocations. The two with owned frame data still require allocation and release. The verifier checks the declared leases against the numerical input graph and checks the linked authority guards independently.

| Observation | Control end of linked region above RAM origin | Candidate end | Change |
| --- | ---: | ---: | ---: |
| Mapped prefix energy | 622,912 B | 622,816 B | −96 B |
| Prefix energy | 617,888 B | 616,656 B | −1,232 B |
| Matrix chain | 621,536 B | 621,536 B | 0 B |
| Pair variation | 618,000 B | 616,768 B | −1,232 B |
| Energy and sum, each | 617,744 B | 616,528 B | −1,216 B |

These numbers include the reserved firmware prefix and primary stack. The ELF file size, the occupied address range and the peak live heap have different meanings. The [ordered input trial](../checks/bank/cursor.json) again consumed 1,048,577 samples in 1 MiB of guest RAM, yielding the same two values and recovering for the next request. Prefix energy took 6.90 s and variation took 6.86 s including the emulated serial channel. One pair does not establish a throughput improvement.

### Decoder measurements after boot lowering

The [eight-position pairs](../checks/bank/result.json) use 2,463,105,024 bytes of private RAM, a 1,825,767,424-byte independent mapping and external storage in QEMU. The single-worker Linux reference uses the same model and fresh raw fixture. Each trial checks 248,320 scores for every prediction by digest, plus delivered bytes. Submission-to-first-prediction and subsequent intervals are recorded separately in the guest. Linux reports first visible text.

| Eight predictions | Control first | Candidate first | Control total | Candidate total | Control following positions/s | Candidate following positions/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| QEMU, control launched first | 13.18 s | 13.81 s | 60.85 s | 59.09 s | 0.147 | 0.155 |
| QEMU, candidate launched first | 11.36 s | 11.17 s | 62.79 s | 57.09 s | 0.136 | 0.152 |
| Linux, control launched first | 4.04 s | 5.37 s | 16.28 s | 17.92 s | 0.572 | 0.558 |
| Linux, candidate launched first | 3.91 s | 4.22 s | 15.49 s | 16.52 s | 0.605 | 0.569 |

The guest used one fewer allocator grant in each order (104,750 versus 104,751 and 104,734 versus 104,735). Its linked high-water address increased by 256 bytes. Within each order the peak live heap was unchanged at 156,163,355 and 156,149,531 bytes respectively. The [first order](../checks/bank/stream/candidate.log) and [reverse order](../checks/bank/stream-reverse/candidate.log) each traversed 222,972,263 blocks and read 1,646,198,784 bytes. These are decoder trials with real operand demand, independent of the diskless observations.

Control and candidate mean acquisition were 1.87 and 1.83 s, boot 107 and 90 ms, exposed verification 6.81 and 6.69 s and I/O 5.40 and 3.91 s. The [compiler record](../checks/bank/planning.json) measures 113.58 ms for the decoder and platform stage. Timing counters overlap. Mean eight-position duration fell from 61.82 to 58.09 s in QEMU and rose from 15.89 to 17.22 s in Linux. The two-position QEMU means were 24.28 and 22.77 s. Two orders cannot isolate the effect of the compiler change from system load. The differing directions and unchanged operand traffic give no basis for a general inference speedup.

### Prior state and pressure

The [continuation witness](../checks/bank/continuation.json) retains the five previously certified contracts. The [series check](series.py) compares both ends of the changed physical bindings against the old and new artifacts. It rejects a missing member of the certified set. The [transfer trial](../checks/bank/transfer.json) exercised one previous writer. It reused 45 positions and added eight. Both the control reader and the candidate restored the same 53 positions, received 67,343,872 bytes, then added 14 positions. They agreed on token 9764, all 248,320 scores, the successor digest and visible bytes. Time to the first prediction was 63.73 s for the control and 60.81 s for the candidate in this pair. The foreign reader refused the state before readiness and left the saved bytes unchanged.

Independent pressure runs requested 423 MiB for the control and 422 MiB for the candidate. The [paired runner](pressure_pair.py) applies the candidate's measured private grant to both builds and checks the sealed mapping separately. All [four matched runs](../checks/bank/lease/) produced the same predictions. Fresh requests issued 547 reads and verified 666,435,584 bytes. Exact repeats issued no reads and performed no score reduction. Divergent requests issued 268 reads and verified 295,960,576 bytes. These trials still use an external immutable mapping and block storage.

The [Console workflow](../checks/bank/physical-flow.json) covers 489 relationships and 23 outputs in four linked checkpoints. The independent verifier rejected 803 substitutions and omissions. The guest refusal trials separately test enforcement by the linked executable.

## Typed fold comparison

The [admitted decoder](../system/decoder.json) describes the fold through the ports, ownership and ordered coordinates of the contributing operations. Its [control](../checks/bank/decoder.json) is revision `20296ab`. The [compiler](../system/fold.mjs) derives the physical edges from the logical graph. The previous compiler identified particular methods and moved an operand by argument number.

### Independent checks

The [inverse verifier](fold-flow.mjs) reads the [emitted call sequence](../checks/typed-fold/fold.rs) without importing either linker. It reconstructs the producer of each coordinate and factor, restores the original consumer arguments, checks physical ownership and reconciles the recovered graph with the admission. A change in the update, call sequence or release program needs new compatibility evidence before it can inherit this fold certificate.

The [compiler trial](fold.mjs) checks invariance under local renaming and node declaration order. It also checks two simultaneous streams with the same types. Swapping their factors preserves the types and use counts. The compiler rejects the swap because the factors and coordinates would originate in different invocations. Across the three graphs the trial rejected 50 invalid contracts and incomplete programs and all 160 substitutions of a different available physical value at an input or result.

The independent signal graph measures an alternating sum of weighted squared samples with a final offset. The generated call sequence matched the separate integer calculation at all nine lengths, including zero. This is a Rust compiler test. The six diskless guest workloads were independently booted and their [image records](../checks/typed-fold/program-images.json) matched the [prior records](../checks/bank/program-images.json) byte for byte. The [Lean proof](Fold.lean) covers the order-preserving transformation for arbitrary pure producer and update functions and arbitrary partitions. It makes no assumption of exact real arithmetic or associativity.

### Reference execution

The [compiler evidence](../checks/typed-fold/planning.json) records 92.79 ms for the decoder and platform stage, compared with 113.58 ms in the [earlier build](../checks/bank/planning.json). These are individual observations. All 34 recorded output addresses match. The decoder admission and firmware identities changed. The continuation identity and the [artifacts it binds](../checks/typed-fold/continuation.json) were preserved.

| Eight predictions | Control first | Candidate first | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| QEMU, control launched first | 10.52 s | 9.41 s | 54.11 s | 54.31 s |
| QEMU, candidate launched first | 8.06 s | 8.31 s | 45.94 s | 50.14 s |
| Linux, candidate launched first | 3.82 s | 3.76 s | 16.38 s | 15.31 s |
| Linux, control launched first | 4.04 s | 3.61 s | 15.71 s | 14.94 s |

The [QEMU runs](../checks/typed-fold/result.json) measure request time on the guest clock, with first prediction as the initial observation. The [Linux trial](../checks/typed-fold/host.log) and [reverse trial](../checks/typed-fold/cpu-reverse/host.log) report time to first text. These are raw decoder runs with two new input positions and no reused positions. All eight score digests, representing 1,986,560 scores per run, and emitted bytes matched. Following the first prediction, candidate QEMU rates were 0.156 and 0.167 positions/s versus 0.161 and 0.185 for the control. Mean total duration increased from 50.02 to 52.22 s in QEMU and decreased from 16.05 to 15.13 s in Linux. Two orders and unchanged generated programs provide no evidence for a general speedup.

The [release records](../checks/typed-fold/stream/candidate.log) show 2,872 contributions and 359 terminal accumulators, with 1,923 contributions waiting for their rank. Both builds released 2,513 intermediate rows before the final projection. Peak routed rows remained 16 (131,072 bytes). Each guest run traversed 222,972,263 blocks and read 1,646,198,784 bytes. The new derivation preserves the earlier lifetime reduction. It produced no further reduction in physical demand for this fixture.

### Continuation and resource checks

The [transfer](../checks/typed-fold/transfer.json) reads the compatible writer's state from `b5368d6`. Both readers reused 53 positions, added 14, received 67,343,872 bytes, and evaluated 310,590,243 products. They produced token 9764 with identical score and successor digests and matching visible bytes. First prediction took 55.443 s on the old reader and 55.444 s on the new one. The unrelated checkpoint failed before readiness with no change to saved bytes.

The [paired pressure trials](../checks/typed-fold/lease/) use 423 MiB private RAM with a separate sealed mapping and block devices. Both builds issued 543 reads and verified 666,435,584 bytes on fresh input. Exact repeat required no reads or score reductions. Divergence issued 265 reads and verified 294,912,000 bytes. These figures are for matched conditions within this comparison. The earlier boot trial used a different private grant.

The [Console evidence](../checks/typed-fold/physical-flow.json) contains linked checkpoints of 128, 128, 128 and 118 steps. Removing three linking steps leaves 499 dependencies and 24 outputs. The independent workflow checks refused 830 altered bindings and omitted dependencies. Console verifies this dependency workflow and the model's lifecycle. The local linker and AArch64 toolchain still provide instruction lowering. The numerical kernels and transport primitives called by the schedule remain separate verification obligations.

## Observation scope comparison

The control and compatible writer come from `6eee2bb`. The candidate replaces type-based permissions and a named nested call with [typed result grants](../system/scope.mjs). Each live output position identifies direct reads and further observations. The planner reserves their union. Each emitted call can acquire only its local operands.

The [independent reader](scope-flow.mjs) matches the [physical calls](../checks/scope/workloads.rs) to the admitted graph and derives their live output positions from actual uses. It traverses outward from each root to check the [planning sets](../checks/scope/regions.json). The reference graph has 11 call occurrences across three observations. The state transition reaches 20 operand roles, the stage result reaches 38 and the nested projection reaches six. These sets overlap. The compiler finds four physical layouts over 40 stages and a peak reservation of 840,352 bytes for either terminal demand. A smaller role set does not necessarily reduce the largest concurrent allocation.

The [independent graph tests](scope.mjs) check every directed graph of four labeled vertices without self edges against matrix reachability. All 543 acyclic graphs agree. The compiler rejects the other 3,553 graphs. A separate signal graph gives two results the same type and different dependencies. It requires one role for the first and four for the second, including one shared by two delegated branches. The parent has no direct grant for that shared role. The inverse reader rejects 860 changes to physical rights or planning sets, 107 changes to exported bindings, duplicate parameter binding and undeclared code. [Lean](Scope.lean) verifies the closure laws independently of graph size. The tests check the compiler and emitted calls separately from the proof.

The [planning record](../checks/scope/planning.json) retains 33 of 34 artifact identities from the [previous build](../checks/typed-fold/planning.json), including the 4,720-byte workload projection. Only the platform stamp changes. The decoder and platform pass took 85.79 ms in this build and 92.79 ms in the previous recording. These are single observations. The verifier checks historical reader identities under their original platform contracts before admitting the six inherited continuation contracts.

Both [guest orders](../checks/scope/result.json) use six CPUs, two fresh input positions, zero reused positions and eight predictions. Each run agrees on all eight score digests covering 1,986,560 scores. Guest times start at the request. Linux reports time to first text and total elapsed seconds.

| Target and launch order | Control first (s) | Candidate first (s) | Control total (s) | Candidate total (s) |
| --- | ---: | ---: | ---: | ---: |
| QEMU, control first | 10.13 | 11.35 | 48.44 | 50.01 |
| QEMU, candidate first | 10.37 | 9.41 | 51.78 | 43.87 |
| [Linux, candidate first](../checks/scope/host.log) | 3.77 | 4.12 | 15.17 | 17.05 |
| [Linux, control first](../checks/scope/cpu-reverse/host.log) | 3.59 | 3.62 | 14.79 | 15.30 |

In table order the guest control sustained 0.183 and 0.169 subsequent predictions per second. The candidate sustained 0.181 and 0.203. Candidate mapping preparation took 1.76 and 1.85 seconds and boot took 0.098 and 0.085 seconds. Guest I/O took 2.91 and 3.39 seconds and verification took 5.86 and 4.90 seconds. Both builds report 222,972,263 streamed blocks and 1,646,198,784 read bytes per guest run. The first [candidate trace](../checks/scope/stream/candidate.log) records 2,872 ordered contributions and 359 terminal accumulators. Both Linux trials were slower for the candidate. The guest timing difference reversed with launch order. This comparison establishes no performance improvement.

The [handoff](../checks/scope/transfer.json) used a conversation written by the control. Both recipients read 67,343,872 bytes of state, reused 53 positions and added 14. Each evaluated 310,590,243 products, verified 1,791,295,488 fill bytes and predicted token 9764 with the same digest over 248,320 scores. The control reached first prediction in 62.10 seconds and the candidate in 58.00 seconds. The negative control from `eb36e18` failed before readiness and retained its original checkpoint digest. This tests compatible continuation across a physical provider change. It does not establish cross-process retention of prepared weights.

The [pressure trials](../checks/scope/lease/) use 423 MiB of private guest RAM, a separate immutable mapping and block storage. Each fresh evaluation needed 543 reads and 666,435,584 verified bytes. Exact replay needed zero reads. For the extension, both control runs used 265 reads and 294,912,000 verified bytes. Both candidate runs needed one more read and 65,536 more verified bytes. The candidate heap starts 176 bytes later. Both builds report peak extent 98,788,480 bytes and 4,937 resident pages at extension settlement. These counters do not isolate why a different page was needed. The complete workload still depends on external backing. All AArch64 results here are emulated.

The [Console workflow](../checks/scope/physical-flow.json) comprises five linked checkpoints with 128, 128, 128, 128 and 12 steps. Removing the four checkpoint links leaves 520 relationships and 25 outputs. Both issuance and replay verified the same seal. Local checks rejected 880 changes to bindings and dependencies. The Console checks the submitted graph. The separate reader, numerical tests and guest trials supply the evidence that connects these relationships to physical behavior.

## Causal product comparison

The control and compatible writer are `5f92fee`. The [model](../checks/effects/decoder.json) binds seven ordered writes in four programs to three record constructors. The compiled state transition and the caller are the only two changed artifact addresses in the [continuation evidence](../checks/effects/continuation.json). Expanding the constructors at their call sites recovers the original caller. Removing the constructors recovers the previous stage code byte for byte. All seven earlier continuation contracts remain in the derived class alongside the new member.

The [independent reader](recording-flow.mjs) recovers the fields and call arguments from the [captured source](../checks/effects/recording.json) and reconciles them with the released operation graph. The [negative tests](successors.mjs) reject 41 physical substitutions, including all nonidentity argument permutations, 19 changes to the semantic bindings and an unsupported effect. A register bank with several different widths uses the same abstract resolver. The current physical adapter refuses that incompatible register layout. The register-bank fixture tests compilation only.

The [generated Rust test](recording.sh) links the actual stage code, history maintenance, path types and region charge with instrumented state sinks. It checks moved and borrowed fields, ordered pair recovery including unusual half-precision bit patterns, and the storage charge against the vector capacities of the fixture. The fixture spans every combination of the optional input with recurrent, indexed and ordinary stage updates. All 128 segmentations of histories of zero through seven positions agree with the independently computed suffixes and writes. The [six formal laws](Successors.lean) quantify over arbitrary histories. They do not prove the numerical implementation of each sink.

The [compiler trial](../checks/effects/planning.json) retains 33 of 34 previous artifact identities. The machine projection grows from 5,594 to 5,993 bytes. The decoder and platform pass took 79.27 ms, compared with 85.79 ms in the [control recording](../checks/scope/planning.json). These are single observations.

Each [fresh trial](../checks/effects/result.json) consumes two new inputs with no reused positions. All eight predictions agree across the builds and targets, covering 1,986,560 scores per trial. Guest first prediction and total use the request interval. Linux first text and total use the host clock. The targets have different CPU grants and storage paths.

| Launch order | Control first (s) | Candidate first (s) | Control total (s) | Candidate total (s) |
| --- | ---: | ---: | ---: | ---: |
| QEMU, control first | 8.70 | 10.55 | 45.63 | 44.82 |
| QEMU, candidate first | 10.85 | 10.50 | 46.48 | 47.48 |
| [Linux, candidate first](../checks/effects/host.log) | 3.61 | 4.32 | 14.32 | 16.66 |
| [Linux, control first](../checks/effects/cpu-reverse/host.log) | 3.49 | 3.65 | 14.48 | 15.17 |

The six-CPU guest control sustained 0.190 and 0.197 subsequent predictions per second. The candidate sustained 0.204 and 0.189. The candidate prepared its immutable mapping in 1.90 and 1.56 seconds, booted in 0.081 and 0.088 seconds and spent 2.02 and 3.36 seconds on I/O plus 5.28 and 5.57 seconds on exposed verification. Each guest trial reported 1,646,198,784 read bytes and 222,972,263 streamed blocks. Mean guest request time was 46.06 seconds for the control and 46.15 seconds for the candidate. Neither launch order establishes a speedup.

The single-worker Linux trials each verified 35,251 pages. In the first pair the candidate used 9,851 physical reads versus 15,239 in the [control](../checks/effects/control.log). Combined I/O and exposed verification took 9.24 versus 7.34 seconds. In the reverse pair both used 26,005 reads and those intervals took 7.75 and 7.36 seconds respectively. Both candidate runs were slower overall. The counters show why a decrease in read count alone cannot establish a latency improvement. The short series does not isolate timing variation from the implementation change.

Run `python3 tests/costs.py checks/effects` to reconstruct the independent measurements. [The verifier](costs.py) reconciles price evidence with submissions, physical reads, verified pages and guest clock intervals. It refuses changes to individual counters. Guest ticks retain the observed frequency. Linux ticks are nanoseconds, with one combined measurement for I/O and exposed checks.

The [checkpoint trial](../checks/effects/transfer.json) resumed 53 positions and added 14 with both readers. Each received 67,343,872 bytes of state, evaluated 310,590,243 products, verified 1,791,295,488 fill bytes and predicted token 9764 with matching scores. The first prediction took 48.12 seconds under the writer's firmware and 45.72 seconds under the new reader. The unrelated `eb36e18` checkpoint was refused before readiness and its digest remained intact.

With [423 MiB of private RAM](../checks/effects/lease/), two control and two candidate trials each verified 666,435,584 bytes in 543 reads for fresh execution and zero bytes in zero reads for exact replay. Extension required 294,977,536 bytes in 266 reads for both builds. This matches the immediate control including the additional page recorded in the earlier observation-scope comparison. All trials use a separate sealed mapping and block storage. AArch64 execution was verified in QEMU only.

Prism Console issued and verified the [physical workflow](../checks/effects/physical-flow.json) at the same seal. Five checkpoints of 128, 128, 128, 128 and 30 steps include four linking steps. Removing those links leaves 538 relationships and 26 outputs. The local verifier rejected 932 workflow substitutions and dependency omissions. The [guard tests](guard.mjs) rejected 24 read substitutions and 62 invalid certificates and demonstrated invalidation for nine additional dependency changes. A changed payload precision now fails compilation directly.

## Ordered domain comparison

The control is `deaaa08`. The [decoder](../checks/walk/decoder.json) now supplies the ordered product graphs for stage traversal, prefix restoration, preparation and state advance. The [previous admission](../checks/effects/decoder.json) and the new admission have different identities. The complete set of 34 [compiler projections](../checks/walk/planning.json) has identical bytes. The six measured compiler phases took 391.04 ms in one invocation. All eight [continuation contracts](../checks/walk/continuation.json) match the previous class. The release identity and rule changed independently of the state type.

[The inverse reader](walk-flow.mjs) checked 113 operator occurrences in the [linked code](../checks/walk/recording.json). The mutation suite rejected extra statements on 36 body lines. In a separate test, publishing a token before its state transition passed the argument type checks. Recomputing the altered graph's resolution address still failed the source binding. Substituting the new body as well failed the predecessor check.

Run `bash tests/walk.sh` after staging. The test uses the emitted methods against recurrent, attention and mixed event sinks. It checks 918 combinations of prior length, new length, observation and physical schedule, plus prefix branches, repeated inputs and failed effects. A separate ordered difference over integer samples exercises the same recurrence compiler with another physical vocabulary. The [Lean proof](Walk.lean) treats length symbolically. These tests check traversal behavior. The full CPU trials exercise actual numerical kernels.

[Fresh trials](../checks/walk/result.json) evaluated two new positions with no position reuse. Each trajectory matched eight complete score vectors of 248,320 entries, 1,986,560 scores in total. First means the first prediction for the guest and the first text reported by the native client. Total covers the measured request.

| Launch order | Control first (s) | Candidate first (s) | Control total (s) | Candidate total (s) |
|---|---:|---:|---:|---:|
| [QEMU, control first](../checks/walk/stream/candidate.log) | 8.48 | 10.73 | 49.16 | 52.19 |
| [QEMU, candidate first](../checks/walk/stream-reverse/candidate.log) | 9.28 | 8.96 | 42.78 | 47.00 |
| [Linux, candidate first](../checks/walk/host.log) | 3.83 | 3.56 | 15.43 | 13.97 |
| [Linux, control first](../checks/walk/cpu-reverse/host.log) | 3.61 | 3.71 | 14.43 | 14.48 |

The six-CPU guest averaged 49.60 seconds for the candidate versus 45.97 seconds for the control. Subsequent predictions per second were 0.169 and 0.184 for the candidate versus 0.172 and 0.209 for the control. Candidate mapping took 1.92 and 1.65 seconds, followed by 0.098 and 0.076 seconds to boot. Candidate verification took 6.04 and 5.38 seconds. Each guest trial verified 1,646,198,784 fill bytes in 1,349 reads. Of those fill bytes, 65,536 occupied transient storage.

The single-worker Linux candidate averaged 14.23 seconds versus 14.93 seconds for the control. Each trial verified 2,310,209,536 bytes in 26,005 reads. Candidate acquisition took 7.15 and 7.45 seconds versus 7.87 and 7.36 seconds. Run `python3 tests/costs.py checks/walk` to reconstruct acquisition, physical fills and computational demand. All eight long trials evaluated 222,972,263 blocks, prepared 203,118,912 and avoided 19,853,351 repeated preparations. Guest arithmetic demand was unchanged at 15,765,340,160 logical residue products. These measurements show no consistent speedup across targets.

The [Console receipts](../checks/walk/physical-flow.json) comprise five verified checkpoints with 128, 128, 128, 128 and 58 steps. All returned zero contradictions. Independent composition removes the four connecting steps, leaving 566 relationships and 27 outputs. Local replay rejected 1,006 workflow mutations. The Console issues and verifies the workflow and lifecycle. The local compiler and independent target checks establish the physical projection.

The [restoration trial](../checks/walk/transfer.json) used `5f92fee` as a separate writer. Both branches retained all 53 prior positions, advanced 14, received 67,343,872 bytes of state and predicted token 9764. Score and successor digests agreed. Each evaluated 310,590,243 products and verified 1,791,295,488 bytes of fills. The first prediction took 54.00 seconds with the original reader and 49.22 with the candidate. The candidate refused the incompatible writer from `eb36e18` before readiness, leaving the checkpoint unchanged.

The [activation tests](../checks/walk/affinity.json) varied the visible CPU set in both orders. Each run verified the same 27,858 pages. The largest assignment decreased from 27,858 pages on one CPU to 4,643 on six and 2,322 on twelve. This is concurrent activation of one provider. It does not establish simultaneous independent chat throughput.

At [423 MiB of private guest RAM](../checks/walk/lease/), each of the four trials read and verified 666,435,584 bytes in 543 reads for a fresh request, zero bytes for replay and 294,977,536 bytes in 266 reads for extension. The immutable mapping and disk were additional resources. Neither guest order showed a change in peak live bytes, occupied bytes, allocation grants or extent. These short fixtures do not establish long-running memory stability or a diskless decoder. The separate [row differential](../checks/walk/rows.log) checked 550 tensors and the physical reduction programs. All AArch64 trials used QEMU.

## Causal region comparison

The [control](../checks/walk/decoder.json) is `71fc94a`. The [decoder](../checks/front/decoder.json) now defines construction, input advancement and feedback through typed causal regions. The [planning receipt](../checks/front/planning.json) adds a 3,031-byte projection to 34 unchanged generated modules. The six measured compilation phases totaled 444.83 ms in one invocation. The [continuation receipt](../checks/front/continuation.json) preserves all eight state contracts. Only the extracted module and its original caller changed among the physical state dependencies.

The [inverse check](frontier-flow.mjs) matched 803 lexical units against the previous authenticated methods and reconstructed 154 primitive occurrences across 49 dependency nodes. The [negative tests](frontier.mjs) change the live capability, order, graph closure, numerical bindings, linked body and proof, including substitutions with recomputed artifact digests. Declaration order can change without changing the emitted program.

After staging, run `bash tests/frontier.sh`. The [instrumented methods](frontier.rs) cover 1,800 combinations of suffix length, capacity, output extent and stop position, plus changing grants, reuse of an existing readout, extension and rejection before dispatch. The same control compiler lowers an unrelated checked integer sum tested for all arguments from 0 through 1,024. The [proofs](Frontier.lean) establish ordered carry and conditional progress. The physical capacity query and the cost of the numerical primitives remain independent obligations.

The [Console workflow](../checks/front/physical-flow.json) verified all five checkpoints with 128, 128, 128, 128 and 110 steps and zero contradictions. Removing the four links leaves 618 original relationships and 28 outputs. Independent replay refused 1,130 substitutions and dependency omissions. The Console verifies the graph and lifecycle. The local compiler, inverse reader and target tests check the physical projection.

[Fresh runs](../checks/front/result.json) used two new input positions without position reuse. Each compared trajectory matched all eight score digests covering 1,986,560 scores. First means first prediction for the guest and first text for Linux. Total measures the request, excluding startup.

| Launch order | Control first (s) | Candidate first (s) | Control total (s) | Candidate total (s) |
|---|---:|---:|---:|---:|
| [QEMU, control first](../checks/front/stream/candidate.log) | 9.84 | 8.35 | 47.55 | 44.57 |
| [QEMU, candidate first](../checks/front/stream-reverse/candidate.log) | 10.15 | 8.42 | 42.77 | 39.58 |
| [Linux, candidate first](../checks/front/host.log) | 3.79 | 4.01 | 15.30 | 16.55 |
| [Linux, control first](../checks/front/cpu-reverse/host.log) | 3.50 | 3.68 | 14.79 | 14.91 |

The six-CPU guest averaged 42.07 seconds versus 45.16 seconds for the control. Subsequent predictions per second were 0.193 and 0.225 versus 0.186 and 0.215. Candidate preparation took 1.54 and 1.56 seconds, boot 0.089 and 0.074 seconds, I/O 2.84 and 0.73 seconds and verification 4.91 and 4.80 seconds. Each guest run read 1,646,198,784 bytes in 1,349 reads. Each evaluated 15,765,340,160 logical residue products.

The single-worker Linux candidate averaged 15.73 seconds versus 15.05 seconds for the control using the displayed times. Acquisition took 8.45 and 7.61 seconds versus 7.85 and 7.55 seconds. Each Linux run verified 2,310,209,536 bytes in 26,005 reads. Run `python3 tests/costs.py checks/front` to reconstruct acquisition and demand. The two targets moved in opposite directions. These short trials establish no general acceleration.

The [restoration trial](../checks/front/transfer.json) used the compatible writer at `5f92fee`. Both recipients received 67,343,872 bytes, retained all 53 positions, advanced 14, and agreed on token 9764, the full score digest and successor. The candidate reached its prediction in 50.68 seconds versus 47.88 for the writer. The incompatible session from `eb36e18` failed before readiness without modifying the saved state.

The [activation trial](../checks/front/affinity.json) verified 27,858 pages in both CPU orders. The largest assignment was 27,858 pages at one CPU, 4,643 at six and 2,322 at twelve. This measures concurrent preparation within one provider. It does not measure throughput for independent conversations.

At [423 MiB of private guest RAM](../checks/front/lease/) each of four runs verified 666,435,584 bytes in 543 reads on fresh input, zero bytes on exact replay and 294,977,536 bytes in 266 reads on extension. This excludes the immutable mapping and block device. On the two longer guest trajectories, peak live bytes, occupied bytes, grants and extent were unchanged. Neither the pressure test nor the [row differential](../checks/front/rows.log) establishes a diskless decoder or sustained service stability. All AArch64 trials used QEMU.

## Request branch comparison

The [control](../checks/front/decoder.json) is `753cef6`. The [new decoder](../checks/branch/decoder.json) adds the absolute request and direct continuation entry points to the same sequence projection. The [compiler receipt](../checks/branch/planning.json) records 6,487 bytes of generated sequence methods and 405.65 ms across the six timed compiler phases in one invocation. All 34 other compiler projections remain identical. The [continuation evidence](../checks/branch/continuation.json) retains the existing eight state contracts.

The [inverse reader](frontier-flow.mjs) reconciled 1,654 lexical units with the authenticated predecessor. It reconstructed 310 primitive occurrences and 107 dependency nodes across five methods. The [negative tests](frontier.mjs) include a type-correct change to the predecessor coordinate with a recomputed resolution digest. Source equivalence refused it. The [syntax check](origins.py) verifies sole ownership of the admitted sequence and traversal methods across parsed Rust inputs. Its inventory includes inactive configurations, unexpanded macro declarations and source locations. It does not prove behavior inside unexpanded macros.

After staging, run `bash tests/frontier.sh`. The [branch differential](branches.rs) checks 30 distinct histories against all 30 second histories, with three input widths and four path budgets. Each of the resulting 10,800 cases includes four requests. The real recorder and restoration loop operate on integer transitions independently checked against the binary positional sum of the entire history. A separate case satisfies four predictions from a retained chain while leaving another live history undisturbed. A fifth prediction requires six replayed transitions and one new position. Additional cases check early termination, full context, invalid extents and direct execution without a path lease.

[Lean](Frontier.lean) proves agreement of detached and direct observations conditional on predecessor-specific evidence. An independent integer workload compiled through the same resource protocol consumes a vector through a delimiter and gives back its untouched remainder. The checker also exercises loss of ownership on an early exit, an unchecked optional successor, missing restoration operands and an unbalanced dispatch.

The [Console workflow](../checks/branch/physical-flow.json) verified 676 physical dependencies and 28 outputs over six checkpoints. The first five hold 128 steps each. The last holds 41. Five links join the checkpoints. All six verified with zero contradictions. Local replay rejected 1,257 altered workflow payloads and missing dependencies. The separate guard rejected 76 invalid certificates and 24 substitutions of the generated reader.

The [paired comparison](../checks/branch/result.json) used two new input positions without reuse. The eight full score digests matched across each compared trajectory, covering 1,986,560 numerical scores. First is the first prediction on the guest and first text on Linux. Total excludes startup.

| Launch order | Control first (s) | Candidate first (s) | Control total (s) | Candidate total (s) |
|---|---:|---:|---:|---:|
| [QEMU, control first](../checks/branch/stream/candidate.log) | 9.04 | 10.76 | 44.50 | 45.46 |
| [QEMU, candidate first](../checks/branch/stream-reverse/candidate.log) | 10.58 | 9.59 | 58.73 | 44.90 |
| [Linux, candidate first](../checks/branch/host.log) | 3.41 | 4.28 | 13.72 | 16.68 |
| [Linux, control first](../checks/branch/cpu-reverse/host.log) | 3.36 | 3.38 | 13.80 | 13.82 |

The six-CPU guest averaged 45.18 seconds for the candidate versus 51.62 for the control. Subsequent predictions per second were 0.202 and 0.198 versus 0.197 and 0.145. Candidate preparation took 1.69 and 1.54 seconds and boot took 0.088 and 0.076 seconds. I/O took 1.75 and 1.88 seconds versus 1.84 and 4.57. Verification took 5.47 and 5.44 seconds versus 5.25 and 6.44. Each guest execution verified 1,646,198,784 bytes in 1,349 reads and demanded 15,765,340,160 logical residue products.

Linux averaged 15.25 seconds versus 13.76. Each execution verified 2,310,209,536 bytes. Candidate acquisition took 9.25 seconds in 11,830 reads and 7.05 seconds in 26,005 reads. Control acquisition took 7.04 seconds in 9,851 reads and 7.05 seconds in 26,005 reads. Run `python3 tests/costs.py checks/branch` to inspect the pricing and physical fills. All eight runs evaluated 222,972,263 blocks, preparing 203,118,912 and avoiding 19,853,351 repeated preparations.

The launch orders disagree on the size or direction of the timing change. These runs establish numerical agreement and expose variability in physical acquisition. They provide no basis for attributing a general speedup to the change in derivation.

A [separate writer](../checks/branch/transfer.json) at `5f92fee` supplied 67,343,872 bytes of retained state. Both observations reused all 53 established coordinates and advanced 14. Token 9764, all scores by digest and the serialized successor matched. First prediction took 44.19 seconds for the candidate versus 39.17 seconds for the writer. The incompatible state from `eb36e18` was refused before readiness, with its stored contents unchanged.

The [activation evidence](../checks/branch/affinity.json) covers 27,858 pages at one, six and twelve available CPUs in both orders. The largest per-worker assignments were 27,858, 4,643 and 2,322 pages respectively. This is parallel preparation within one provider. Independent conversations were exercised sequentially in the branch differential.

In [four pressure trials](../checks/branch/lease/) with 423 MiB of private guest RAM, fresh inputs required 543 reads and 666,435,584 verified bytes. Exact replay required zero reads. Extension required 266 reads and 294,977,536 verified bytes. The guest also used the independent immutable mapping and block device. The two longer guest comparisons had no change in allocation grants, placement visits, peak live bytes, peak occupied bytes or extent. These checks do not establish diskless full-model execution, physical hardware behavior or long-running memory stability. The AArch64 guest ran under QEMU.


## Conditional observation comparison

The [control](../checks/branch/decoder.json) is `5ea56c0`. The [candidate](../checks/answer/decoder.json) derives the score observation, conditional evaluation, ordered readout and delivery from the admitted graph. The [planning record](../checks/answer/planning.json) covers 36 emitted units. Six disjoint phases took 415.19 ms in one compiler invocation. The sequence projection occupies 8,213 bytes of Rust and the reduction entry point occupies 155 bytes. The other 34 projections are byte-identical. [Lineage replay](series.py) checks both original callers, the existing projection prefix, the unchanged state contracts and the physical identity change.

The [independent inverse](frontier-flow.mjs) reconciled 2,160 sequence tokens and 43 reduction tokens against the prior sources. It reconstructed 128 outer nodes and seven conditional nodes. The [workflow](../checks/answer/physical-flow.json) covers 705 relationships and 28 outputs. Five 128-step checkpoints and one 70-step checkpoint include five links. Console replay verified all six without contradictions. Local replay rejected 1,319 changed payloads and dependency omissions. The [admission guard](guard.mjs) rejected 82 invalid certificates and 24 reader substitutions.

Run `bash tests/frontier.sh` after staging. The [finite test](readout.rs) links the production demand resolver, product store, lifecycle, ranking code and digest library. It supplies identity coefficients and a small symbol table so the original inputs provide an independent oracle for the score bytes. The tests cover 3,905 finite vectors with ties, signed zeros and subnormals, nonfinite refusal, wrong extents, invalid symbols, end markers and reuse. Every subset of a four-input batch is separately established before submission. The test checks that only the missing subsequence runs, then reclaims the entire product budget and checks the same outputs with no retention. The [proof](Frontier.lean) generalizes composition to arbitrary lengths under the premise that each hit is valid. A separate checked subtraction uses the same conditional region grammar without numerical projection or sequence operations.

The [comparison](../checks/answer/result.json) used two new input positions and zero reused positions. Each compared trajectory covered eight readouts of 248,320 scores. All 1,986,560 scores matched by ordered digest. First denotes first prediction in the guest and first text on Linux. All times are seconds.

| Execution order | Control first | Candidate first | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| [QEMU, control first](../checks/answer/stream/candidate.log) | 8.35 | 8.91 | 40.68 | 38.83 |
| [QEMU, candidate first](../checks/answer/stream-reverse/candidate.log) | 10.80 | 8.22 | 45.62 | 39.33 |
| [Linux, candidate first](../checks/answer/host.log) | 3.43 | 3.70 | 13.98 | 15.28 |
| [Linux, control first](../checks/answer/cpu-reverse/host.log) | 4.30 | 3.63 | 15.47 | 14.34 |

Over all four paired guest trials, including the short trials, [startup replay](preparation.py) measured 1.554 seconds of preparation, 0.084 seconds of boot and 9.620 seconds to first prediction for the candidate. The sum was 11.258 seconds versus 11.180 seconds for the control. Run `python3 tests/preparation.py checks/answer` from the context directory.

In the two longer trials the six-CPU guest averaged 39.08 seconds for the candidate and 43.15 for the control. Subsequent predictions per second were 0.234 and 0.225 versus 0.217 and 0.201. Candidate preparation took 1.53 and 1.39 seconds and boot took 0.075 and 0.080 seconds. I/O took 0.247 and 0.248 seconds. Verification took 4.78 and 4.86 seconds. The two streams took 25.16 and 25.50 seconds. Each guest run read 1,646,198,784 bytes in 1,349 reads.

Linux averaged 14.81 seconds for the candidate and 14.73 for the control. The candidate acquired 2,310,209,536 bytes in 26,005 reads in both runs. Acquisition took 7.83 and 7.32 seconds versus 7.12 and 8.00 seconds for the control. All eight trials evaluated 222,972,263 blocks, preparing 203,118,912 and avoiding 19,853,351 repeated preparations. The comparison establishes preservation of numerical demand across the change in derivation. The timing differences vary by launch order and target. They do not establish a portable latency improvement.

The [transfer](../checks/answer/transfer.json) resumed 67,343,872 bytes from the compatible writer at `5f92fee`. The restored guest and control each reused 53 positions, evaluated 14 new positions and produced token 9764 with equal score and successor evidence. First prediction took 45.27 seconds after transfer versus 44.90 on the control. The [negative case](../checks/answer/transfer/denied.log) refused the state from `eb36e18` before readiness without altering its contents.

Both guest orders measured 156,163,355 peak live bytes, 156,321,760 peak occupied bytes, 156,612,480 bytes of peak extent and 104,750 heap grants. Placement visits rose from 13,777,994 to 13,777,999. The [physical allocation](../checks/answer/footprint.json) also includes memory outside the guest heap. These runs used a block device and an immutable mapping. The separate [diskless program](../checks/answer/diskless.json) does not establish self-contained execution of the full checkpoint. Physical board performance and sustained concurrent use remain unverified.

In [four pressure trials](../checks/answer/lease/) with 423 MiB of private RAM, fresh evaluation took 543 reads and verified 666,435,584 bytes. Repeating the identical request took zero reads. Extension took 266 reads and verified 294,977,536 bytes. The [affinity runs](../checks/answer/affinity.json) exercised one, six and twelve available processors in both orders. Maximum assigned pages were 27,858, 4,643 and 2,322 respectively. These measurements distinguish parallel preparation from concurrent user requests.


## Ordered product comparison

The [control](../checks/answer/decoder.json) is `9d678b9`. The [candidate](../checks/weave/decoder.json) derives seven product methods, including the resolver shared by matrix, composed and observation demands. The original [products module](../checks/answer/products.rs) authenticates the substitution. The [compiler record](../checks/weave/planning.json) covers 37 units, including 3,722 bytes of generated resolution source. The six recorded phases took 422.96 ms in one invocation. The other 36 projections and all eight [state contracts](../checks/weave/continuation.json) remained unchanged.

The [inverse](resolution-flow.mjs) checked 1,079 source tokens, 175 primitive occurrences and 60 dependency nodes. [Negative cases](resolution.mjs) rejected 22 malformed graphs and seven well-typed changes with recomputed projection digests, including incorrect gap advancement, altered operand charges and double reservation. The guard rejected 90 invalid certificates and 24 reader substitutions.

After staging, run `bash tests/frontier.sh`. The [executable differential](readout.rs) links all seven methods to a separate identity operation and the production product store. All 16 subsets of four ordered inputs serve as initial hit sets. The test also checks distinct operators sharing an input, exact marginal capacity, one byte less, one byte more, exhausted capacity, nested projection accounting and release. The separate signed-event example covers both polarities for every direction sequence of length zero through ten against a wider integer reference. [Lean](Resolution.lean) establishes ordered composition for unbounded list lengths under explicit evidence assumptions. The executable examples cover finite cases.

The [syntax audit](origins.py) checked 63 source inputs and 45 generated Rust modules in the linked build. It rejected a duplicate declaration of each of the 18 protected methods and functions and duplicate module paths to the four protected projections. Parsing precedes macro expansion. Full machine-code provenance is still a separate obligation.

The [workflow](../checks/weave/physical-flow.json) contains 775 relationships with 29 outputs. Seven Console receipts cover the complete graph including six additional links. The [instruction comparison](../checks/weave/methods.json) ties both guest ELFs to the compiler record. Seven methods were independently visible in both binaries. The contraction and evaluation methods retained their instruction counts (949 and 501) and their mnemonic sequences. Operand differences occurred at 70 and 61 instructions respectively. This does not prove equivalence of machine code or isolate methods that the compiler inlined.

The [paired stream trials](../checks/weave/result.json) each started from two new input positions with no prefix reuse. The ordered digests matched for eight predictions of 248,320 scores each, covering 1,986,560 scores per trajectory. Times below exclude startup and are in seconds. First means the first prediction on QEMU and first visible text on Linux.

| Execution order | Control first | Candidate first | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| [QEMU, control first](../checks/weave/stream/candidate.log) | 10.43 | 10.57 | 46.66 | 53.47 |
| [QEMU, candidate first](../checks/weave/stream-reverse/candidate.log) | 11.24 | 10.79 | 50.21 | 49.36 |
| [Linux, candidate first](../checks/weave/host.log) | 4.03 | 3.87 | 15.94 | 15.66 |
| [Linux, control first](../checks/weave/cpu-reverse/host.log) | 3.98 | 3.68 | 16.57 | 14.74 |

The candidate averaged 51.42 seconds on the six-CPU guest versus 48.44 for the control. Subsequent predictions per second were 0.163 and 0.182 versus 0.193 and 0.180. Guest I/O took 3.79 and 1.13 seconds versus 1.52 and 1.24. Verification took 6.08 and 5.84 seconds versus 5.65 and 6.19. Each guest read 1,646,198,784 bytes in 1,349 reads. Peak live memory remained 156,163,355 bytes and peak occupied memory remained 156,321,760 bytes. Including the two shorter pairs, [startup replay](preparation.py) measured mean preparation, boot and first prediction of 1.624, 0.088 and 10.098 seconds versus 1.661, 0.085 and 10.422. Reproduce with `python3 tests/preparation.py checks/weave`.

Linux averaged 15.20 seconds versus 16.26. Each Linux run verified 2,310,209,536 bytes. All streams evaluated 222,972,263 blocks using 203,118,912 preparations and avoiding 19,853,351 repeats. The two orders disagree on the guest timing effect and the arithmetic counts did not decrease. These trials establish preservation of results without establishing a general speedup.

The [continuation comparison](../checks/weave/transfer.json) reused 53 prior positions, added 14 and transferred 67,343,872 bytes. Both continuations produced token 9764. The incompatible provider refused admission before readiness with the checkpoint unchanged. The [pressure trials](../checks/weave/lease/) covered fresh, repeated and divergent requests at 423 MiB of private RAM. The candidate made 543 reads on each fresh request, zero on each repeat, and 274 and 266 on the two extensions. The control made 266 reads on both extensions. Both builds verified the same 4,501 pages on extension. [Preparation](../checks/weave/affinity.json) ran with one, six and twelve available logical CPUs in both orders.

During this capture the comparison script was edited while its outer shell was still open. After the final phase check the shell reported a parse error at end of file. The script passed a fresh syntax check. The new method comparison was run separately on the saved firmware pair and its report regenerated byte for byte. The stream, phase, placement, binding, preparation, launcher, processor and workflow checks were rerun on the saved evidence. The paired timings above all come from the original executions.

## Shared backing comparison

The [candidate](../checks/rent/decoder.json) derives eight store methods from the admitted graph. The preceding [control](../checks/weave/decoder.json) at `e0a3451` supplies the [reference implementation](../checks/weave/reuse.rs). Reproduce the [guest comparison](#full-guest-comparison) with that control, the compatible writer at `5f92fee` and the incompatible control at `eb36e18`. Keep the original disk read-only. Run `bash tests/frontier.sh` after staging for both the ledger differential and an independent transaction workload. The latter orders signed account changes by event time with no neural operators.

The [compiler receipt](../checks/rent/planning.json) records 3,606 bytes of generated store source, 37 unchanged projections and 438.72 ms across the six measured phases. The [admitted continuation](../checks/rent/continuation.json) preserved eight state contracts. The [independent reader](residency-flow.mjs) reconstructed 983 tokens, 193 typed occurrences and 58 linked dependency nodes. The [negative tests](backing.mjs) refused 28 invalid graphs, missing capability protocols and 12 behavioral substitutions even after recomputing their projection and graph addresses. The [source inventory](origins.py) covered 63 system and SDK sources plus 46 staged Rust modules. All 26 protected methods and functions had a single origin. The [paired AArch64 comparison](../checks/rent/methods.json) identified seven stand-alone methods out of 30 in the recorded units. None of the eight new methods had matched stand-alone symbols. Their individual machine instructions are therefore unverified by that comparison.

The [workflow](../checks/rent/physical-flow.json) binds 844 relationships and 30 outputs across seven Console checkpoints. Local mutation checks refused 2,153 substitutions and predecessor omissions. Each alternative now shares unchanged immutable vertices. A separate replay of the previous 775-step workflow took 8.06 seconds compared with 11.59 seconds with deep copies. Both runs produced the same 1,984 refusals and the same seal. This single local comparison measures verifier overhead only.

The [flat ledger](backing_ledger.rs) checked 5,630 capacity boundaries across 511 nonempty relations. It measured individual charges, recomputed the complete inventory at each removal, and checked key reference counts, operator presence and every surviving payload bit. It exercised zero prices, ties, nonconsecutive reuse, saturated scores, empty grants and grants one byte below a feasible admission. The [eleven Lean results](SharedBacking.lean) include charge conservation under reordering of withdrawals, the first sufficient prefix for a given ranking and a positive denominator for a live entry. Neither the tests nor the proofs establish optimality of the ranking.

The [paired streams](../checks/rent/result.json) began with two new positions and no prefix reuse. Each ordered digest comparison covered eight complete predictions of 248,320 scores each, totaling 1,986,560 scores per trajectory. All matched. First denotes the first prediction on the guest and first visible text on Linux. Times exclude startup and are in seconds.

| Execution order | Control first | Candidate first | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| [QEMU, control first](../checks/rent/stream/candidate.log) | 7.38 | 7.97 | 34.53 | 37.90 |
| [QEMU, candidate first](../checks/rent/stream-reverse/candidate.log) | 9.67 | 9.98 | 45.18 | 38.72 |
| [Linux, candidate first](../checks/rent/host.log) | 3.53 | 3.63 | 14.28 | 14.41 |
| [Linux, control first](../checks/rent/cpu-reverse/host.log) | 3.49 | 3.68 | 14.21 | 14.91 |

The guest averaged 38.31 seconds for the candidate and 39.85 seconds for the control. Subsequent predictions per second were 0.234 and 0.244 versus 0.258 and 0.197. The guest read 1,646,198,784 bytes in 1,349 reads each time. Candidate I/O took 0.245 and 0.258 seconds and verification took 4.58 and 4.97 seconds. Peak live and occupied heap sizes were unchanged at 156,163,355 and 156,321,760 bytes. Linux averaged 14.66 seconds versus 14.25, reading 2,310,209,536 bytes in 26,005 reads per run. The candidate was slower to first output in all four pairs.

All eight streams evaluated 222,972,263 blocks, prepared 203,118,912 and avoided 19,853,351 repeat preparations. Each reported 3,097 result admissions and 2,909 live inputs with zero product hits. The guest charged 14,854,496 bytes for inputs and Linux charged 14,677,600. Both charged 47,809,344 bytes for outputs. Ledger charges cover estimated extents and descriptors. The physical heap includes other allocations too. This comparison shows no reduction in fresh arithmetic or transport.

Across the four [guest startup pairs](preparation.py), including the short trials, the candidate averaged 1.546 seconds of preparation, 0.074 seconds of boot and 8.656 seconds to first prediction, summing to 10.276 seconds. The control averaged 1.545, 0.077 and 9.122 seconds, summing to 10.744 seconds. The two longer trials in the table therefore give a different direction for first prediction from the combined sample. These measurements under emulation do not establish a speedup.

The [transfer](../checks/rent/transfer.json) received 67,343,872 bytes of checkpoint state. Both continuations reused 53 positions, added 14 and produced token 9764. The incompatible provider rejected the state before readiness and preserved the checkpoint. The [four paired runs under pressure](../checks/rent/lease/) used 423 MiB of private RAM. Fresh evaluation made 543 reads and verified 666,435,584 bytes. Repeating the request made zero reads. The branch made 266 reads and verified 294,977,536 bytes. [Processor grants](../checks/rent/affinity.json) included one, six and twelve available logical CPUs in both orders.

Run `python3 tests/ledger.py checks/rent` to reconcile 32 requests from the paired streams, board and pressure trials. Seven readouts came from previously established observations. Their aggregate skipped logical matrix extent was 2,447,441,920 bytes. This sum is across independent trials. It does not measure physical disk traffic. The checker exercises nine corruptions of charges, retention, reuse, reduction and transport counters. Availability still requires the complete causal and operand identity checked by the linked resolver. Equality of delivered scores or tokens is insufficient.

## Exact retirement order comparison

The [admitted store](../checks/ratio/decoder.json) preserves the complete allocation and release graph while replacing the rounded ranking with a [factored comparison](../system/rational.mjs). The [control](../checks/rent/decoder.json) is `1e5e92b`. Use the [full guest procedure](#full-guest-comparison) with that checkout, the compatible writer at `5f92fee` and the incompatible control at `eb36e18`.

The [planning receipt](../checks/ratio/planning.json) records 394.16 ms across six compiler phases, 5,012 bytes of generated store source and 37 unchanged projections. The [comparison chain](series.py) checks the remaining program, including the capacity guards and the complete withdrawal body, against the preceding model. All eight [continuation contracts](../checks/ratio/continuation.json) stayed identical. The independent reader recovered 1,428 tokens, 256 typed occurrences and 74 ledger nodes. The [linked method inventory](../checks/ratio/methods.json) matched seven of 31 methods as standalone AArch64 bodies. None of the nine store methods had such a match. The source proofs do not certify their machine instructions.

Run `bash tests/frontier.sh` after staging. The [polynomial check](rate.mjs) recovers both exact cross products by cancelling high-word symbols and verifies a second factor schedule. It refuses five corruptions affecting carries, order, cost, backing or age. [BigInt replay](ratio.mjs) separately checked 2,304 comparisons with synthetic small and full-width inputs. [Lean](SharedBacking.lean) proves the factorization and the composition of carrying multiplication and lexicographic order for an arbitrary radix. The [ledger test](backing_ledger.rs) independently enumerates withdrawal boundaries and surviving values.

The [allocation probe](settlement.rs) used a single owner and one more recorded use of its first result. Each cost was the maximum unsigned tick value. The control lost the distinction and withdrew the first result. The new program withdrew the second. Both made zero allocation requests on a sufficient or empty grant.

| Live results | Control peak extra requested bytes | Candidate peak extra requested bytes | Control allocation or resize calls | Candidate calls |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 256 | 80 | 1 | 2 |
| 3 | 256 | 120 | 1 | 2 |
| 9 | 1,024 | 360 | 3 | 2 |
| 1,000 | 65,536 | 40,000 | 9 | 1 |
| 1,025 | 131,072 | 41,000 | 10 | 2 |

These are live bytes above entry on Linux. They exclude allocator-internal movement, fragmentation and all allocations already present. Physical heap peaks and compiler allocation reuse can differ on other targets.

To time partial pressure separately, compile both versions as in [the test driver](frontier.sh) and pass each executable the live-result count and trial count. The two runs per executable used `3097 31`, alternating the order of the executables. The count comes from the [control stream](../checks/rent/host.log). The prices are synthetic and each result has its own input. Median settlement for one withdrawal rose from 0.198 and 0.186 ms to 1.129 and 1.207 ms. For half the charge, medians rose from 1.334 and 1.195 ms to 1.994 and 2.133 ms. Exact ordering reduces temporary storage here but sorts all coordinates before the first removal.

The [fresh comparisons](../checks/ratio/result.json) used two new input positions and no prefix reuse. Each stream matched all eight ordered digests, covering 1,986,560 scores. Times are seconds.

| Provider and launch order | Control first | Candidate first | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| [QEMU, control first](../checks/ratio/stream/candidate.log) | 7.59 | 7.87 | 35.25 | 37.84 |
| [QEMU, candidate first](../checks/ratio/stream-reverse/candidate.log) | 9.36 | 10.11 | 43.26 | 45.47 |
| [Linux, candidate first](../checks/ratio/host.log) | 3.28 | 3.50 | 13.30 | 14.60 |
| [Linux, control first](../checks/ratio/cpu-reverse/host.log) | 3.30 | 3.32 | 13.38 | 13.77 |

The candidate averaged 41.65 seconds on the guest versus 39.26 for the control. Subsequent predictions per second were 0.234 and 0.198 versus 0.253 and 0.207. The guest read 1,646,198,784 bytes in 1,349 reads each time. Candidate I/O took 0.242 and 0.266 seconds and verification took 4.50 and 5.65 seconds. All eight streams evaluated 222,972,263 blocks and avoided 19,853,351 repeat preparations. None reported a result hit. Both guest pairs recorded 104,750 allocation grants. Peak live bytes were 156,163,315 for the candidate and 156,163,355 for the control, a difference of only 40 bytes. These paired observations establish no fresh-inference acceleration.

The [physical workflow](../checks/ratio/physical-flow.json) verified 861 relationships and 30 outputs through seven Console checkpoints. Local mutation checks rejected 2,189 substitutions or missing dependencies. Each chunk was separately replayed through the public verifier.

A separate Linux [diagnostic](grants.sh) added one observation at entry to each settlement in a temporary build. At `017744f`, run `bash tests/grants.sh checks/ratio /path/to/prism.img` after staging. It compared output bytes and all ordered prediction records to the qualified stream. Eight settlements entered with charges of 13,722,176 to 62,442,400 bytes. The smallest grant was 622,441,920 bytes. None invoked the ranking rule. The diagnostic is outside the admitted image and its timing is excluded. The recorded fresh-stream slowdown remains unattributed.

Across the four [paired startups](preparation.py) the candidate averaged 1.481 seconds of preparation, 0.077 of boot and 8.336 to first prediction, summing to 9.894 seconds. The corresponding control sum was 9.642 seconds. The [pressure runs](../checks/ratio/lease) matched fresh, repeated and divergent output with 423 MiB of private RAM **plus** a separate 1,825,767,424-byte immutable mapping and checkpoint access. This does not demonstrate a diskless full-model deployment.

The [restoration trial](../checks/ratio/transfer.json) received 67,343,872 bytes. Both continuations reused 53 positions, evaluated 14 more and returned token 9764. The incompatible reader refused the state before readiness without changing the checkpoint. Run `python3 tests/ledger.py checks/ratio` to reconcile 32 request ledgers. Seven recorded observations avoided 2,447,441,920 logical matrix bytes in aggregate. The counter cannot establish physical traffic savings.

## Sufficient withdrawal prefix comparison

The [candidate](../checks/cutset/decoder.json) changes the demand for sorted coordinates. The [control](../checks/ratio/decoder.json) at `017744f` sorts the whole relation under the same exact comparator. Use the [full guest comparison](#full-guest-comparison) with that control, compatible writer `5f92fee` and incompatible control `eb36e18`.

The [planning receipt](../checks/cutset/planning.json) reports 387.98 ms across six preparation and compiler phases, 5,387 bytes of generated store source and 37 unchanged projections. All eight [continuation contracts](../checks/cutset/continuation.json) remain identical.

The [Lean proof](SharedBacking.lean) derives a bound for any interleaving of owners. Every result contributes its individual charge. An input with just one result also contributes its backing. A later withdrawal can release more than this initial guarantee. Once the guaranteed sum reaches the shortfall, no further coordinate can be required. The live ledger still accounts for the unselected suffix. Given a total order and a valid partition, `orderedCut` proves equality with the full order for the exact sequence of withdrawals, including their coordinates.

The [independent reader](residency-flow.mjs) recovered 1,530 tokens, 280 typed occurrences and 81 dependency nodes. The [admission tests](backing.mjs) rejected 40 malformed graphs and 12 readdressed behavioral changes. The [series verifier](series.py) removes the new bound and partition from the candidate graph, reconnects the subdivided edges and checks the entire remaining definition against the control, including the precise order and withdrawal effects.

Run `bash tests/cut.sh 3097 31` after staging. The [test driver](cut.sh) extracts the archived control from the measurement receipt. For the differential only, it records each result coordinate immediately before withdrawal in both realizations. All 6,246 releases across 1,658 settlements matched in order, including the charge and ownership summaries after each settlement. The trials cover one owner, one result per owner and interleaved owners, with reuse, ties and unequal charges.

| Observed demand | Full order | Sufficient prefix |
| --- | ---: | ---: |
| Comparisons | 2,700,510 | 744,852 |
| Rows converted to withdrawal coordinates | 329,547 | 12,529 |
| Actual withdrawals | 6,246 | 6,246 |

These counters come from test-only probes before comparison, coordinate conversion and removal. They measure the synthetic changing ledger. The comparison count can vary with the target's selection and sorting implementation.

The separate timing executables exclude the withdrawal observer. The live-result count is the number of admissions in the [control Linux stream](../checks/ratio/host.log). The prices are synthetic. Medians below use 31 settlements per cell and exclude setup.

| Launch order | One withdrawal, control | One withdrawal, candidate | Half the charge, control | Half the charge, candidate |
| --- | ---: | ---: | ---: | ---: |
| Control first | 1.258 ms | 0.156 ms | 2.190 ms | 1.771 ms |
| Candidate first | 1.253 ms | 0.159 ms | 2.175 ms | 1.773 ms |

The means of the paired medians fell by 87.5% for one withdrawal and 18.8% for half the charge. Both versions still allocate one borrowed row per live result. In the separate allocation probe, both requested 40,000 temporary bytes at 1,000 live results. The bound reduces comparisons and conversion of retained coordinates. It does not remove the initial enumeration or reserve less space for it.

The [fresh stream](../checks/cutset/result.json) began at two new positions, with no prefix reuse. Each pair agreed on all eight ordered prediction digests, covering 1,986,560 numerical scores. Elapsed times are seconds.

| Provider and launch order | Control first text | Candidate first text | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| [QEMU, control first](../checks/cutset/stream/candidate.log) | 7.83 | 8.06 | 38.08 | 36.68 |
| [QEMU, candidate first](../checks/cutset/stream-reverse/candidate.log) | 9.94 | 9.73 | 45.73 | 44.97 |
| [Linux, candidate first](../checks/cutset/host.log) | 3.37 | 3.69 | 13.60 | 14.69 |
| [Linux, control first](../checks/cutset/cpu-reverse/host.log) | 3.34 | 3.33 | 13.66 | 13.69 |

QEMU averaged 40.82 seconds against the control's 41.90. Subsequent predictions per second were 0.245 and 0.199 against 0.232 and 0.196. Linux averaged 14.19 seconds against 13.63. All eight streams evaluated 222,972,263 blocks, prepared 203,118,912 and avoided 19,853,351 repeat preparations. The guest read 1,646,198,784 bytes in 1,349 reads. The candidate spent 0.277 and 0.413 seconds in I/O and 4.38 and 5.39 seconds on verification. The [AArch64 inventory](../checks/cutset/methods.json) paired seven standalone bodies across 31 methods. The inlined store code has no separate per-method instruction comparison. The two launch orders per host do not demonstrate a consistent end-to-end improvement.

The [physical workflow](../checks/cutset/physical-flow.json) verified 868 relationships and 30 outputs through seven Prism Console checkpoints. Independent mutation checks rejected 2,206 substitutions and dependency omissions. The paired guest runs recorded identical peak live bytes (156,163,315) and peak occupied bytes (156,321,696) for both programs. Each stream admitted 3,097 results and reported zero hits.

The [startup trials](../checks/cutset/affinity.json) resolved the same 27,858 pages before input under three CPU grants. Preparation times in launch order were 4.273, 1.382 and 1.448 seconds with one, six and twelve CPUs. In reverse order they were 1.492, 1.530 and 4.383 seconds. Six and twelve CPUs each led once. These observations do not identify a fixed best worker count.

The [transfer trial](../checks/cutset/transfer.json) restored 67,343,872 bytes. The original and replacement providers reused 53 positions, evaluated 14 more and returned the same token (9764) with identical score evidence. The incompatible provider refused the checkpoint before readiness and preserved its contents.

The separate [Linux grant diagnostic](grants.sh) produced the same bytes and prediction records as the captured Linux stream. It observed eight settlements, all within capacity. The maximum charge was 62,486,944 bytes against a minimum capacity of 622,441,920 bytes. No partial retirement was needed. The timing comparison above excludes the diagnostic build.

Across four paired [startup measurements](preparation.py), candidate preparation averaged 1.501 seconds, boot 0.077 and first prediction 8.971. The sum averaged 10.549 seconds versus 11.384 for the control. The [pressure trials](../checks/cutset/lease) matched fresh, repeated and divergent results under 423 MiB of private guest RAM, with an additional immutable mapping and external checkpoint. Run `python3 tests/ledger.py checks/cutset` to replay 32 request ledgers, including seven reused observations and 2,447,441,920 skipped logical matrix bytes. These bytes measure avoided logical demand across independent trials.

## Interned ancestry comparison

Use the [full guest comparison](#full-guest-comparison) with [control](../checks/cutset/decoder.json) at `7f7e5a7`, compatible writer `5f92fee` and negative control `eb36e18`. The [candidate](../system/decoder.json) defines nine path methods through 46 causal nodes. [Preparation and compilation](../checks/ancestry/planning.json) took 415.56 ms across six phases. The new projection has 2,951 source bytes. All 38 other projections and all eight [continuation contracts](../checks/ancestry/continuation.json) were unchanged.

Run `bash ../check.sh --laws` from the context directory. The [independent reader](ancestry-flow.mjs) recovers all 857 prior lexical tokens after removing comments, layout and trailing separators. The tests delete each causal node and independently introduce a dependency cycle at that node. They reject twelve other malformed graphs, nine type-correct variants with recomputed addresses and 83 edits to individual lines of the emitted program. The [Lean replay](Ancestry.lean) covers publication, traversal, single and repeated withdrawals, and protection of active paths.

Two independent [integer checks](causal.rs) exercise the same region machinery outside numerical prediction. The first compares the actual generated branch store with a flat mapping from full event sequences to account histories. It checks 961 ordered pairs of histories, including empty histories, and every budget from zero through one unit above each pair's combined charge. The second compiles a separate [meter graph](ancestry.mjs) with a queue of corrections. It compares 153 ordered pairs of horizons against sums over the complete original event list, checking both the observation and the untouched future queue.

Each [fresh stream](../checks/ancestry/result.json) started with two new positions and no retained prefix. All eight predictions matched across both targets and launch orders, covering 1,986,560 ordered scores per stream. Times are seconds.

| Provider and launch order | Control first text | Candidate first text | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| [QEMU, control first](../checks/ancestry/stream/candidate.log) | 10.15 | 10.74 | 46.18 | 39.22 |
| [QEMU, candidate first](../checks/ancestry/stream-reverse/candidate.log) | 10.09 | 7.58 | 47.54 | 40.40 |
| [Linux, candidate first](../checks/ancestry/host.log) | 3.66 | 3.70 | 14.51 | 14.51 |
| [Linux, control first](../checks/ancestry/cpu-reverse/host.log) | 3.63 | 3.61 | 14.63 | 14.62 |

QEMU averaged 39.81 seconds against 46.86 for the control. Subsequent predictions per second were 0.246 and 0.213 against 0.194 and 0.187. The first-text results changed direction with launch order. Linux totals were within 0.01 seconds in each pair. All streams evaluated 222,972,263 blocks, prepared 203,118,912 and avoided 19,853,351 repeated preparations. Each guest stream read 1,646,198,784 bytes in 1,349 reads. The candidate spent 0.269 and 0.294 seconds in I/O and 4.977 and 4.823 seconds in verification.

The guest streams had identical peak live bytes (156,163,315) and peak occupied bytes (156,321,696). Both programs recorded nine path entries charged at 16,152,480 bytes. The [linked inventory](../checks/ancestry/methods.json) matched eight standalone AArch64 bodies across 40 recorded methods. The nine path methods have no independently matched bodies in this comparison. The observations do not isolate a speed advantage from changing the derivation.

Prism Console verified all eight checkpoints in the [physical workflow](../checks/ancestry/physical-flow.json) without contradictions. Independent composition recovered 926 relationships and 31 outputs at `blake3:eac8b509f61a270e5cb0701aa6ac26405f643fb0cfd2a2da2eb054606dc9aad5`. Local tests rejected 2,358 workflow substitutions and dependency omissions.

Run `node tests/observations.mjs checks/ancestry --audit` to inspect the public dependency plan locally. It reports the count and address of the plan without sending a request. The admission submits operation identifiers, predecessor identifiers and content addresses. Each verification returns a flow receipt to its issuer. Conversation checkpoints and model data stay local.

In the [handoff](../checks/ancestry/transfer.json), the original and replacement providers each received 67,343,872 bytes, reused 53 positions, advanced 14 and returned token 9764 with the same score digest. First text took 50.03 seconds on the original provider and 53.78 on its replacement. Both evaluated 310,590,243 products. The incompatible provider refused the state before reaching readiness and left the checkpoint unchanged.

The [startup comparison](../checks/ancestry/affinity.json) covered the same 27,858 pages under three CPU grants. In increasing grant order, one, six and twelve CPUs took 3.727, 0.701 and 0.684 seconds. In reverse order, twelve, six and one took 0.677, 0.692 and 3.603 seconds. These timings cover the measured activation operation on this host.

Across four [paired startup trials](preparation.py), mean candidate preparation, boot and first prediction took 1.533, 0.079 and 9.413 seconds. Their sum averaged 11.025 seconds against 11.710 for the control. The [pressure trials](../checks/ancestry/lease) matched fresh, repeated and divergent predictions at 423 MiB private RAM plus a separate immutable mapping and external checkpoint. Run `python3 tests/ledger.py checks/ancestry` to reconcile 32 request ledgers. Seven observations avoided 2,447,441,920 logical matrix bytes in total. The ledger checks that retained matches fit the reused input, detached observations have a complete predecessor and reconstructed positions fit the confirmed boundary. Entry charges are reconciled separately within each trace. Logical bytes avoided are distinct from device reads.

### Linked transfer verification

The [transfer inventory](../checks/ancestry/control.json) covers 384 function bodies and 122,663 instruction words. It reconciles 11,992 direct transfers within their owner and 4,864 between owners. All 251 final calls have a callee with no finite return derivation under the [graph assumptions](../../RUNTIME.md#linked-control-transfers). The inventory distinguishes 164 register calls, ten register branches and 392 returns. Their actual target values remain outside static verification.

The [tests](test_control.py) check the least return set against the intersection of every closed interpretation for 256 two-site systems, both limits of each immediate format, altered archives and eight invalid edits to the decoder's linked relations. Run from `bare-metal/context` after building the admitted firmware.

```bash
set -o pipefail
python3 tests/test_control.py
python3 tests/test_control.py --linked
python3 tests/processor.py --control | cmp - checks/ancestry/control.json
python3 tests/programs.py
python3 tests/registers.py checks/ancestry --rebuild
```

The check runs during qualification. These verification costs are outside guest execution measurements.

### Observed transfers and compilation inputs

The [two instrumented runs](../checks/ancestry/indirect.json) used the same linked decoder and standalone matrix image as the uninstrumented comparisons. The pressure run preserved three complete score digests at 423 MiB private RAM. The diskless run preserved the matrix output `[-45]`. All totals below refer to the recorded runs. Worker interleaving can change the counts.

| Observation | Pressure decoder | Standalone matrix |
| --- | ---: | ---: |
| Active CPUs | 6 | 2 |
| Indirect call sites reached / linked | 32 / 164 | 7 / 33 |
| Indirect calls executed | 114,648 | 82 |
| Register jump sites reached / linked | 3 / 10 | 3 / 7 |
| Register jumps executed | 544 | 31 |
| Returns checked | 5,190,843 | 862 |
| Open calls at guest termination | 8 | 4 |

The [test observer](observer.rs) uses the [QEMU plugin ABI](https://github.com/qemu/qemu/blob/v8.2.2/include/qemu/qemu-plugin.h) on a 64-bit Linux host. It checks nesting during execution. The [archive verifier](indirect.py) replays aggregate edges, outstanding continuations and observed output. It rejects boot reentry, transfers into unowned words, external jumps into a function interior, changed direct destinations and per-CPU balance discrepancies. It cannot independently reconstruct event order from totals. The evidence covers only executed paths. Instrumented timing is excluded from performance comparisons.

In a linked build, the [continuation check](guard.mjs) regenerates 42 module identities using the admitted decoder, language and arithmetic projections, the pinned SDK, its lifecycle program and the numerical host patch. It rejects missing, additional or substituted modules. A source-only replay derives 41 modules and reconstructs the remaining grammar constants against a [38-entry byte witness](../checks/ancestry/language.json) and their committed digest. It requires no checkpoint tables. The linked check separately decodes the activation constants, reconstructs the SDK serial identity and requires the complete guard and dispatcher.

The [compiler receipt](../checks/ancestry/compiler-inputs.json) records the actual project dependencies Cargo reported for the guest and native release binaries. Of 110 distinct inputs, 95 appeared in both builds. The [input verifier](compiler_inputs.py) separates sources classified by the runtime boundary, pinned SDK inputs, continuation artifacts and linker products. It checks both consumer lists during qualification. A clean firmware rebuild checks the guest list alone. Library, compiler and linker internals remain trusted.

Replay from `bare-metal/context` with the pinned Rust and LLVM tools installed. The compiler input comparison requires both release builds. Only the final comparison requires the linked binaries.

```bash
python3 tests/test_indirect.py
python3 tests/test_compiler_inputs.py
python3 tests/indirect.py checks/ancestry
(
    set -eu
    d=$(mktemp -d)
    trap 'rm -rf -- "$d"' EXIT
    rustc --edition=2021 -Dwarnings --test -Coverflow-checks=yes tests/observer.rs -o "$d/check"
    "$d/check"
)
python3 tests/compiler_inputs.py checks/ancestry
```

The extended comparison runs `python3 tests/indirect.py "$records" --record "$candidate"` once the two baseline images, transfer graph and pressure comparison exist. It requires QEMU system emulation with plugin support. The separate guest runs use temporary observation files. An absent or incomplete trace fails qualification.

### Incremental grammar qualification

The [reference observation](../checks/ancestry/vocabulary.json) binds the [independent tokenizer receipt](../../../decoder/prism/lexicon.json) and the streaming machine derived from the admitted productions. The [original reference driver](../../../decoder/tools/lexicon-reference.cpp) used the checkpoint vocabulary and tokenizer. This qualification reuses its recorded BLAKE3 commitments. It does not run a new external model process.

The [linked observer](vocabulary.rs) emits every vocabulary entry as its byte length, terminal flag and raw bytes. This includes empty control entries and pieces that cannot independently decode as UTF-8. The original [corpus generator](../../../decoder/tools/lexical-cases.mjs) consumes those observations. The [stream test](partition-stream.mjs) passes every byte to a fresh scanner for its message, including cuts inside Unicode scalars. The observer compares the actual Rust token IDs of the whole input with those obtained by appending each settled segment and checks that the emitted pieces reconstruct the original bytes. The external corpus and output commitments must both match.

| Observation | Result |
| --- | ---: |
| Vocabulary entries | 248,320 |
| UTF-8 inputs | 494,224 |
| Bytes in those inputs | 13,406,153 |
| Settled segments | 3,820,802 |
| Token IDs | 7,296,617 |
| Decisions in the initial table | 240 |
| Decisions after quotienting | 132 |

The [independent simulation check](partition-proof.mjs) rejected 277 changed commitments, continuations, interval assignments or terminal decisions. The [split tests](test-partition.mjs) checked 11,410 deliveries against the published whole-text partition and a separate signed sample grammar. These are execution and structure checks. They do not measure a change in decoder throughput. That qualification preceded activation of the generated scanner in the guest.

From `bare-metal/context`, run the split tests directly. The vocabulary comparison also requires linked lexical tables and the generated Rust modules. It retains only the digest and count receipt. Intermediate vocabulary bytes and the observation executable are temporary.

```bash
set -o pipefail
node tests/test-partition.mjs
node tests/vocabulary.mjs | cmp - checks/ingress/vocabulary.json
```

### Continuous input comparison

The [paired VM records](../checks/ingress/result.json) compare the published 92f561b control with the new frame consumer. Both binaries used the same sealed model volume. Each run evaluated the same two-position input and eight successive readouts. Each readout committed all 248,320 scores. All four guest runs and both native orders agreed on score digests and emitted bytes.

| Guest order | Implementation | Prepare s | Boot s | First s | Following positions/s | Completion s | I/O s | Verify s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Control first | previous | 4.507 | 0.155 | 17.553 | 0.131 | 70.843 | 6.442 | 7.791 |
| Control first | candidate | 2.862 | 0.099 | 11.835 | 0.175 | 51.866 | 2.894 | 6.070 |
| Candidate first | previous | 2.987 | 0.090 | 9.352 | 0.150 | 55.948 | 4.097 | 5.786 |
| Candidate first | candidate | 1.582 | 0.074 | 9.695 | 0.165 | 52.196 | 2.731 | 6.168 |

Preparation and boot precede the measured request. The I/O and verification columns are inclusive guest intervals that can overlap other work. The candidate completed earlier in these two VM trials. First output reversed direction with order. The control also varied substantially. The measured numerical and transport demands were unchanged at 222,972,263 streamed blocks, 203,118,912 prepared blocks, 19,853,351 avoided preparations and 1,646,198,784 bytes read in each VM trial. Peak live guest heap was three bytes lower for this three-byte input. It cannot establish a general memory or latency improvement.

| Native order | Implementation | First text s | Completion s |
| --- | --- | ---: | ---: |
| Candidate first | [control](../checks/ingress/control.log) | 3.93 | 16.09 |
| Candidate first | [candidate](../checks/ingress/host.log) | 4.24 | 16.72 |
| Control first | [control](../checks/ingress/cpu-reverse/control.log) | 4.13 | 15.21 |
| Control first | [candidate](../checks/ingress/cpu-reverse/host.log) | 3.80 | 15.83 |

Native completion was 3.9% and 4.1% slower, respectively. The candidate assembled 7,819,768 bytes across disjoint spans in the first order and 16,123,708 in the other. The equivalent control figures were 7,824,788 and 6,782,892 bytes. These counters vary despite equal numerical work. This comparison does not establish the cause. Neon High identified order sensitivity and the difference between matched scores and proof over an entire numerical domain. The [review workflow](../../../.agents/skills/prism-bare-metal/SKILL.md) now checks executable identities and brings both orders and individual position intervals into measured review automatically.

The [Console flow](../checks/ingress/physical-flow.json) verifies 1,084 operations and 1,646 edges across nine checkpoints. Independent recovery rejected 2,730 changes. The [admitted projection](../checks/ingress/partition.rs) matches the [vocabulary receipt](../checks/ingress/vocabulary.json). A flat reduction oracle checked 694,930 inputs including rank inversions and tied neighbors. The [guest trace](../checks/ingress/delivery.log) includes late malformed input, a truncated scalar and invalid bytes followed by a shutdown-shaped tail. Each frame settled without a worker batch. The same valid input then reused both positions, emitted identical bytes and ran no new projection blocks. The [reader transfer](../checks/ingress/transfer.json) exercises independent executable contracts.

The [isolated build](rebuild.sh) repeats the reduction differential and checks the original word for each linker displacement. The [proofs](Partition.lean) require a valid simulation, a correct change set and valid prior results. They do not establish memory safety of the full executable. Frame validation still precedes numerical evaluation. Memory demand includes the undecided span, the reduction tree and staged token IDs. The physical provider still needs a proof of admission for the zero-feasible-position case and rollback across partially completed evaluations.

## Ordered workspace admission

The [measured comparison](../checks/grant/admission.md) comes from the guest and native traces. The [report generator](grant_receipt.py) checks the entire score trajectory and rebuilds the report during offline replay. The [candidate](../checks/grant/result.json) and [3b974d7 control](../checks/ingress/result.json) used the same immutable volume. Each trajectory requested eight predictions. Each matched all 1,986,560 scores by ordered digest and emitted the same bytes.

The measured effect is capacity admission. ARM64 VM total time moved from 51.87 to 51.73 seconds with the control first and from 52.78 to 53.18 seconds with the candidate first. Native total time moved from 14.40 to 15.36 seconds with the candidate first and from 14.86 to 14.66 seconds in reverse order. The change of direction across orders gives no evidence of a reliable speedup. Each [guest stream](../checks/grant/stream/candidate.log) evaluated 222,972,263 blocks and installed 1,646,198,784 bytes across 25,119 pages.

### Admission boundaries

The [guest test](grant_receipt.py) derives sizes from the provider's observed occupancy, reservation for absent matrices, storage effects, transfer and readout. Its whole-MiB grants are test inputs. The runtime has no corresponding RAM thresholds. The sealed immutable mapping and external storage are separate from guest private RAM.

* [23 MiB](../checks/grant/refusal.log) had no position grant. [24 MiB](../checks/grant/adjacent.log) had space for one position in isolation but lacked the first-write backing. [84 MiB](../checks/grant/matrix.log) had room for the matrices and a readout but lacked room for the successor writes. Each refused before evaluation or publication, settled, accepted a reset and shut down cleanly. After the Console run, Neon High challenged the gap between this refusal and the first successful split. The supplementary [85 MiB](../checks/grant/boundary-85.log) and [86 MiB](../checks/grant/boundary-86.log) boots also refused without evaluation. At 86 MiB the post-reservation interval was 291,680 bytes. Offline replay checks every whole-MiB size in this interval. These two supplemental traces are outside the original Console checkpoint.
* [87 MiB](../checks/grant/split.log) admitted two single-position intervals. The score digest and delivered bytes matched the same two-position input in one interval at [423 MiB](../checks/grant/pressure.log). Splitting prepared 47,146,319 coefficient blocks instead of 27,292,968. The extra preparation is real. The split run tested a single prediction before reset. The larger pressure guest separately tested repetition and divergence.
* The [profile](../checks/grant/profiles.json) prices the two transition types at 840,352 bytes per position. The [independent oracle](grants.rs) covers distinct rates, zero marginal costs, overflow, exact fits, unrelated dimensions, variable history, group boundaries and replay. The [branch tests](branches.rs) retain causal state across refusal and retry.

### Independent review of admission

Neon High identified two counterexamples to an earlier workspace-only grant. The first candidate failed to allocate a recurrent matrix. Reserving the matrices exposed a second failure on a retained row. The released path derives the missing carrier and the declared storage effects separately. A possible replay of an interior prefix without a readout was also challenged. The generated ancestry resolver requires a terminal readout to count the final matched position. The interior path alone cannot satisfy that observation.

The [independent linked check](grant_isa.py) traces the staged deductions, comparison with readout plus transfer, feedback condition, reciprocal multiplication, minimum and refusal edge. The check removes each of 32 contributing instructions in turn and requires rejection. The [Lean proofs](Grant.lean) cover positive cuts and their composition, staged subtraction, window bounds and the high-product division condition. The verifier assumes the linked ABI, boundary word order, compiler spill discipline, call preservation and LLVM decoding. It does not establish the origin of every memory value.

The readout cut at 87 MiB left 280,800 bytes after modeled charges. The [original report](../checks/grant/admission.md) measured from the raw boot address, overstating free space by 16 bytes. The aligned peak left 97,600 bytes. The 183,200-byte difference spans distinct phases. It cannot be used as a padding constant. These receipts do not prove admission safety for arbitrary fragmentation, archive replacement, growing container metadata, cancellation or repeated feedback. The split run also cannot establish the minimum size of every admissible execution.

### Measured coverage

The [Prism workflow](../checks/grant/physical-flow.json) binds 1,101 operations, 1,675 dependency edges and 33 outputs. The issuer's DAG bound produced eight 128-entry checkpoints and one 85-entry checkpoint. Eight entries link the checkpoints. A second verification of each receipt returned zero contradictions. The local checker rejected 2,776 substitutions and dependency omissions.

The [transfer](../checks/grant/transfer.json) restored 53 positions and evaluated 14 additional positions. Both readers returned token 9764 with matching score and successor digests. Each evaluated 310,590,243 products and installed 1,791,295,488 verified bytes. The reader refused a foreign contract before readiness and preserved the original file. Three [malformed deliveries](../checks/grant/delivery.log) left the previously established answer reusable without another layer evaluation.

The candidate needed four additional allocations and 58,586 additional allocator visits per eight-position stream in both orders. Peak occupied bytes were unchanged. Peak heap extent grew by 12,000 bytes. With the candidate running first, native stitching grew from 7,823,784 to 16,123,708 bytes. In the opposite order both native trials stitched 16,123,708 bytes. These costs remain visible even though the numerical workload matched.

### Replaying admission

From this directory, generate the alignment-corrected report with `python3 -B tests/grant_receipt.py checks/grant --report`. Run `node tests/observations.mjs checks/grant --audit` to reconstruct the plan locally. The command `node tests/observations.mjs checks/grant --verify` asks the issuer to verify each checkpoint again. The model check is `node tests/issue.mjs --verify system/board.json checks/grant/scratch.json system/decoder.json`.

The connector and HTTPS interface take the same public model. For a connector exchange, `node tests/issue.mjs --request --verify system/decoder.json` writes one JSON document. Pass it as the prismModel argument to prism_model_graph with action validate_completeness and to prism_emit_surface with accept application/wasm. Store the two structured responses under admission and surface in one JSON file. Run `node tests/issue.mjs --response FILE --verify system/decoder.json` to check the returned model address, lifecycle, admission and emitted surface against the local inputs. A saved response alone supplies no fresh issuer observation.

### Observed physical ownership

The [Console receipt](../checks/grant/custody-flow.json) links 18 additional steps to the original seal. The [86 MiB guest](../checks/grant/custody-declined.log) refused before readout, opened no sampled leases and returned to Ready. The [87 MiB guest](../checks/grant/custody-split.log) matched the score digest, delivered bytes and both partition snapshots of the original split run.

The [replay](../checks/grant/custody.json) found nine acquisition sites outside the allocator wrapper. These accounted for 319 of 20,738 grants. There were 20,735 retirements and 4,529 paired suffix reservations. Three owners with 832 payload bytes remained at the last sample.

| Bytes | At admission | At peak extent | At tightest sampled lease |
| --- | ---: | ---: | ---: |
| Live payload | 4,921,648 | 71,999,736 | 68,249,004 |
| Rounding | 272 | 6,344 | 1,428 |
| Interior holes | 1,152 | 177,920 | 56,704 |
| Retired suffix awaiting publication | 0 | 0 | 40,960 |
| Suffix excluded by pin | 0 | 0 | 3,932,160 |
| Remaining interval | 67,358,528 | 97,600 | 1,344 |

At peak extent, payload growth exceeded the matrix, successor and score quotes by 65,896 bytes. Rounding grew by 6,072 bytes and interior holes by 176,768 bytes. Subtracting the separate 65,536-byte transfer quote yields 183,200 bytes. A pin can exclude multiple pages even when the active transfer uses fewer. None of these measurements is a safe constant for another request.

After building the image, run `python3 tests/extent_replay.py checks/grant --linked` to recover the linked sites and replay both compressed metadata streams. Run `python3 tests/test_custody.py` for negative controls. The comparison script collects fresh observations and the normal workflow issuance binds them after the parent seal. For connector issuance, `node tests/observations.mjs checks/grant --custody-plan` emits the child graph once the parent has been verified.

## Joined observation qualification

The [firmware comparison](../checks/quotient/admission.md) uses the ordered-grant build as the control. The [Prism Console replay](../checks/quotient/console-replay.log) checks the platform, its scratch variant and the new decoder. The [physical plan](../checks/quotient/physical-flow.json) has 1,113 operations and 1,694 dependency edges. Nine linked checkpoints discharge it. The [custody receipt](../checks/quotient/custody-flow.json) separately depends on the final physical seal. These receipts establish dependency closure. The local proofs, instruction recovery and actual executions check different properties.

The [model derivation](derive-observation.mjs) reads the prior admitted region and dispatched kernels. To inspect the model input from the context directory, run `node tests/derive-observation.mjs checks/grant`. Run `bash tests/observation.sh` after generating the current system. It compiles the delivered summary and the linked rank with the locked hash library. The [639 differential trials](../checks/quotient/observation.json) compare partitioned winners and raw digests with independent sequential ranking and one-shot hashing. Seven invalid inputs cover empty delivery, ordering, completeness and nonfinite scores. The independent finite workload runs the same delivery adapter across all 32 partitions and six nonempty window sizes of a six-row fixture, using all four generated traversal variants.

Every trajectory matched 1,986,560 scores by ordered digest. The candidate reduces the output allocation from 993,280 to 1,024 bytes. The actual peak live payload fell by 896,288 bytes and peak heap extent fell by 993,280 bytes in both ARM64 VM launch orders. Physical accounting follows the complete execution. Neither change can be inferred just by subtracting the two output buffer sizes.

The [constrained guest](../checks/quotient/split.log) still requires two causal intervals at 87 MiB. The [captured replay](../checks/quotient/custody.json) accounts for 20,738 grants including 319 inlined acquisitions, 20,735 retirements and 4,529 leases. The first settlement recovered four directory slots when the transient workspace ended. It recovered zero heap pages. The second settlement returned 37 heap pages. The verifier recomputes the publication deltas from allocator observations and checks the separately inferred workspace against physical capacity, the guest's visible inventory and transfer evidence. The observer does not directly read the private directory ceiling.

The smallest sampled gap between publication and a pinned interval was 992 bytes. The remaining interval above the aligned heap peak was 1,065,952 bytes. Those measurements describe different simultaneous obligations. The trial supplies no universal safety bound for later feedback.

The guest completed sooner in both launch orders. First text changed in opposite directions. Each trial still evaluated 222,972,263 blocks and verified 1,646,198,784 bytes. Measured reduction ticks increased in both orders. The Linux reference executable regressed in both orders. A separate repeat with no concurrent project builds also took longer.

| Replication | Control first text | Candidate first text | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| [Candidate first](../checks/quotient/replication/candidate-first/) | 3.51 s | 4.05 s | 14.09 s | 16.39 s |
| [Control first](../checks/quotient/replication/control-first/) | 3.48 s | 3.70 s | 14.22 s | 14.65 s |

Run `python3 tests/targets.py checks/quotient --replay checks/quotient/replication/candidate-first` and repeat with `control-first`. The replay verifies the scores, output bytes, execution identities and workload counters. Timing varies with placement, host load and execution strategy. These results support the storage change. They do not establish a general latency improvement.

## Ordered verification across checkpoints

A Console capacity refusal can split a dependency graph between a producer and its consumer. The earlier projection kept the order within each of the local and imported lists but lost their interleaving. In the service graph, exchanging the `responses` and `protocol-profile` inputs to `open-responses` still passed. The [issuer adapter](../../../tools/flow-parts.mjs) now binds each imported predecessor to its producer checkpoint, producer ID, consumer ID and original operand position.

[Imports.lean](Imports.lean) proves that the ordered list can be reconstructed uniquely for arbitrary lengths, cuts and repeated values. The proof covers the list transformation before hashing. The [inverse replay](imports.mjs) uses the admitted relation to recover the insertion slots, checks the bridge commitment and compares all reconstructed ordered dependencies with the original graph. The verifier also challenges each adjacent pair of distinct inputs. The verifier requires the complete checkpoint sequence in causal order.

The 30 split physical workflows were renewed with the same operations, payloads and projected dependencies. Both dependent custody workflows were linked to their new parent seals. The [previous receipts](https://github.com/afflom/vtensor-harness/tree/10c823eb892bd90d4fd6a339d53c5beaaacacb8c/bare-metal/context/checks) remain available for comparison. Recorded firmware bytes, execution trials and measurements are unchanged by renewal.

The local verifier checks a private snapshot of the Console checkpoints once per record. Each proposed graph still goes through dependency resolution, including rebuilding all applicable imports. This checks correspondence to the supplied evidence. Fresh issuer verification requires Console. No local digest proves issuance.

The ordered readout workflow rejected 2,807 individual payload and edge changes plus 582 adjacent operand swaps. In a paired experiment, repeated preparation and snapshot reuse each evaluated 16,489 parts and rebuilt 13,050 bridges, including the custody challenges. Snapshot reuse checked 10 receipt bodies instead of 30,575. This comparison concerns offline qualification only. Reproduce the structural checks with `node tests/observations.mjs checks/quotient` from this directory and the complete archive with `bash bare-metal/check.sh --laws` from the repository root.

## Borrowed checkpoint publication

Use the [full guest comparison](#full-guest-comparison) with control `aeb3b5b`, compatible writer `5f92fee` and incompatible writer `eb36e18`. The [measurement table](../checks/publication/admission.md) preserves both orders. All eight full trials matched 1,986,560 score values each by ordered digest. Both guest implementations evaluated 222,972,263 blocks and requested 1,646,198,784 bytes. The candidate was slower in both initial native trials. Some timings overlapped other build and verification work on this host. The guest comparison changed direction when launch order reversed. These measurements do not establish an inference speedup.

The [differential](../checks/publication/publication.json) compiles the released writer from the archived source and the candidate from the production compiler. It compares all 11,239,424 bytes at two transfer widths, checks exact fit and one-byte shortage, reopens an earlier root, and appends to incomplete live groups. Its signed-zero checks compare recovered lane bits. Run `bash tests/publication.sh` after staging the admitted inputs.

The [save](../checks/publication/save.log) wrote 67,169,792 padded bytes. The transfer page used 65,536 bytes and the descriptor vectors used 6,320 bytes. The grant excludes the already live sequence, stack, hasher, allocator overhead and device queues. The [physical capture](../checks/publication/device.json) reconciles the independent checkpoint reader's extent walk against 1,146 guest requests and matching QEMU backend submissions. The observer runs separately from timed boots. It captures coordinates and lengths alone. The previous published session survived both the first backend write interruption and loss of the serial stream between the root and settlement. Recovery reopened all 45 positions. Run `python3 -B tests/publication_device.py checks/publication` to replay the device geometry.

The [coverage check](../../DERIVATION.md#whole-runtime-completion) reports the outstanding global proof obligations independently of these results.

### Repetition and limits

The [candidate-first](../checks/publication/replication/candidate-first/) native repetition took 32.86 seconds for the candidate and 25.59 for the control. In [control-first order](../checks/publication/replication/control-first/) the control took 22.95 seconds and the candidate 21.98. These runs shared a host with other workloads and memory pressure. Both orders matched the reference score digests. Neither these results nor the proof work establish a performance improvement.

The guest's restored cursor points to the previous root start. The launcher stages writes privately. The interruption tests establish preservation of the published file in the observed cases only. They do not establish full-device durability, validation of an untrusted root by the host before replacement, or correct recovery at every possible interruption. The independent extent walk checks geometry. Integrity, live partial groups and the exact reference bytes have separate checks. Keep these requirements distinct when interpreting the [whole-runtime report](../checks/publication/obligations.md).

## Compiled ownership directory

Use the [full guest comparison](#full-guest-comparison) with control `bb2cf1c`, compatible writer `5f92fee` and incompatible writer `eb36e18`. The control's bare-metal tree matches `18148aa`. Its firmware starts with SHA-256 `ca84394c`. The [new guest](../checks/directory/directory.json) starts with `65156a17`. The sealed model and checkpoint contract remain unchanged. The launcher now consumes the ordered Prism package graph, which is a separate host change.

The full provider's `.text` changed from 510,692 to 510,680 bytes. The new executable section has SHA-256 `02b13422c870d35860bb48b8e0637f507aa9eaf696746dc579969f69add59a16`. Read-only data grew by 1,104 bytes. Both sealed firmware files occupy 18,219,008 bytes after alignment.

The independent linear workload does not consume this ROM. Its [standalone ELF](../checks/directory/diskless.json) stayed byte-identical. The original local control bundle's matrix file did not match the archived qualification. The comparison used the exact archived bytes recovered by SHA-256 `4b49a98b92075fd0e27170d488ead523a12497248bf6725f4d21a4f17ad2b4d5`. The extended comparison now checks that binding before it starts the long trajectory.

The firmware links 1,076 one-byte ranks for 51 immutable extents. Its 16 MiB lookup stride follows from the actual exclusive stops. The rank lookup leaves the extent membership test, ordered byte range, and exclusive read-ahead limit intact. The new package uses stored ZIP members. This increases archive size and removes their decompression work. Both changes participate in the full comparison.

The [short comparison](../checks/directory/result.json) used two predictions per trial. All 248,320 scores per readout and emitted bytes matched in both orders. Times are seconds under QEMU on a shared machine.

| Launch order | Firmware | First output | Next output |
|---|---|---:|---:|
| Control first | Control | 49.18 | 23.59 |
| Control first | Candidate | 48.15 | 29.79 |
| Candidate first | Candidate | 47.46 | 27.54 |
| Candidate first | Control | 54.01 | 24.93 |

Time to first output fell in both short trials. Time to the next output rose in both. The trials do not isolate lookup cost. The [publication differential](../checks/directory/publication.json) reconciled 11,239,424 bytes, and the [device comparison](../checks/directory/device.json) covered interrupted publication and recovery.

Both [extended orders](../checks/directory/result.json) matched 1,986,560 scores per trajectory and all delivered bytes.

| Launch order | Firmware | First output (s) | Subsequent outputs/s | Total (s) |
|---|---|---:|---:|---:|
| Control first | Control | 78.21 | 0.03895 | 257.95 |
| Control first | Candidate | 42.62 | 0.03789 | 227.35 |
| Candidate first | Candidate | 35.81 | 0.05253 | 169.06 |
| Candidate first | Control | 38.93 | 0.05015 | 178.51 |

Each run processed 222,972,263 blocks, consumed 14,526,449,408 mapped operand bytes and read 1,646,198,784 bytes from the checkpoint. The candidate finished sooner in both orders. Sustained throughput changed direction. Other host work, including regression tests during the first control, competed for resources. No isolated lookup speedup follows from these timings.

To repeat the independent directory checks on a prepared build, run these commands from `bare-metal/context`.

```sh
python3 -B tests/directory.py image/kernel.elf | cmp - checks/directory/directory.json
python3 -B tests/directory.py --challenge checks/directory/directory.json
python3 -B tests/launcher.py checks/directory --linked
```

The Linux host comparisons also matched all ordered score digests. The [candidate-first run](../checks/directory/host.log) took 54.27 s against [47.73 s](../checks/directory/control.log). In [reverse order](../checks/directory/cpu-reverse/host.log) it took 31.87 s against [30.81 s](../checks/directory/cpu-reverse/control.log). All four prepared 203,118,912 blocks and avoided 19,853,351 preparations. These host runs measure a different address path. They provide no evidence of a Linux acceleration.

The independent emitter reconstructed 162,519 instruction words from 1,039 transfer shapes and 1,219 physical forms across seven images. The projection `blake3:29f98349f10e67263027a62b9283b8359d4885fcc822a88b062722ee2bf33161` has 4,890 distinct dependencies. Exchanging or removing required bindings, inserting hidden operands or changing transfer semantics failed verification. The [remaining obligations](../checks/directory/obligations.md) include independent semantic and live execution authority for those images.

The [continuation comparison](../checks/directory/transfer.json) used a separate compatible writer. Both paths reused 53 positions, added 14, evaluated 310,590,243 products, verified 1,791,295,488 bytes and produced token 9764 with the same digest across 248,320 scores. The restored process assigned 3,877,119,488 bytes versus 3,877,054,560 for the writer. The recipient refused a checkpoint from an incompatible contract before producing a turn.

### Observed address use

Separate QEMU instrumentation checked the effective address, load direction and access width at the [linked directory sites](../checks/directory/directory.json). The observer retained only counts per instruction and slot. The [allocator replay](../checks/directory/custody.json) ties these observations to the exact image, placement and ownership transitions.

| Trial | Directory reads | Distinct sites | Distinct slots | Pinned bytes at settlement |
|---|---:|---:|---:|---:|
| Refused | 225 | 2 | 101 | 0 |
| Split execution | 7,836 | 12 | 535 | 0 |

The split execution reconciled 20,734 acquisitions, 20,731 retirements and 4,529 leases. Three owners remained live in both final states. A load reference in the ELF alone gives no count of dynamic uses. Two linked sites were outside the split trace. A store offset alone also proved ambiguous because a different base register could supply an unrelated destination. Lease observation now pairs the pre-store state with a confirmed write to the linked partition boundary and records the effective address and width for independent replay. Changing either coordinate failed the replay.

### Capacity tradeoff and peer challenge

Neon High challenged the inference that unchanged ELF file length implies unchanged private capacity. The [previous trace](../checks/publication/custody.json) and [current trace](../checks/directory/custody.json) show the same 68,474,252 live payload bytes, 2,356 rounding bytes, 34,304 hole bytes and 209 owners at the tightest observed point. The free span there fell from 2,496 to 1,408 bytes. The 1,088-byte loss is a physical regression even though these two demands had the same admission outcome. Neither trial proves equivalent admission for every possible capacity.

All four pressure runs at 422 MiB private RAM plus shared ROM agreed on fresh, repeated and divergent scores. Exact repeats performed zero checkpoint reads. Divergence used 248 reads in both candidate runs versus 309 in both control runs. The crossed timing results and the difference between quoted and observed free storage preclude a claim of minimum cost or universal admission safety.

Neon also identified an order effect in the host transport counters. Direct replay of the four Linux logs gives exactly 18,009,661,440 combined borrowed and stitched bytes per trial. In both orders the first process stitched 16,123,708 bytes. The second stitched 6,782,892 bytes for the control or 7,823,784 bytes for the candidate. This changes physical work while preserving score digests and total byte demand. Two orders cannot distinguish causal effects of launch order, host pressure and storage residency.

## Finite coordinate comparison

Use the [full guest comparison](#full-guest-comparison) with control `81a1777`, compatible writer `5f92fee` and incompatible writer `eb36e18`. The [admitted decoder](../system/decoder.json) binds both representations to the same continuation. The full image changed from `65156a17…` to `4f73501c…`. The standalone matrix workload has no page directory and retained its [independent image](../checks/coordinates/diskless.json).

The initial grant depends on the executable layout and on provider capacity. The map allocates one element per logical page and one inverse element per granted slot. Its cost therefore changes with the size of the VM, including a change of carrier when a range crosses a representable boundary. For each coverage obligation the [boundary test](grant_receipt.py) measures occupied bytes at the proposed grant, recomputes the integral MiB needed for that occupancy and the obligation, and requires agreement. It refuses an unresolved cycle. The minimum is local to this observation, its measured placements and the VM's grant units.

| Trial | Private RAM | Logical pages | Slot domain | Forward bytes | Inverse bytes | Outcome |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| [Startup](../checks/coordinates/refusal.log) | 21 MiB | 282,780 | 46 | 282,780 | 184 | Refusal and clean reset |
| [Before growth](../checks/coordinates/boundary-84.log) | 84 MiB | 282,780 | 1,054 | 565,560 | 4,216 | Refusal and clean reset |
| [Split](../checks/coordinates/split.log) | 85 MiB | 282,780 | 1,070 | 565,560 | 4,280 | Two ordered intervals |
| [Pressure](../checks/coordinates/pressure.log) | 420 MiB | 282,780 | 6,430 | 565,560 | 25,720 | Fresh, repeated and divergent input |

[Independent replay](../checks/coordinates/custody.json) recovered the two allocations from the physical partition and checked both directions against guest addresses. The 85 MiB run charged 565,568 and 4,288 aligned bytes respectively. Both owners survived reset and retired at shutdown. Replay covered 20,722 allocations, 20,719 retirements and 6,648 leases. Three other owners remained at the final sample. The smallest observed free interval during evaluation was 3,808 bytes. The sealed ROM and external checkpoint are separate from these private grants.

At a matched 420 MiB grant, [control first](../checks/coordinates/lease/0-previous.log) and [control last](../checks/coordinates/lease/3-previous.log) both reached a peak heap extent of 97,791,872 bytes. The [two](../checks/coordinates/lease/1-candidate.log) [candidate runs](../checks/coordinates/lease/2-candidate.log) reached 96,069,472 and 96,058,592 bytes. The divergent request verified 4,551 pages instead of 4,575 in both orders. Exact replay required zero reads. The full-model linked end grew by 4,080 bytes and the packaged firmware grew by 65,536 bytes.

[Both CPU targets](../checks/coordinates/admission.md) matched eight complete score vectors by ordered digest and emitted identical bytes. First text took longer in both guest trials and less time in both native trials. Total latency changed direction with run order. The comparison establishes lower memory demand under the measured pressure, with no consistent end-to-end speed improvement. The [handoff](../checks/coordinates/transfer.json) retained 53 positions and evaluated 14. The [completion gate](../checks/coordinates/obligations.md) still refuses a whole-runtime claim.

The [physical plan](../checks/coordinates/physical-flow.json) has 1,186 operations. Console stored 1,195 entries across ten checkpoints, including nine `import` steps for cross-checkpoint evidence. The [custody plan](../checks/coordinates/custody-flow.json) has another 18 steps. To stage just the public dependency graph and retain the verification inventory locally, run `node tests/observations.mjs checks/coordinates --stage-plan` in the prepared build. The exported steps carry operation IDs, ordered dependency IDs and content addresses. Running without a mode verifies the reconstructed graph against the recorded receipts.

The total instruction count increased from 162,519 to 163,384 across the same seven images. The [new source classification](../checks/boundary.json) adds the coordinate compiler to the ownership boundary. Classification precedes obligation counting. An omitted executable source now invalidates the inventory before the verifier can report a difference.

## Scoped operand comparison

Use the [full guest comparison](#full-guest-comparison) with control `a600ee3`, compatible writer `5f92fee` and incompatible writer `eb36e18`. The [shared compiler](../../../prism/obligations/README.md) emits the immutable scope consumed by the [physical reader](../src/resident.rs). Its new [Console admission](../system/decoder.json) binds that scope to the decoder. Inverting the substitution recovers all 41 previous projections and nine continuation contracts.

The full guest changed from `4f73501c` to `a01aac13`. The independent [diskless image](../checks/holds/diskless.json) does not consume the new binding and retained `4b49a98b`. The [eight-readout guest trials](../checks/holds/result.json) and [native](../checks/holds/host.log) [trials](../checks/holds/cpu-reverse/host.log) agreed on ordered digests of 1,986,560 scores each and emitted the same bytes. Times are in seconds. The [timing report](../checks/holds/admission.md) sums guest intervals and uses the CLI timer for native execution. Compare within a target.

| Target and launch order | Control first text | Candidate first text | Control total | Candidate total |
| --- | ---: | ---: | ---: | ---: |
| ARM64 control first | 14.43 | 17.61 | 64.82 | 75.30 |
| ARM64 candidate first | 11.31 | 11.83 | 53.24 | 57.12 |
| Linux control first | 5.10 | 5.96 | 21.82 | 19.33 |
| Linux candidate first | 4.12 | 4.82 | 16.60 | 21.17 |

Guest throughput after first text fell from 0.139 to 0.121 and from 0.167 to 0.155 tokens per second. Both versions processed 222,972,263 blocks, read 1,646,198,784 bytes and consumed 14,526,449,408 mapped bytes. Both made 1,349 reads covering 25,119 verified pages. First output also regressed in both short guest comparisons. The measurements include changing host load. They establish a regression in these trials and do not isolate the contribution of each new check.

[Restoration](../checks/holds/transfer.json) retained 53 positions, evaluated 14 new ones and matched the independent continuation. An incompatible predecessor was refused before readiness without changing the stored state. The [84 MiB trial](../checks/holds/boundary-84.log) refused before publication and the [85 MiB trial](../checks/holds/split.log) completed the same request in two ordered intervals. Private RAM excludes the shared mapped weights and external volume.

The [reconstructed scope](../checks/holds/obligations.md) contains 163,712 ARM64 words across seven images. The strict gate rejects the remaining 8,507 obligations. [The scope tests](../tests/holds.sh) check duplicate issuance, reference escape, preparation failure and withdrawal with an active sibling. The worker protocol, DMA completion and instruction refinements still require independent evidence. These tests do not simulate withdrawing a live guest request during a device transfer.

The [Console plan](../checks/holds/physical-flow.json) covers 1,201 logical operations across ten checkpoints. The [custody workflow](../checks/holds/custody-flow.json) binds 18 more steps. [Independent physical replay](../checks/holds/custody.json) counted 4,536 leases and zero pinned bytes at settlement in the split trial. The 65,536-byte transfer term is subtracted in the accounting identity. It cannot independently establish an under-reservation. The quoted and observed remaining space differed by 189,344 bytes in this trial.

Neon High challenged the attribution of the three allocations surviving shutdown. Replaying the [previous](../checks/coordinates/custody.json) and [new](../checks/holds/custody.json) complement traces gave the same live payload of 832 bytes in both the declined and split cases. The three sizes of 56, 768 and 8 bytes are consistent with the [interrupt map and bitmap](../src/irq.rs) and [CPU table](../src/team.rs). This is a size comparison. A proof of ownership still requires linking the returned addresses to the published pointers and showing that all late accesses are quiescent.

## Indexed execution comparison

The control is [be94897](https://github.com/afflom/vtensor-harness/commit/be94897).
The guest changed from `a01aac13` to `1d485aa9`. The independent linear
image retained `4b49a98b`. The [admitted region](../system/decoder.json)
combines the numerical expression with worker, operand and output scopes.
Removing the new projection recovers the previous 42 compiler outputs and
nine continuation contracts. The [previous adapter](../checks/holds/projection.rs)
is used only for verification.

The [ARM64 trials](../checks/execution/result.json) and both
[Linux](../checks/execution/host.log) [orders](../checks/execution/cpu-reverse/host.log)
matched all eight readouts of 248,320 scores and the emitted bytes per
trajectory. Guest times use the observed prediction intervals. Native
totals use the CLI timer. Throughput excludes the first prediction.

| Target | First to run | First text in seconds, control → candidate | Total seconds, control → candidate | Subsequent positions/s, control → candidate |
| --- | --- | ---: | ---: | ---: |
| ARM64 guest | Control | 14.09 → 18.58 | 75.29 → 80.30 | 0.114 → 0.113 |
| ARM64 guest | Candidate | 12.51 → 14.38 | 62.23 → 64.02 | 0.141 → 0.141 |
| Linux | Candidate | 7.48 → 4.44 | 27.67 → 20.91 | 0.347 → 0.425 |
| Linux | Control | 5.62 → 5.76 | 26.22 → 24.85 | 0.340 → 0.367 |

The two short guest trials favored the candidate for first text. Both
longer guest trials regressed. All four long guest runs evaluated
222,972,263 blocks, read 1,646,198,784 bytes and consumed 14,526,449,408
mapped bytes. Timing includes changing host load. The samples do not
establish a general latency improvement.

[The independent host fixture](../checks/execution/workspace.json)
counts allocator calls and live requested bytes around one projection.
It uses the same ordered integer recurrence with both adapters. The
fixture excludes the preexisting input and format ledger and checks
that dropping the output restores the starting live byte count.

| Inputs | Allocation calls, control → candidate | Peak bytes, control → candidate | Output bytes retained |
| ---: | ---: | ---: | ---: |
| 1 | 3 → 2 | 100 → 92 | 92 |
| 2 | 4 → 3 | 208 → 192 | 192 |
| 3 | 7 → 5 | 346 → 306 | 300 |

The linked [control](../checks/execution/control-instructions.json) and
[candidate](../checks/execution/instructions.json) contain ten numerical
worker closures each. Static stack references fell from 2,849 to 2,815
and instruction count rose from 17,045 to 17,209. Both contain 52 signed
dot instructions, 156 floating products and 284 floating additions.
The callee audit found no new direct call target per reduction. There
are still calls to bounds checks and panic routines. The audit does
not establish that those paths are unreachable.

The [Lean laws](Execution.lean) concern arbitrary ordered partitions
and simultaneous contiguous worker grants. The [independent checker](execution-flow.mjs)
reconstructs the region and associates the exact numerical worker set
with it. [Mutation tests](execution.mjs) challenge both the dependency
claims and their matching copies. These checks leave the physical
scheduler, trusted codec instructions and dynamic outer scheduling
decisions within the whole-runtime verification boundary.

The [independent writer](../checks/execution/transfer.json) supplied 53
positions. The candidate and the compatible control each advanced 14
positions, executed 310,590,243 products and verified 1,791,295,488 bytes.
The incompatible continuation was refused. The guest split the short
input at a private grant of 85 MiB and refused 84 MiB before use.
The shared mapping, host process and external model remain separate.
Fresh, repeated and divergent requests agreed at 420 MiB private RAM.

The [strict inventory](../checks/execution/obligations.md) accounts for
163,614 AArch64 words in seven images. It establishes 5,905 of 14,493
obligations. Of the 8,588 still open, [3,394 have conditional rules](../checks/execution/antecedents.md).
The increased number of open claims includes 19 additional relative
returns and 19 additional return targets. Successful invocation,
numerical agreement and Lean's conditional storage bounds do not
discharge those machine-level premises.

The final partition counters in the [first](../checks/execution/stream/previous.log)
[order](../checks/execution/stream/candidate.log) and the
[reverse](../checks/execution/stream-reverse/previous.log)
[order](../checks/execution/stream-reverse/candidate.log) record 12,251 fewer
grants per full-model ARM64 run. Allocator visits fell by 1,566,631 and
1,466,387 respectively. The maximum occupied address span contracted by
8,128 and 11,264 bytes. Peak live bytes were unchanged in each pair.
Reducing temporary requests in the projection did not remove the peak
elsewhere in the program.

The [Console physical graph](../checks/execution/physical-flow.json)
records 1,219 logical steps across ten checkpoints. The separate
[custody graph](../checks/execution/custody-flow.json) covers 18 steps.
Local reconstruction rejected 3,251 substitutions and omissions and
814 adjacent transpositions. These receipts establish the recorded
dependencies. They leave the open machine obligations above intact.

Neon High challenged both the scope of generalization and the interpretation
of allocator pressure. Summing the linked worker call sites independently
confirms that calls targeting `panic_bounds_check` rose from 50 to 60.
This is a static count. The [custody replay](extent_replay.py) subtracts
the quoted transfer from the observed pressure difference. The resulting
−65,536 term is present in both [control](../checks/holds/custody.json)
and [candidate](../checks/execution/custody.json). It cannot establish
a missing reservation. In the split trial the measured free suffix at
peak fell from 666,016 to 657,952 bytes while allocator holes grew by
8,192 bytes. Neither sample proves capacity for every future demand.

The [independent calibration test](../../../prism/obligations/demand.test.mjs)
checks two simultaneous ordered reductions, one shared correction, two
worker orders and refusal of conflicting carry ownership. This verifies
the compiler's scheduling decisions for a second graph. The full guest
still resolves the outer group of projections and partial arithmetic
admission in [the product frontier](../src/products.rs).

## Producer closure comparison

This comparison uses the indexed-execution firmware at `e4b0a16` as
control. Both orders use the same complete model, request and eight
readouts of 248,320 scores. The [guest records](../checks/closure/result.json)
and [native](../checks/closure/host.log) [replay](../checks/closure/cpu-reverse/host.log)
agree on scores and output bytes. Each timing is a single observation
in seconds. First output and total use the harness clocks.

| Host | Launched first | Control first output | New first output | Control total | New total |
| --- | --- | ---: | ---: | ---: | ---: |
| ARM64 guest | Control | 18.09 | 18.13 | 89.57 | 73.75 |
| ARM64 guest | Candidate | 21.48 | 17.16 | 91.74 | 108.76 |
| Linux | Candidate | 4.67 | 4.85 | 18.64 | 18.13 |
| Linux | Control | 5.58 | 4.39 | 20.53 | 17.28 |

Guest throughput after the first output changed from 0.098 to 0.126
positions per second in the first order and from 0.100 to 0.076 in the
second. Both Linux totals were lower. The combined evidence does not
establish a consistent speedup.

The [binding differential](producer-closure.mjs) finds a live vector
payload released before the next producer. The [guest control](../checks/closure/stream/previous.log)
and [candidate](../checks/closure/stream/candidate.log) still report
92,503 grants and a peak live payload of 153,421,168 bytes each.
The same holds in [reverse](../checks/closure/stream-reverse/candidate.log).
The long guest trajectories each streamed 222,972,263 numerical blocks,
read 1,646,198,784 bytes and referenced 14,526,449,408 mapped bytes.
These are guest counters. They do not measure host physical disk reads.

The duplicate-producer counterexample demands different outputs of
equivalent calls. Both read and delegation grants must reach the single
producer. The previous first-use binding omitted the second grant. Tests
cover all ordered selector pairs, distinct source bindings, repeated
observations, effect order, failure contracts and non-copyable operands.
The independent reader checks the generated calls against admitted
selector lifetimes and reconstructs the previous workload. The linked
guard rejected 161 invalid certificates and 24 substitutions of emitted
reads. The test does not establish that every method body inside the ABI
has the declared semantics.

The [transfer replay](../checks/closure/transfer.json) preserved the
independent writer's 53 positions, advanced 14 and refused the incompatible
continuation without changing its bytes. The [admission report](../checks/closure/admission.md)
includes pressure and verification measurements. The [standalone guest](../checks/closure/standalone.json)
also recovered from refusal on an independent diskless program.

Prism Console issued and verified ten linked checkpoints for
[1,238 physical relationships](../checks/closure/physical-flow.json)
and one for [18 custody steps](../checks/closure/custody-flow.json).
Local replay rejected 3,303 substitutions or omissions and 828 adjacent
dependency exchanges. The [whole-runtime gate](../checks/closure/obligations.md)
still refused completion after the independent rebuild. It inspected
163,699 words across seven images. The two new open source obligations
cover the intent and observation compiler inputs. Of 14,495 requirements,
5,905 are established. The [remaining 8,590](../checks/closure/antecedents.md)
include 3,394 conditional conclusions.

Neon High challenged the capacity and performance claims. The
[control boot](../checks/execution/split.log) and
[candidate boot](../checks/closure/split.log) place the heap at
1,092,708,976 and 1,092,709,360 respectively under identical grants.
This costs 384 bytes. The [control](../checks/execution/custody.json)
and [candidate](../checks/closure/custody.json) each had 3,670,016
pinned bytes at the tightest point. Available space fell from 2,592
to 2,208 bytes. Both settled with zero pinned bytes.

The [pressure reconciliation](extent_replay.py) computes the difference
between quoted and observed suffixes. In both trials the payload delta
of 197,600 bytes plus 5,888 bytes of rounding and 59,584 bytes of holes,
less the already quoted 65,536 bytes of transfer, equals 197,536 bytes.
The transfer term alone does not show a missing reservation. These
measurements leave the general admission bound open. Independent
verification still needs the actual ABI bodies and lifetime evidence.
A workflow receipt or timing record alone cannot establish them.

A second review proposed that renumbering intermediate occurrences could
reorder independent effects when extending a requested prefix. The
[intent traversal](../../../src/prism/intent.mjs) visits ordered roots
and arguments depth first. It never sorts by occurrence digest. The
[permutation test](../../../prism/obligations/observation.test.mjs)
checks all 24 orders and their prefixes for two writes and two equal
checked calls. It preserves the first failure site and earlier step
identities in each case. Sharing the second check relies on identical
inputs and a deterministic, pure checked operation. The emitted Rust
propagates failure at the first check. A parallel backend would need
separate proof that its scheduling preserves those failure boundaries.
The generic emitter also relies on its ABI for the destruction of ignored
non-passive results and the actual reads behind a partial tuple grant.

## Unresolved support comparison

The [control](../checks/closure/decoder.json) and
[candidate](../system/decoder.json) use the same addressed model,
checkpoint and ordered reductions. The physical substitution changes
the projection adapter and the finite correction admission. It adds
two generated units. The [independent inverse](support-flow.mjs) checks
the original adapter bytes, all remaining projection addresses and
the complete continuation witness before accepting the new units.

The [short guest pair](../checks/cohort/result.json) measured 19.589
and 15.806 seconds to first output in control-first order. In reverse
order the control took 22.833 seconds and the candidate took 17.325.
The next position took 7.715 versus 8.594 seconds and 18.164 versus
7.755 seconds respectively. Each order is one observation.

The [eight-position control](../checks/cohort/stream/previous.log)
and [candidate](../checks/cohort/stream/candidate.log) matched all
1,986,560 scores by ordered digest and emitted the same bytes.

| Measured guest property | Control | Candidate |
|---|---:|---:|
| First output, seconds | 19.763 | 18.756 |
| Seven following positions, seconds | 75.794 | 76.083 |
| Total generation, seconds | 95.557 | 94.839 |
| Ordered numerical blocks | 222,972,263 | 222,972,263 |
| Correction entries built | 1,470,464 | 2,944,000 |
| Correction lookups | 23,527,424 | 247,627,776 |
| Cumulative table bytes | 5,881,856 | 11,776,000 |
| Peak requested live bytes | 153,421,168 | 153,421,168 |
| Heap grants | 92,503 | 93,098 |
| Verified pages | 25,119 | 25,119 |
| Projection ticks | 3,636,074,520 | 3,797,836,681 |

The ARM direct primitive handles two terms per multiply. Subtracting
the additional construction products from half the additional lookups
gives 110,576,640 fewer correction multiplications under this law.
This is an arithmetic count, not a hardware instruction measurement.
The measured projection ticks increased. There is no established
sustained speedup, reduction in weight transport or reduction in
whole-request live memory.

The [coefficient replay](partials.py) walks the actual authenticated
pages outside the timers. For the first two-position request it recovers
1,902 table bindings, including 632 second bindings, and 54,951,936
integer contributions. Of 2,588,672 lookups by the second shared
projection, 2,568,812 also occur in the first. A table includes the
entire admissible minimum domain even if only part is used.

The [finite test](cohort.rs) links the generated resolution and support
units and varies the hit subset, private composition, capacity and
packet equivalence. It checks the complete ordered vectors against
independent direct multiplication. The [full row differential](exact.rs)
also prices the last fitting byte and one byte less for all fixture
owner and preparation counts. The [proof](Support.lean) leaves validity
of stored results and numerical equivalence as explicit premises.

In [reverse guest order](../checks/cohort/stream-reverse/candidate.log)
the candidate took 20.273 seconds to first output and 100.941 seconds
total. The [control](../checks/cohort/stream-reverse/previous.log)
took 19.669 and 81.987. The x86-64 reference measured
[4.58 and 18.44 seconds](../checks/cohort/host.log) versus
[4.09 and 16.39 seconds](../checks/cohort/control.log).
Reversing those trials produced [4.07 and 16.01](../checks/cohort/cpu-reverse/host.log)
versus [4.74 and 18.45](../checks/cohort/cpu-reverse/control.log).
These native measurements cover the reference command, not a live
coding client or browser.

Reproduce with the [full guest comparison](#full-guest-comparison)
using `416b73a` as control. The support proof and numerical fixture
also run under `bash bare-metal/check.sh --laws`. The strict
[inventory](../checks/cohort/obligations.md) still rejects completion.
The largest unresolved families include instruction refinement,
resource settlement and memory authority.

### Independent review and launch order

Neon High challenged the use of paired elapsed times as the only
comparison. The guest runs the control first in the ordinary trial,
while the native harness starts the candidate first. Comparing first
launches to first launches, then second to second, gives the following
[reconstructed results](../checks/cohort/support-report.json).

| Target and slot | Control seconds | Candidate seconds | Difference |
|---|---:|---:|---:|
| Guest first | 95.557 | 100.941 | +5.63% |
| Guest second | 81.987 | 94.839 | +15.68% |
| Native first | 18.45 | 18.44 | −0.05% |
| Native second | 16.39 | 16.01 | −2.32% |

The two guest comparisons show a regression. Matching launch
position does not establish cache temperature or isolate the cause.
The direct numerical law has an advantage in register use. Table
construction, indirection, retention and allocation are plausible
costs. Hardware counter attribution and an elapsed-time choice between
equivalent plans remain open.

The challenge also identified a possible discrepancy in the Console
counts. The [ten physical receipts](../checks/cohort/physical-flow.json)
contain 1,263 entries, including nine import edges joining successive
checkpoints. That leaves 1,254 logical steps. The
[custody receipt](../checks/cohort/custody-flow.json) adds 18. Both
provider images have 198 BLR and 10 BR instructions. Equal counts do
not prove equal targets or equivalent effects.

Recompute the comparison from the linked evidence in this revision.

```sh
cd bare-metal/context
python3 -B tests/support_report.py checks/cohort | cmp - checks/cohort/support-report.json
```

## Provider lifetime prices

The [indexed compiler](../../../prism/obligations/finite.mjs) projects
integer products and reductions onto a consumer partition. An independently
defined signed ternary contraction and a finite Rust program exercise the
ordered fold, nonzero domain origin, equivalent activation owners, mixed
encodings and capacity refusal. The production guest and native provider
use the same [binding](../system/algebra.mjs). The [previous executable](../checks/cohort/decoder.json)
at `802064d` supplies the control.

### Evidence across requests

The [recorded replay](../checks/algebra/economy.json) accounts for 723
guest decisions across nine inference requests and 149 native decisions
across three requests. These decisions used prices established before
the current receipt. The [guest](../checks/algebra/board.log) exercised
two conversation resets. The [native trial](../checks/algebra/economy.log)
submitted the same raw input twice, reset the conversation, then submitted
it again. The first two requests used no prior prices. The final request
had no retained prompt positions and used prior prices. All three readouts
matched the guest across 248,320 scores. The choice count can vary with
observed duration.

The check reconstructs each balance from the preceding balance and the
current per-format increments. It also removes a recorded balance and
requires rejection. A separate provider starts with empty balances even
when it runs the same executable. No learned price is stored in a sequence
checkpoint. The [physical image](../checks/algebra/completion.json) still
has [unproven obligations](../checks/algebra/obligations.md).

### Execution measurements

The [guest trajectories](../checks/algebra/result.json) matched all eight
score digests, 1,986,560 scores and 222,972,263 evaluated blocks in both
launch orders. Compare the same position in each order. The guest starts
the control first in the ordinary pair. The native trial starts the candidate
first. Times below are seconds from the measured request, with one run
per implementation per slot.

| Provider and launch position | Control first output | Candidate first output | Control total | Candidate total |
|---|---:|---:|---:|---:|
| ARM64 guest, first | 30.97 | 20.28 | 95.64 | 73.90 |
| ARM64 guest, second | 15.98 | 15.22 | 65.26 | 93.35 |
| Linux, first | 10.49 | 4.95 | 28.18 | 18.39 |
| Linux, second | 4.60 | 7.63 | 21.56 | 29.01 |

The first guest slot built 2,064 tables and the second built 48, against
5,750 for either control. Preparation volumes describe cumulative work.
The [native logs](../checks/algebra/host.log) and [reversed pair](../checks/algebra/cpu-reverse/host.log)
also exhibit different choices. The trials establish numerical continuity,
reduced table construction and variable elapsed time. They do not establish
a sustained latency improvement or a globally minimal schedule.

The [work reconstruction](../checks/algebra/support-report.json) found
21,607,424 additional integer correction products in the first guest slot
and 119,665,664 in the second. A direct evaluation trades these operations
against the cost of building, linking and reading a table. The number of
evaluated blocks alone cannot distinguish those costs.

The recorded reuse count identifies decisions for which this request
alone lacked a complete set of prices. It cannot establish how many
choices changed or how much time they saved. An early measurement of a
path can continue to influence later decisions if that path receives
little subsequent work. The scope checks establish applicability under
the bound physical contract. They do not establish that contention or
execution rates remain stationary.

### Independent challenge

Neon High questioned whether the count could also reflect a stale price.
The [first guest slot](../checks/algebra/stream-reverse/candidate.log)
indexed 20,545,536 format 12 single-owner products and evaluated 98,304
directly. The [second slot](../checks/algebra/stream/candidate.log)
reversed those counts. Both reported zero shared table blocks. The traces
are consistent with early measurements affecting subsequent placement.
They cannot isolate contention or establish permanent exclusion. A
[controlled price reversal](cohort.rs) exercises changing choices when
both paths receive more evidence. It does not guarantee new evidence
for an unselected path.

The native reset comparison matches the entire prediction line, including
its score-vector digest. In the guest sequence the second and fifth
requests add no positions, explaining their lack of new decisions. The
corruption experiment changes a recorded price balance before independent
replay. It does not inject a fault into live provider memory.

Reproduce with the [full guest comparison](#full-guest-comparison), using
the sealed control, compatible writer `5f92fee` and negative control
`eb36e18`. Replay the price and work evidence from this directory's parent.

```bash
python3 -B tests/economy.py checks/algebra | cmp - checks/algebra/economy.json
python3 -B tests/support_report.py checks/algebra | cmp - checks/algebra/support-report.json
node tests/cohort.mjs checks/algebra/continuation.json
```

## Linked transition comparison

The [admission](../system/board.json) and [compiler](../system/protocol.mjs)
supply an immutable function of state and event to each of seven images.
The [inventory](../checks/transition/obligations.md) joins eight admissions
to those images. Each checked program covers 11 successful and 44 refused
coordinates and returns refusal outside the domain. The verifier checks
the executable instructions, return, register effects and read coordinates
relative to the imported semantics and loaded image.

The [independent guard](guard.mjs) caught a missing premise during
qualification. A history with the newest record deleted could still
describe a consistent suffix. The guard now obtains the necessary lineage
from the actual control firmware and its receipt. Deleting any one of six
predecessors fails. The [recording](../checks/transition/continuation.json)
retains the ten prior continuation contracts alongside the new one.

### Measured results

The [comparison](../checks/transition/support-report.json) pairs the same
launch slots across reversed orders against `a64908a`. Times are seconds.

| Target and slot | Control first | Candidate first | Control total | Candidate total |
|---|---:|---:|---:|---:|
| ARM64 first | 13.28 | 12.41 | 155.60 | 62.81 |
| ARM64 second | 12.89 | 21.84 | 53.17 | 75.98 |
| Linux first | 4.32 | 4.45 | 17.17 | 18.31 |
| Linux second | 4.88 | 7.06 | 18.57 | 18.27 |

The [guest receipts](../checks/transition/result.json) agree on eight
successive score digests covering 248,320 scores each. Candidate generation
after first output was 0.139 and 0.129 positions per second against
0.049 and 0.174 in the control. Each long run processed 222,972,263
blocks, read 1,646,198,784 bytes and reported 14,526,449,408 mapped bytes.
Mapped accesses and disk reads are separate accounting quantities.
Candidate peak live partition bytes were 153,421,132 in both slots.
This excludes storage outside the partition. The candidate constructed
48 and 2,476 indexed blocks. The control constructed 3,290 and 48.
The [price replay](../checks/transition/economy.json) recorded use of
earlier observations in 723 guest and 150 native decisions in a separate
sequence. Neither the decision counts nor the timings establish acceleration.

The [reconstruction](check_emitted.py) reconciled 165,958 instruction
words from 1,044 transfer shapes across the seven images. Changing the
provider's scalar argument assignment changed only that image's evidence
among the seven. The [residual relation](../checks/transition/antecedents.md)
keeps all 440 physical transition claims open. Each still depends on
application of the result, memory authority, entry and exception authority
and instruction refinement. A read-only ELF segment alone cannot establish
runtime protection against device or processor writes.

The [cross-version test](../checks/transition/transfer.json) resumed 53
positions and advanced 14. The control and candidate produced identical
successor bytes and score digests. The candidate rejected an unrelated
contract without modifying the checkpoint.

The [physical workflow](../checks/transition/physical-flow.json) covers
1,290 logical steps across eleven checkpoints, and the [custody
workflow](../checks/transition/custody-flow.json) covers 18 more.
Console verified each checkpoint. Local replay rejected 3,463 changes
to steps or prerequisites and 884 changes to dependency order.

Neon High challenged whether saved calling conventions, table bytes
and lifted instructions were sufficient evidence. Offline replay is
relative to the recorded projection. Strict verification reopens the
executable. A separate [negative check](test_linked_function.py) changed
the saved argument order, result register, permitted clobbers, domain
bytes, table address and instruction order. The linked reader rejected
all six changes. Allowing an extra clobber could otherwise leave every
numerical output unchanged.

Replay the current image from `bare-metal/context` in the prepared build.
The strict check also needs the launcher and its original volume.

```bash
python3 -B tests/test_completion.py checks/transition
python3 -B tests/test_linked_function.py
node tests/guard.mjs checks/transition --linked
python3 -B tests/economy.py checks/transition | cmp - checks/transition/economy.json
python3 -B tests/support_report.py checks/transition | cmp - checks/transition/support-report.json
python3 -B tests/completion.py checks/transition --image image/kernel.elf \
  --launcher "$packet/prism-board-chat.pyz" --missing "$run/missing.json" --complete
```

## Joined worker comparison

The [control](../checks/transition/result.json) used a dynamic call for each successfully claimed range. The [candidate](../checks/dispatch/result.json) passes a worker's first exclusive range through that call. Later ranges remain under the same typed binding. The shared cursor still assigns work dynamically. No worker reserves a fixed quota.

### Provider measurements

The [economy replay](../checks/dispatch/economy.json) checked 723 decisions using prior placement measurements over nine guest requests. The native run made 150 such decisions after a conversation reset. Each opening balance had to equal the preceding settlement at the same format and traversal coordinate under the same provider scope. Both traces start with empty balances. This evidence covers one provider activation per trace.

### Worker resolution

In each [earlier image](../checks/transition/completion.json), a local path connected an indirect continuation in the worker to another indirect call without a required release-exclusive store. In each [new image](../checks/dispatch/completion.json), the [control check](joined.py) identified two individually required store attempts along every such path. One of these is also mandatory before the first call. Neon High proposed an initial-entry bypass which passes the repeat-only condition. The independent entry test rejects it. The linked interrupt claim filters special IDs before returning to Rust. The verifier still requires evidence of correct interrupt ownership and exclusion across callers. See the [assumptions](../../DERIVATION.md#borrower-resolution).

For the separate pressure trials, the [control observer](../checks/transition/indirect.json) counted 144,132 worker-origin indirect transfers to 13 targets. The [candidate observer](../checks/dispatch/indirect.json) counted 27,126 to 13 targets, an 81.2% reduction across the two trials. The candidate accepted 15,961, 0 and 12,459 worker offers across its three requests. The aggregate difference was 1,294 offers. The independent standalone observation recorded one worker transfer and one acceptance. Worker participation varies between runs. The instrumentation measures call traffic and cannot determine individual claim ownership.

### End-to-end result

All eight [readouts](../checks/dispatch/admission.md) in each long trajectory matched the ordered score digests. Each trajectory still streamed 222,972,263 blocks. The guest borrowed 18,009,530,516 bytes and stitched 130,924 bytes in both versions and both launch orders. The native reference used a single participant and stitched 16,123,708 bytes in each candidate trial, up from 7,819,768 in each control trial.

| Eight outputs | Control first, control | Control first, candidate | Candidate first, control | Candidate first, candidate |
|---|---:|---:|---:|---:|
| Guest first text (s) | 12.29 | 12.57 | 12.17 | 10.34 |
| Guest total (s) | 55.63 | 72.08 | 58.68 | 61.54 |
| Guest following positions/s | 0.162 | 0.118 | 0.150 | 0.137 |
| Native first text (s) | 4.46 | 5.00 | 5.58 | 4.31 |
| Native total (s) | 19.73 | 19.74 | 19.01 | 20.28 |

Guest sustained generation was slower in both trials. Fewer indirect resolutions did not reduce the measured logical block count or peak live guest heap payload. The two orders do not isolate the cause of the timing change.

### Replay

The compiler also emitted an allocation-only GlobalAlloc entry for an observer without output leases. The verifier now checks the required allocation and retirement effects under both allocator interfaces. Neither permits a missing retirement entry for an owned output.

Run from a prepared bare-metal context directory.

```sh
node tests/joined.mjs
python3 -B tests/test_indirect.py
python3 -B tests/indirect.py checks/dispatch
python3 -B tests/economy.py checks/dispatch | cmp - checks/dispatch/economy.json
node tests/observations.mjs checks/dispatch
bash ../check.sh --laws
```

The [strict difference](../checks/dispatch/obligations.md) remains open. The Console workflows verify declared dependencies. They leave unresolved the static target sets, physical authorities and other outstanding semantic obligations.

Neon High's final challenge agreed on the measured dispatch reduction and rejected a completion or speed claim. The [current inventory](../checks/dispatch/obligations.md) has 417 unresolved indirect sites, 89 semantic refinements and 261 source derivations, each one higher than the [control](../checks/transition/obligations.md). An aggregate count can hide a duplicated call compensated by an omission on another job. Successful claims, individual effect ownership and joins still need a correspondence to the linked execution. The current compiler specializes the declared joined region. Publication and the typed adapter remain part of the trusted Rust boundary.

## Physical construction comparison

The [candidate](../checks/construction/result.json) replaces assembly-text emission with direct field construction. The [control](../checks/dispatch/decoder.json) used the same numerical model, worker rule and continuation contract. Both used the same read-only weight volume. The [build](../system/build.sh) retains the LLD object archive and makes construction a prerequisite of sealing the release kernel.

The new [receipt](../checks/construction/construction.json) covers 167,415 instructions in seven independently reconstructed programs. The compiler resolved 341,130 fields through transfer coordinates. Another 375,825 fields, including opcode and mode selectors, remained explicit. These counts describe named variable fields in the imported grammar. The older decimal-token counts measured a different domain.

The vector incidence reader covered 157 instruction sites with 438 ordered register arguments, including 124 destination reads. The lift lacked explicit reaching reads for 52 inputs covering 832 register bytes. Arm ACLE establishes argument incidence for the matched forms. It cannot by itself establish the numerical effects of a user operation. Selecting register aliases preserves argument multiplicity. The negative suite also changed selectors, fixed and variable bit ownership, semantic operands and reduction operations. Altered projections failed before publication.

| Execution | Control first | Candidate second | Candidate first | Control second |
|---|---:|---:|---:|---:|
| Guest first prediction, short trial | 10.54 s | 11.19 s | 10.91 s | 11.17 s |
| Guest eight predictions | 74.15 s | 72.00 s | 80.94 s | 68.20 s |
| Linux eight predictions | 19.80 s | 18.62 s | 23.35 s | 19.12 s |

Guest durations sum the measured prediction intervals and exclude preparation and boot. Linux times use the host's reported elapsed seconds. All eight score vectors in each long trajectory matched by digest, covering 1,986,560 scores per trajectory. Neither order establishes a throughput gain. The [provider history](../checks/construction/economy.json) influenced 723 placement decisions across nine guest requests and 35 across three native requests. These counts depend on timings within the activation. No context was clipped.

A clean rebuild with the [linked checks](../../DERIVATION.md#one-execution-relation-per-linked-image) reconstructs the original objects, emits the candidate again, replays transfer and control evidence, and challenges destructive operand aliases. The strict gate repeats construction before testing the [remaining difference](../checks/construction/obligations.md). Moving the constructor into the build adds 52 named source obligations, including the conservative import closure. No arithmetic or live ownership obligation has been discharged by encoding equivalence.

The [activation and rate table](../checks/construction/admission.md) records the launch order for each host separately. The [independent checkpoint handoff](../checks/construction/transfer.json) reused 53 positions, added 14, retained the earlier extents and refused the incompatible writer. The [workflow](../checks/construction/physical-flow.json) covers 1,305 physical relationships plus a [separate custody workflow](../checks/construction/custody-flow.json) of 18 steps. Every image's constructor evidence depends on both its placement and the checker definitions.

Neon High challenged a register alias that hides an omitted accumulator. The [alias test](test_incidence.py) binds each matched constructor to distinct physical registers to separate the arguments, then exercises every equality partition of its register fields. Three of the 35 substitution cases masked an argument gap when measured by byte coverage alone. The actual provider has 52 unresolved argument roles and 52 physical input gaps at these sites. Neither a covered byte nor the absence of a diagnostic proves numerical equivalence. An encoding partition also cannot establish all architectural legality guards. The trusted input remains an admitted linked program.

The review also compared like launch slots. In the first guest slot the candidate took 80.94 seconds against 74.15 seconds. In the second slot it took 72.00 seconds against 68.20 seconds. Both observations were slower. A single pair per slot does not isolate the cause.

## Direct finite projection

The [platform](../system/board.json) and [provider](../system/decoder.json) passed [independent Console replay](../checks/realization/console-replay.log). The comparison used the [preceding constructor](../checks/construction/result.json) as control. Both binaries saw the same immutable weights. Each longer trial produced matching bytes and ordered digests for eight successive score vectors, covering 1,986,560 scores.

| Observation | Control first, control | Control first, candidate | Candidate first, control | Candidate first, candidate |
|---|---:|---:|---:|---:|
| Guest first prediction, short trial | 7.91 s | 11.17 s | 10.06 s | 12.07 s |
| Guest eight predictions | 54.40 s | 63.25 s | 66.64 s | 71.32 s |
| Native eight predictions | 17.72 s | 18.26 s | 18.17 s | 19.42 s |

The [timing and allocation report](../checks/realization/admission.md) separates startup and inference. Both guest trials processed 222,972,263 blocks and read 1,646,198,784 bytes per trajectory on each version. The new executable was slower in both orders on each host. One observation per slot cannot isolate the cause. This change establishes instruction evidence for the finite projection. It shows no reduction in contraction work.

[Prior prices](../checks/realization/economy.json) contributed to 723 decisions across nine guest requests and 81 across three native requests. The [addressed balances](../checks/realization/balances.json) contain 18 guest and six native changes. Each physical coordinate links directly to the observation that produced its opening balance. The repeat requests created no observations. Learned costs survived conversation reset within each activation. A different clock, team or executable surface changes the subject. These observations do not establish restoration of prices after process exit.

The [checkpoint comparison](../checks/realization/transfer.json) reused 53 positions and evaluated 14 new ones, matching the independently continued score and successor. A [constrained guest](../checks/realization/pressure.log) used 420 MiB of private RAM in addition to a shared model mapping and the volume. The separate [standalone workload](../checks/realization/standalone.json) ran without that model volume. The full-model guest still depends on it.

The [physical graph](../checks/realization/physical-flow.json) contains 1,332 steps with 36 outputs, plus [18 custody steps](../checks/realization/custody-flow.json). The [independent checker](test_completion.py) requires seven static instruction proofs and retains the memory obligations of those same regions. The [difference](../checks/realization/obligations.md) has 8,777 open claims. The [previous one](../checks/construction/obligations.md) had 8,738. The linked inventory changed from 991 to 995 code intervals and from 167,415 to 167,364 instruction words.

Two counterexamples changed the implementation. A symbol in the middle of an output section exposed double counting of the displacement when recovering section-relative relocations. Deriving the base from the output section restored exact code and data agreement. An independent program also reached a single allocation from two separate successful affinity tests. The [authority check](partition.py) traces every direct predecessor back to a zero-result edge. Reversing one condition, redirecting one guard or adding an unproved entry makes the join fail. The proof assumes no indirect entry into the interior. Dynamic target authority remains open.

Neon High challenged the wide-bound branch, symbol coverage, clobber permissions and terminal calls. A separate linked projection with an axis of length 4,097 and refusal value 65,537 exercised the register comparison and multi-instruction constant construction. All valid coordinates and the invalid interval passed. None of the six rebuilt observation images had a weak-only code interval. The imported calling convention permits writes to x18, but the seven functions actually wrote only x0, x8 and x9 among the general registers. The inline partition proof assumes the panic callees before partition entries do not resume. Interrupts, indirect entrants, possible panic returns and live data mutation still require separate authority evidence. The verifier's work accounting covers the current instruction selection, including permitted linker relaxation. A different valid instruction selection requires its own evidence.

## Settling placement costs

The control is [11130a5](https://github.com/afflom/vtensor-harness/commit/11130a5).
The [comparison](../checks/settlement/result.json) includes a repeat of each
launch order. The client clock starts after activation. First and total are
seconds. The rate counts the seven following positions per second.

| Guest pair | First image | Control first text | Candidate first text | Control total | Candidate total | Control rate | Candidate rate |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial | Control | 15.32 | 13.07 | 69.13 | 61.15 | 0.130 | 0.146 |
| Initial | Candidate | 10.46 | 51.82 | 43.20 | 188.47 | 0.214 | 0.051 |
| Confirmation | Control | 16.59 | 21.53 | 78.25 | 87.28 | 0.114 | 0.106 |
| Confirmation | Candidate | 12.69 | 16.94 | 62.11 | 83.86 | 0.142 | 0.105 |

All four pairs matched emitted bytes and the ordered digests of eight
248,320-score readouts per run. Each guest traversed 222,972,263 blocks
and read 1,646,198,784 bytes. The slowest trial spent 126.24 seconds
inside joined row execution. That interval includes waiting. The
measurements cannot isolate its cause. In the [native comparison](../checks/settlement/admission.md)
the candidate took 13.89 and 16.86 seconds against 13.55 and 15.20.
There is no demonstrated speedup.

The [cost graph](../system/algebra.mjs) supplies the counts for pricing
and settling the same work. The [independent workload](cohort.rs) challenges
each subset of available and inherited rates with and without construction.
It covers a zero-capacity grant, invalid settlement, high-word addition
and cumulative counts beyond a single machine word. The old readiness
predicate omitted binding and the old reuse test ignored mixed local and
inherited evidence after local rates became sufficient. A forced direct
execution now contributes a sample without claiming a comparison.
The [guest and native logs](../checks/settlement/economy.json) report
723 and 150 comparisons using prior observations. The revised definition
precludes a direct comparison with the control's reuse counter.

The [balance replay](support-flow.mjs) checks opening and closing amounts
by identity and bounds reuse by the work with eligible observations.
The totals cannot reconstruct the timing of every individual decision.
The [projection test](test_support_projection.mjs) rejects changed laws,
origins, binding digests, code, declared lengths and overlapping readers.
The admission and workload retain separate horizons. Future guaranteed
consumers can justify table creation. Each execution settles only its
own products.

The first instrumented pressure trial failed the observer's lane check.
Its temporary trace was lost on exit. A fresh diagnostic on the same
image recorded zero errors and zero pending transfers on all six lanes.
Another [instrumented trial](../checks/settlement/indirect.json) passed
the unchanged observer and continuation checks. The initial failure is
unexplained. Neither successful run proves universal transfer safety.
The [strict check](../checks/settlement/obligations.md) remains open.

To reproduce the guest confirmation, use the two prepared launchers
and the same shared fixture. Set the request length from the recorded
score vector count and RAM from the private grant in MiB. Run
`tests/continuation.py` in both orders, using `--reverse` for the
candidate-first pair. Extract the public events with `tests/receipts.py`
and `--stream` into a fresh directory under `replicas`, with both
`stream` and `stream-reverse` present. The [qualification reader](qualification.py)
requires each pair to retain the same firmware identities, observations,
ordered scores, output bytes and block counts.

Neon challenged the scope of the placement ledger. In a long guest run,
format 13 covered 20,303,872 blocks while the placement ledger covered
4,411,392. The ordered terminal reducer is a separate consumer. Its
1,986,560 scores each use 2,048 channels in blocks of 256, accounting
for all 15,892,480 remaining blocks. The [independent reader](test_support_projection.mjs)
derives the vocabulary binding and group geometry from the model. It
reconciled 18 guest requests, including the confirmation runs, and rejected
one additional block. Readout time remains outside the placement quote.

A consumed Rust value prevents the same plan from being passed twice
through the normal call path. It does not prove that a caller cannot
discard a plan or pass it to another store. The synchronous binding
relies on provider ownership and stable worker and clock grants within a
request. These premises still need linked authority evidence. The model
also does not independently prove that a worker grant predicts the
concurrency achieved by every run.

## Replaying proof families on the settlement image

This verification checkpoint keeps the firmware, workload and timing
records from `9057ed6`. Its [physical workflow](../checks/settlement/physical-flow.json)
binds 1,343 steps and 38 outputs, including an application of the numerical
certificate and one linked projection for each of seven executable images.
The [custody workflow](../checks/settlement/custody-flow.json) binds 18 more
steps. The local replay rejected 3,818 substitutions or dependency
omissions and 1,133 adjacent transpositions.

The [arithmetic receipt](../checks/settlement/arithmetic.json) distinguishes
theorems about admitted lists from their application to actual reads.
Three carrier plans share two reduction terms. The generator instantiates
four theorems per term. The independent reader reconstructs the index
incidence, limits and term from the admitted model and checks the theorem
types for absolute contributions and ordered prefixes in Lean. Each plan
gets its own application of each of these two results. The physical
binding must still establish the operands, subtotal widths, actual order
and machine effects. The signed integer theorem does not cover floating
point rounding.

The original [difference](../checks/settlement/antecedents.md) still
contains 8,777 open claims. The six admitted mathematical results do not
discharge any of those machine applications. Adding three machine operand
requirements gives 8,780 open claims. The arithmetic receipt binds the
base difference, the newly established and introduced coordinates, the
remaining dependency edges of the affected family and the extended
difference digest.

The [linked replay](linked_proofs.py) re-decodes the final words with
LLVM, checks the ordered instruction intervals against the region digests
and reconstructs the direct transfers. The [receipt](../checks/settlement/linked-proofs.json)
identifies the primary and secondary launches in each image. It records
82 direct calls to the finite relation. Under ordinary execution from the
reported local block boundary, the event is constant at all 82 sites.
The incoming state is constant at 19 sites and unresolved at 63. A null
input denotes unknown. For every possible numerical reply the checker
evaluates the instructions from the normal return through the first
conditional branch. All valid replies take one edge and the refusal
sentinel takes the other. The two edges can subsequently join. This
establishes neither a correct successor write nor a side-effect-free
refusal. The 440 physical transitions still require dynamic caller,
authority and commitment evidence.

For the 159 vector sites covered by the imported selector relation, the
checker joins LLVM operands, ACLE ordered roles and SLEIGH physical
register locations. It separates roles before testing all 35 alias
partitions. The resulting input views include 442 reads. In particular,
52 destructive calls require 832 bytes of prior destination values that
the raw lift omitted. The raw deficits are preserved in the construction
record. The dependency projection does not change p-code or prove the
intrinsic's numerical result, upper-register effects or legality at
execution. Instructions outside the selected domain remain subject to
their existing obligations.

Run `bash bare-metal/check.sh --laws` from the repository root for the
offline checks. The strict command also needs the local launcher and
the linked toolchain. From the root use
`bash bare-metal/check.sh --complete /absolute/path/to/prism-board-chat.pyz`.
A nonempty difference still gives a failing exit status. The linked
phase retains compressed diagnostics under
`bare-metal/context/.local/qualification/`. Repeated identical files
share storage. During candidate comparison the observer preserves
the original site maps, profiles and failure traceback there on error.
A failure test injected an unsettled lane and checked that unrelated
session data and symlinks were excluded. Both newly instrumented guest
runs replayed successfully. The earlier unsettled lane remains unexplained.

## Automating the residual proof program

The settlement constructor still determines the full inventory. Its
[linked replay](completion.py) reconstructs the executable, judgments,
hypotheses and original premise edges. The [numerical checker](arithmetic_proof.py)
regenerates the same relation and compares the live agenda, including
ordered applications. It specializes the admitted arithmetic theorems
at every carrier and adds the physical operand premises. An independent
check binds those applications back to the theorem interfaces.

[Prism](../../../prism/obligations/resolution.mjs) compiles that entire
residual relation in one pass. This generalizes the Desktop typed
conjunction compiler and ranked closure theorem. Every leaf without
evidence becomes a free variable. Every rule becomes an ordered proof
term and a set of required variables. Multiple terms can use the same
set. Only the support is commutative. A circular dependency without an
independent derivation has no finite rank and remains outstanding.

[ProofClosure.lean](ProofClosure.lean) proves that granting any subset of
the free variables on a fixed graph yields exactly the derivable terms.
[Replay](proof_plan.py) checks the premises of the theorem for each
occurrence and reconstructs the exact difference. The theorem assumes
sound input rules and facts. It provides no machine authority. The
bare-metal entry point takes its facts from independent kernel replay.
A changed constructor seal or changed application requires recompilation.
Within a program, changing evidence invalidates the dependent proof
terms. The final difference and program digest still cover the whole graph.

The [settlement receipt](../checks/settlement/arithmetic.json) covers
8,786 judgments. The three checked inputs and three derived mathematical
facts leave 4,882 unproved inputs and 3,898 dependent conclusions.
Those conclusions share 736 exact prerequisite sets. The compiler
lowered 8,295 conjunction uses to 4,431 gates. Entry and exception
authority occurs in the support of 3,731 conclusions, often alongside
other requirements. Solving that family alone would not settle all
3,731 conclusions.

The offline laws command generates the program in its temporary proof
directory, checks its receipt, [withdraws and restores](test-specialization.mjs)
each checked input and compares the changed terms with an independent
walk of the original edges. For this image, each withdrawal changed four
terms and raised the difference from 8,780 to 8,782. Reinstatement
recovered the exact prior program. An unchanged evidence set regenerated
zero terms. These are proof operations, not inference timings.

For a local inspection, run the following from `bare-metal/context` with
the normal qualification dependencies prepared. The export is generated
evidence for inspection. Qualification never accepts it as authority.

```sh
work=$(mktemp -d)
python3 -B tests/arithmetic_proof.py checks/traces --export "$work/plan.json" > "$work/receipt.json"
cmp "$work/receipt.json" checks/traces/arithmetic.json
node tests/test-specialization.mjs "$work/plan.json"
```

The export indexes each exact claim by `keys`. Ordered input indices
are in `rows[i].deps`. For a ranked claim, its outstanding leaf indices
are `plan.supports[plan.references[i]]`. An empty set is established.
A null reference has no finite derivation. The strict command still
requires both the original and extended differences to be empty.

## Register transfer qualification

The [candidate](../checks/transfers/obligations.md) compiled all 14,909
constructor judgments through the shared [Prism proof compiler](../../../prism/obligations/resolution.mjs).
The [independent checker](proof_plan.py) reconstructed the fixed point from
221 direct facts before publication. The program represented 19,860
conjunction uses with 12,923 gates. These figures measure proof work.

Across seven images the [register rule](register_laws.py) checked 76
instructions in 26 regions, including 16 instructions in five regions of
the full provider. The [falsification tests](test_register_laws.py) change
source and destination registers, relative targets, ordered effects and
outgoing equations. An isolated correct assignment cannot certify an
incorrect composed successor. The verifier checks the generated Lean terms
with the pinned toolchain during construction and again during replay.

The control had seven finite functions with instruction refinements. The
candidate retains those seven and establishes 26 more local refinements.
The three additional source derivations cover the proof compiler interface,
kernel runner and register generator. The constructor leaves 8,754 open.
The [extended proof program](../checks/transfers/arithmetic.json) retains
three more machine-input obligations, leaving 8,757 open. Neither comparison
permits transferring proofs solely on matching family counts. The
[dependency report](../checks/transfers/antecedents.md) retains the separate
authority and application premises for all 440 physical transitions.

Each [long run](../checks/transfers/result.json) matched eight successive
score vectors by digest and the emitted bytes. The guest read 1,646,198,784
bytes and streamed 222,972,263 blocks in each run. Guest totals sum the
first and following response times. Native totals come from the
[initial](../checks/transfers/host.log) and [reversed](../checks/transfers/cpu-reverse/host.log)
host comparisons.

| Target and order | Control seconds | Candidate seconds |
|---|---:|---:|
| QEMU, control first | 66.05 | 76.33 |
| QEMU, candidate first | 90.24 | 101.23 |
| Native, candidate first | 22.71 | 23.91 |
| Native, control first | 21.43 | 22.06 |

The candidate was slower in both orders on both targets. The comparisons
do not isolate a cause. The additional instruction proofs run during
construction and qualification. They grant no speed or settlement credit.

The [physical workflow](../checks/transfers/physical-flow.json) binds
1,351 relationships and 39 outputs across eleven Console checkpoints.
The [custody workflow](../checks/transfers/custody-flow.json) adds 18 steps.
All checkpoints passed issuer verification. Independent replay rejected
3,849 substitutions or omissions and 1,148 adjacent transpositions.
The [pressure runs](../checks/transfers/lease) agreed on fresh, repeated
and divergent predictions at 420 MiB of private RAM plus the read-only
mapping and checkpoint volume. Every exact repeat recorded zero reads and
zero newly verified bytes. This is a QEMU result.

### What the register claim establishes

The proved relationship is local to a linked entry and its exact word
sequence. The Lean comparison covers the register state through the final
transfer. It compares two interpretations and checks the outgoing affine
facts. It does not establish that the caller requested the right function.
For example, a different immediate defines a different update even if
both decoders agree on that replacement. The original word binding must
still match. SLEIGH flag temporaries are excluded from the architectural
ports. The checker rejects any use of those temporaries as an operand in
an admitted equation. This leaves the imported semantics and decoder
bindings in the trusted base.

Direct interior targets exclude an interval. An indirect target remains
a separate obligation. Three of the admitted intervals compute arguments
from the stack pointer. Preserving the value of that pointer does not
authorize the destination to dereference those arguments. The constructor
retains all seven entry and exception obligations, all 918 memory
authorities, and all 995 resource and settlement claims. The established
total includes implications whose hypotheses still have to be met at a
use site. The concrete plan is checked by executable replay. Lean checks
the register equations and the general specialization theorem separately.

The automated successor challenge keeps the lifted machine updates intact
and changes one conclusion or operand after the word checks. On this
candidate it accepted the 26 original intervals and rejected 20 changed
branch targets, six invalid return frames, two changed W-register
immediates and one changed ADRP page. The last case exercises page
addressing at the linked PC. A failed kernel invocation cannot satisfy a
negative test unless Lean reports an unsolved goal for the false equation.

## Ordered trace qualification

The [candidate](../checks/traces/obligations.md) shares the Desktop trace
equations and composition theorem. The constructor and an independent
uncached instruction replay agreed on 155,731 of 167,820 instructions
within the supported semantics. The 296 equations cover 551 complete
intervals, including the 33 covered by earlier rules. The other 444
intervals retain their exact missing shape sets. The six local settlements
are all in observation images. The full provider still needs its resource
proofs. The comparison checks successful-step translations. It does not
prove the lifter equivalent to a physical processor.

The [linked projection](../checks/traces/linked-proofs.json) follows 82
ordinary returns. For every accepted reply, 38 sites have a corresponding
store in the verified prefix. In 31 of these the computed destination and
width also match the state read. Seven sites pass the result to the next
finite invocation. Every refusal prefix reached another call without an
explicit store. These are conditional properties with the initial read-only
mapping preserved. They do not establish what the next invocation can
modify or which state a caller owns.

The [exact prerequisite sets](../checks/traces/antecedents.md) separate
seven entry and exception contracts, seven backing lifetimes and 82 state
continuity claims. Under those hypothetical premises the original rules
derive 787 further conclusions, including 440 physical transitions.
Qualification assigns no proof credit for this calculation. The
[extended program](../checks/traces/arithmetic.json) has 8,328 open
claims, including 4,416 unresolved inputs.

The [guest trials](../checks/traces/result.json) matched all eight ordered
readout digests and the emitted bytes across 1,986,560 scores per run.
The [native trials](../checks/traces/host.log) and
[reverse trials](../checks/traces/cpu-reverse/host.log) also agreed.
Elapsed seconds include the first readout.

| Target and launch order | Control | Candidate |
|---|---:|---:|
| QEMU, control first | 87.83 | 80.72 |
| QEMU, candidate first | 227.16 | 191.08 |
| Native, candidate first | 16.91 | 17.53 |
| Native, control first | 19.29 | 26.35 |

The guest timings varied substantially and native execution took longer
in both orders. These runs establish numerical agreement for the recorded
workload. They do not establish faster inference.

### Provider authority

The [image owner](provider_authority.py) binds the verified executable,
processor, mappings, launch coordinates, control graph, stack reserve and
calling convention. It lends immutable instruction and data views, rejects
access outside the initialized span and refuses settlement while any view
is live. Independent readers can share the same bytes. A cancelled reader
releases its own view. This owner governs the verifier’s actual reads.
Guest permissions, DMA exclusion and exception behavior remain open.

Across seven images the owner supplied 995 instruction views covering
671,280 bytes. A separate projection reconstructed the grant counts from
each linked interval, finite table and caller path. It exposed six
previously omitted setup reads on the full provider. Sharing the setup
across the result domain reduced those six reads to one. Total immutable
data reads on the provider changed from 87 to 82, or 306 to 226 bytes.
These are verification costs, separate from model transportation.

The [authority projection](provider-authority.mjs) replays the same
Prism proof program against the settled owners and the exact caller
coordinates. It independently reconstructs the owner identity and
read volumes, and checks the consequence set by forward propagation.
The [receipt](../checks/traces/authority.json) records all outstanding
application dependencies. Neither an owner digest nor the hypothetical
consequence set supplies an execution grant.

The [physical workflow](../checks/traces/physical-flow.json) verified
1,385 relationships and 40 outputs. The [custody workflow](../checks/traces/custody-flow.json)
verified 18 steps. Local challenges rejected 4,028 substitutions and
omissions and 1,259 adjacent dependency transpositions.

Review raised two scope questions. A segment's file size cannot establish
separation of uninitialized storage from the stack. The existing
[section check](effects.py) reconstructs the complete physical extents.
Extending the preceding section one byte into the stack was rejected for
each image. All six settled frames are one-instruction returns. Their
local effect has no resource demand under the successful-step semantics.
They grant no return destination or physical right to enter, run through
an exception or access a device. The equation generator and composition
adapter remain trusted parts of this check.
