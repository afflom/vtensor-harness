# Choosing a continuation from measured work

In a [three-process Qwen comparison](frontier.json), the final process chose a saved state for this public dialogue. The last two output tokens came from decoder predictions. The [checkpoint vocabulary](frontier-text.json) decoded them to a space and the digit 5.

```text
User: 2+2?
Assistant: 4
User: +1?
Assistant: 5
```

The first process evaluated 13 prefix positions and retained the state. It then processed eight new positions and fed its greedy prediction back once. The second process restored the same prefix and processed the same new input. The third started with both measured options. It opened no prefix input iterator, restored the root and used its own predictions. Each process matched the native evaluation of the whole input at the suffix and continuation boundaries, including all 496,640 binary32 scores. The original process also checked all 248,320 prefix scores. All three produced the same causal keys. Equality of the last two tokens alone would be insufficient.

| Measured operation | Recompute calibration | Restore calibration | Fresh decision |
| --- | ---: | ---: | ---: |
| Provider preparation | 0.497 s | 0.520 s | 0.569 s |
| Establish prefix | 32.419 s | 0.677 s | 0.853 s |
| Process follow-up | 16.627 s | 20.688 s | 22.685 s |
| Evaluate prediction | 2.037 s | 2.498 s | 2.560 s |
| Scheduled time after preparation | 51.083 s | 23.863 s | 26.098 s |
| Prefix projection products | 18,803 | 0 | 0 |
| Follow-up checkpoint bytes | 504,706,176 | 3,378,924,288 | 3,378,924,288 |
| Total scheduled transport bytes | 4,493,830,272 | 3,544,483,048 | 3,544,483,048 |
| Peak pool charge in bytes | 4,308,694,419 | 3,475,014,823 | 3,475,014,823 |

Writing the state in the first process took an additional 1.221 seconds. The choice concerns an already persisted root. All three processes had separate preparation costs, including 11,006,784 checkpoint bytes each. The selected process read and verified 684 state extents totaling 66,529,768 bytes. Its restoration included 460 ms of verification and 171 ms of reading. These sub-timers are already included in elapsed time. The new suffix and continuation still cost 11,583 and 1,475 projection products respectively.

The scheduled times exclude process startup, common provider preparation, saving the original root, observer checks after each call and final cleanup. Transport measures delivery by the readers. The operating system can serve these bytes from memory. Pool occupancy excludes process overhead and the separately reserved provider workspace. The experiment measures one raw dialogue on local WebAssembly with authorized comparison inputs. It cannot establish a general speedup, full-context support, UI completion, service persistence or an end-of-generation condition. The selected run and restore calibration used the same physical strategy. Their difference illustrates timing variation.

## Contract

An inference cursor exposes a pricing identity derived from the graph binding, provider implementation, authority and verification mode. A measurement also binds the requested causal key, caller-disclosed demand, origin and dependency schedule. A stored origin binds the authorized scope and root separately. Changing the provider requires a new price. It leaves numerical state eligible for [independent admission](coverage.md).

Use [frontierRecord](../src/prism/frontier.mjs) to record a measured execution. Supply the provider's task graph, resource availability and reservations. The serial helper derives edges from observation order and reserves the observed peak over that serial run. The existing Prism join evaluates other schedules with overlapping resources. The caller should include relevant host conditions, placement, future dependencies and scope in the demand identity and admit only representative measurements. The trial uses a single host, a fresh process per route and the exact disclosed suffix. Its parent trusts only the two measurements it commissioned. The records do not establish an unconditional price for unrelated prompts.

Call `cursor.recover({key, demand}, choices, trust)` on a fresh stream with independently pinned measurement digests. A prefill choice supplies a lazy inputs iterable and a measurement. A restore choice supplies a store lease, address and measurement. The caller retains control over which records are trusted. Store authorization is rechecked separately. The least scheduled duration among authorized feasible offers wins, with peak bytes resolving equal durations. A failed integrity or lineage check closes the stream. The resolver never retries a losing route. The resulting receipt and estimate are returned with the restored or computed prefix. Continue with ordinary cursor operations. The originating caller is responsible for submitting the disclosed suffix. The measurement is an estimate, never a grant for future requests.

The [tests](../test/decoder-admission.test.mjs) also cover a cheaper recomputation after pricing the suffix, over-capacity plans, authority withdrawal, unavailable measurements, changed scope and tampered data. [Report checks](../test/frontier.test.mjs) independently reconstruct the ranking, compare OpenTelemetry attributes to measured phases and check the causal records.

## Reproduce

Use the pinned Node dependencies, prepared native and provider libraries, authenticated checkpoint and wllama build. The reference script also runs its independent inference comparison.

```sh
set -eu
work=$(mktemp -d)
mkdir "$work/prompts"
printf 'User: 2+2?\nAssistant: 4\n' > "$work/prefix"
cat "$work/prefix" > "$work/full"
printf 'User: +1?\nAssistant:' >> "$work/full"
bash tools/check-inference.sh "$WLLAMA_BUILD" "$work/prompts" "$work/prefix" "$work/full"
prefix=$(sha256sum < "$work/prefix")
full=$(sha256sum < "$work/full")
node tools/frontier-trial.mjs "$WLLAMA_BUILD" "$work/prompts/${prefix%% *}" "$work/prompts/${full%% *}" > "$work/observed.json"
ggml=.local/build/native
lib=$(realpath "$ggml/build/bin")
g++ -std=c++20 -O2 -I"$ggml/llama.cpp/ggml/include" -I"$ggml/llama.cpp/include" tools/frontier-text.cpp -Wl,--no-as-needed -L"$lib" -Wl,-rpath,"$lib" -lllama -lggml -lggml-base -o "$work/decode"
node tools/frontier-transcript.mjs "$work/decode" "$work/observed.json"
node --test test/frontier.test.mjs test/decoder-admission.test.mjs
```
