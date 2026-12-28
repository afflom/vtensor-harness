# Resuming a decoder with a different executable

The [measured restart](resume-trial.json) spans two isolated Node processes. It uses a public raw completion fixture, the complete Qwen main decoder, two different SIMD guests, and an independent native reference. This is a numerical comparison. It does not grant either process access to a private conversation or the service's chat slots.

The first process prefilled the seven tokens of `def square(x):\n    return`, saved the frontier, evaluated the three tokens of ` abs(x)`, and fed back its greedy prediction. After exit, the second process received the trusted root and the suffix. Both processes checked their suffix and continuation logits against the native evaluation of the full input. The first new token differs from the prefix prediction. All 496,640 binary32 values matched per process at these two boundaries. Both causal successor keys and greedy predictions also matched.

| Phase | Direct guest | New process with factored guest |
| --- | ---: | ---: |
| Checkpoint, graph and guest preparation | 6.532 s | 6.412 s |
| Evaluate or restore the prefix | 18.298 s | 0.649 s |
| Prefix projection products | 10,139 | 0 |
| Evaluate three new input tokens | 7.281 s | 6.915 s |
| Evaluate the predicted token | 2.628 s | 2.702 s |

Writing the checkpoint took an additional 0.891 s. The new process read and verified 394 immutable extents totaling 66,366,533 bytes. Restoration itself made zero model reads. Preparation still transported 5,104,676,160 model bytes in each process. The restarted suffix transported 2,516,517,600 bytes compared with 244,976,736 in the original process. This is one observation with different guests and different working sets. It does not establish a speed ranking, browser latency or time to visible text.

## Resolving a frontier

The [inference cursor](../src/prism/inference.mjs) accepts a trusted causal key and competing quotes through `cursor.resolve(key, quotes)`. Each quote supplies its dependency and resource schedule. Use `{kind:'restore', address, store, schedule}` for a separately authorized physical root. A new stream may also quote `{kind:'prefill', inputs, schedule}` for an entire prefix. Inputs can be lazy. An active stream can quote `{kind:'live', schedule}` for its current frontier. Either may quote `{kind:'advance', input, schedule}` for one transition. Every quote must target the requested key.

The planner checks authority and physical capacity, then minimizes scheduled completion time. It consumes only the selected alternative. A failed integrity check or unexpected causal key closes the stream. Successful restoration keeps the consumption grant attached to successors. A change of physical representation does not establish numerical equivalence. The decoder binding and the separate authority for the root must still hold.

The [planner tests](../test/decoder-admission.test.mjs) supply explicit schedules. The restart trial forces each measured path with the comparison executor and does not fit a cost model to its own results. Production pricing would need representative observations for the actual host, demand and competing claims.

## Physical observations

The [operand observer](../src/prism/operand-residency.mjs) obtains a fresh byte view of each input weight range immediately before contraction. It derives the size from the guest codec and the requested rows. The [Linux probe](../tools/operand-pages.cpp) calls mincore without reading the contents and clips page counts to the exact extent. The reference for the second run is the original checkpoint. The probe reports no missing projection bytes in either process. The Linux check saw 15,977 calls in the first process and 5,838 in the second. Their cumulative observation times were approximately 90 and 36 ms.

Demand bytes count repeated visits. This measurement does not cover activation, attention, verification or runtime pages. A snapshot cannot guarantee continued residency, identify the source of an earlier process fault or prove that no I/O occurred before use. The trial carries separate per-step observations, checkpoint reader counters and process faults into OpenTelemetry. The normal inference cursor needs no Linux probe.

## Reproduce

Prepare the native reference and both guests as described in [the contraction comparison](factors.md). Set NODE_INCLUDE to the directory containing node_api.h. Run on Linux with a private temporary directory.

```sh
work=$(mktemp -d)
mkdir "$work/prompts"
printf 'def square(x):\n    return' > "$work/prefix"
cat "$work/prefix" > "$work/full"
printf ' abs(x)' >> "$work/full"
bash tools/check-inference.sh "$WLLAMA_BUILD" "$work/prompts" "$work/prefix" "$work/full"
g++ -std=c++20 -shared -fPIC -O2 -I"$NODE_INCLUDE" tools/operand-pages.cpp -o "$work/pages.node"
prefix=$(sha256sum < "$work/prefix")
full=$(sha256sum < "$work/full")
node tools/resume-trial.mjs "$WLLAMA_BUILD" "$work/pages.node" "$work/prompts/${full%% *}" "$work/prompts/${prefix%% *}" > "$work/result.json"
node --test test/resume.test.mjs test/decoder-admission.test.mjs
```

The driver checks complete nonempty token prefixes and suffixes. It rejects tokenization changes at the split. The recorded artifact contains the public token IDs and measurements. Temporary state is removed after the trial.
