# Verifying addressed decoder operands on demand

The [decoder importer](../tools/import-trunk.mjs) now requires independently addressed proofs for dense operands, lookup tables and headers. Startup reads the header spans and the proof index. Each physical operand read verifies the missing leaves of the requested span. Neither a previous process's file stamp nor a matching model name grants access.

## Derivation and trust

The [offline compiler](../tools/compile-fixed.mjs) reproduces the admitted tensor layout and enumerates the exact complement of the routed expert ranges. It partitions each span at tensor boundaries and then uses the existing verifier's transfer width. A final short leaf stops at its own operand boundary. The same bytes enter the original shard complement verifier and the new leaf verifier. The compiler checks every original complement digest before emitting the three index artifacts. An independent second build reproduced all three files byte for byte.

The [partition](fixed.json) binds the checkpoint root, original expert catalog, physical widths, group sizes and binary digest ledger. The [release pin](fixed-root.json) binds the partition. The ledger has 82,686 entries in 2,645,952 bytes. It contains no model coefficients. The release process must bind these artifacts independently of user-supplied storage. The index cannot authenticate itself. This candidate still needs new release evidence.

The [shared reader](../src/prism/checkpoint.mjs) verifies the index before binding any payload and checks that each requested tensor occupies its complete declared segment. It transfers a contiguous demand directly into the destination. Only unseen partial edges require adjacent reads. A failed proof clears the destination and revokes the lease. Corruption in a never-demanded region is detected upon demand. The original aggregate-only contract remains available for independent evidence and tests. The decoder importer refuses missing or damaged indexes.

Within one immutable lease, later accesses reuse verification across bindings. The reader accounts for index payload, flags, scratch, header and evidence reads separately. Availability checks include temporary coexistence of the source ledger and private copy. JavaScript metadata, process overhead and OS page caching are outside those byte counters. A lease ending retires its evidence. A new provider rechecks consumed bytes.

## Fresh input results

The [isolated comparison](fixed-comparison.json) used the six native tokens of `const isOdd = n =>`. Four independent processes each evaluated the complete main Qwen graph, compared 248,320 binary32 logits with the native oracle, fed back the selected token and compared another 248,320 logits. The driver checked identical tokens, scores, causal keys, product counts, operand demand, graph, numerical runtime and executable provider. Each process began with no live graph or prepared operand state. The OS file cache was shared.

| Process | Proof layout | Elapsed | Prompt evaluation | Continuation |
| ---: | --- | ---: | ---: | ---: |
| 1 | Aggregate | 28.700 s | 17.039 s | 2.919 s |
| 2 | Indexed | 21.215 s | 16.988 s | 3.041 s |
| 3 | Indexed | 21.407 s | 17.613 s | 2.620 s |
| 4 | Aggregate | 24.075 s | 14.629 s | 2.777 s |

Elapsed time includes process launch, checkpoint opening, graph binding, inference, score checks, result serialization and shutdown. The mean declined from 26.387 to 21.311 seconds in this small trial. The two groups spent similar time performing numerical work. The principal improvement came from admission. No visible chat response or sustained generation rate was measured.

| Reader volume per process | Aggregate | Indexed |
| --- | ---: | ---: |
| Model reads during admission | 5,104,676,160 | 11,006,784 |
| Additional binary digest ledger | 0 | 2,645,952 |
| Requested model bytes after admission | 3,299,808,480 | 3,299,808,480 |
| Unrequested bytes needed to authenticate partial edges | 0 | 7,180,704 |
| Total model and binary ledger reads | 8,404,484,640 | 3,320,641,920 |

Totals exclude JSON metadata, reference files and operating system page traffic. The [two-stream observation](fixed-fresh.json) also measured zero additional model reads on the second stream with zero result hits. Its prompt and continuation still consumed 11.600 seconds. OpenTelemetry reports admission, verification, extra edge reads and installed bytes separately.

## Restart

The [new restart observation](fixed-trial.json) uses the same saved prefix, three new input tokens and independent native references as the [earlier experiment](resume.md). The restored process switched from the direct to the factored executable. It evaluated zero prefix products and used zero model reads during restoration. Both resumed score arrays, tokens, causal keys and product counts matched the control. The restored process spent 0.493 s on preparation, 0.672 s on state restoration, 8.315 s on new input and 2.567 s on continuation. The corresponding sum declined from 16.678 s to 12.047 s. The new input itself took longer in this observation.

These results cover the shared comparison runtime on Linux. The current API binary and GitHub Pages chat have separate delivery paths. This experiment does not establish deployed latency, browser memory bounds, embedded throughput or full-context behavior.

## Reproduce

Use the prepared operands and native libraries described in [the contraction workflow](factors.md). Set PARENT to a clean checkout of commit 0f9a7381ea7a63140b174c10631aa044a82baf75 with the same dependencies. The indexed comparison uses the numerical runtime from efb31ca28639a4e373c88209f4f244260afe27a2. Reproduce it in a separate copy so the current runtime cannot accidentally enter a historical comparison. Set INDEXED to the path of a clean copy of that revision with the same dependencies and the prepared native reference libraries under .local/build. Use absolute paths. From the candidate tree run

```sh
work=$(mktemp -d)
mkdir "$work/prompts" "$work/index"
node tools/compile-fixed.mjs "$WLLAMA_BUILD" "$work/index"
for file in fixed-root.json fixed.json fixed.bin
do
  cmp "prism/$file" "$work/index/$file"
done
printf 'const isOdd = n =>' > "$work/question"
(cd "$INDEXED" && bash tools/check-inference.sh "$WLLAMA_BUILD" "$work/prompts" "$work/question" "$work/question")
id=$(sha256sum < "$work/question")
for file in tools/import-trunk.mjs src/prism/context.mjs src/prism/gguf.mjs src/prism/gguf-model.mjs
do
  cp "$file" "$INDEXED/$file"
done
(cd "$INDEXED" && node tools/compare-index.mjs "$WLLAMA_BUILD" "$work/prompts/${id%% *}" "$PARENT") > "$work/comparison.json"
node --test test/fixed.test.mjs test/fixed-trial.test.mjs test/checkpoint-demand.test.mjs
```

Run the [restart commands](resume.md) from this tree to repeat the indexed cross-process check. The older observations remain comparison controls.
