# Indexed K-block projection comparison

Run `npm run --silent compare > comparison.json` inside the extracted decoder with the local Qwen checkpoint installed. This uses the same verified GGUF header reader as the portable CLI. Allow time for four launches. The command compares a fixed six-position input and one greedy continuation, with each program starting in a fresh process. A third process uses the cheaper admitted schedule and writes the prompt successor to a private temporary directory. A fourth process restores the successor under the other implementation, computes the next position and checks the results. The directory is removed on exit.

## What changed

[The layout declarations](../src/prism/grouped-layout.mjs) express each K block as a relation between logical coordinates and physical bit fields. Compilation rejects overlaps, gaps, invalid scale assembly, incompatible vector stripes and permutations inconsistent with the registered format. The plan address binds the resolved coordinates and reduction law. The [code generator](../tools/derive-grouped.mjs) emits one binding for each physical vector span and each scale or minimum. The ordered coefficient and packed packet consumers share those views, preserving their distinct numerical reductions.

The comparison uses `dist/compiled-graph.wasm` as control and `dist/grouped-graph.wasm` as candidate. The text CLI and browser module continue to use the control. The comparison includes the new guest and exercises real weights. It does not update the native server or Pages chat.

## Measurements on the release host

| Calibration order | Control prompt | Generated prompt | Control next position | Generated next position |
| --- | ---: | ---: | ---: | ---: |
| [Control first](grouped-prompt.json) | 26.08 s | 15.11 s | 3.00 s | 2.26 s |
| [Generated first](grouped-reverse.json) | 17.69 s | 16.66 s | 3.06 s | 2.70 s |

Each prompt used 8,695 products and 3,176,982,144 bytes of operand transport. Process isolation clears the execution pool. It does not clear the operating system file cache. Two runs on one short input cannot establish a general latency improvement. The times above cover the indicated computation, excluding opening, setup and independent checks. These are raw decoder timings.

In the first trial the new guest saved the successor. The control restored 66,341,945 bytes in 0.787 s with zero products and zero model operand reads. Its next position took 5.55 s and required 2,251,817,472 bytes of operand transport. Numerical state survives the process boundary. The executable weight pool still starts empty.

In the JSON, `prices` gives each observed schedule. `selected` records execution under the capacity and measured cost decision. `resumed` covers restoration and the next position. Compare `events[].micros`, `products`, `transportBytes`, `stateBytes` and `scores`. The command recomputes scores and checks them against the native comparison digests. No cached score feeds inference.

## Numerical evidence

* [Layer comparisons](grouped-layers.json) cover five positions in a Qwen recurrent layer and five in a Muse attention layer. [The Qwen trace](grouped-trunk.json) covers 800 intermediate tensors and 1,241,600 scores across five positions.
* [Projection measurements](grouped-costs.json) compare both accumulation domains against prior observers. Summed K-format projection times were 73.06 ms versus 61.16 ms for packets and 274.90 ms versus 250.44 ms for ordered coefficients. These are individual operation timings from one run.
* [The tests](../test/grouped.test.mjs) independently vary each code and factor bit, probe each logical coordinate, and compare ordered values with the scalar module and packets with the control. Run `bash tools/check-contractions.sh` with the Rust targets installed for native tests and compile checks for WASM SIMD128 and Thumb. The Thumb build is a compile check only.
* Rebuild with `VTENSOR_SRC=/path/to/vTensor bash tools/build-encoded-graph.sh "$BUILD" grouped`. The reference authoring run uses `PRISM_COMPARISON=grouped bash tools/check-orientation.sh "$WLLAMA" "$OPERANDS" "$PLUGIN" "$TRACE" "$EMPTY" "$PROMPT"` with the prepared native comparison inputs. These private inputs are unnecessary for the packaged comparison.
