# Live causal state and executable weights

The [completion stream](../src/prism/completion.mjs) can keep its current hidden successor across requests. A session owns a cursor, an ordered token digest and the last decision. The model provider owns the independently verified weight representations. A saved state belongs to its own authorized store. None of those lifetimes requires a copy of the conversation transcript in the session.

The [CLI comparison](../tools/dialogue-cli.mjs) sends the second input after receiving the first complete answer. With the dependencies and checkpoint installed, run

```sh
npm run --silent complete -- --session --line
```

Send one JSON string per line. The first input in the trial was

```json
"def cube(x):\n    return"
```

Collect the emitted `text` fragments until `finish` is true. Each new input must include the complete history that has already entered the decoder. With the measured answer, the next input was

```json
"def cube(x):\n    return x*x*x\n\ndef square(x):\n    return"
```

The second answer was ` x*x` followed by two newlines. In a separate interactive Node process the [CLI test](../tools/dialogue-cli.mjs) measured 20.479 s to first text and 28.455 s to complete the first answer, including startup. It waited to send the next input until the first had finished. The second answer began at 18.136 s and finished at 22.857 s. Both answers matched the native bytes. The optional line contract stops after a complete token containing a newline. Without that flag, generation waits for a model termination token. Input is literal code. The [host-neutral stream](../src/prism/dialogue.mjs) accepts asynchronous requests and yields one record per decision. Its consumer controls when the next decision can run. Each session occupies a separate causal cursor. End the stream or close the session to relinquish it.

## Reuse boundary

The consumer sends the full updated input. Prism tokenizes it under the admitted vocabulary and checks the consumed prefix before advancing. This still incurs tokenization and digest work proportional to the supplied input. The last emitted token enters the next request only if it appears in the new input. The prefix comparison catches token merges across a former input boundary. An unrelated history needs a new conversation. A rejected prefix leaves the old state untouched. Abandoning a partially evaluated turn invalidates its cursor.

At settlement, the [readout](../src/prism/readouts.mjs) drops its full score projection and keeps the scalar decision with its causal and authorization dependencies. Another consumer asking for that exact decision can use it immediately. A later request for individual scores remains a separate mathematical demand. Revocation of a restored score root also revokes the dependent decision. Advancing on an independently supplied activation discards the preceding decision. The tests exercise competing clients, rejected and incomplete prefixes, cancellation, source revocation and independent histories with equivalent activations.

## Qwen observations

All four evaluations consumed the same extended eighteen-token input. Their three decisions agreed with [native scores](../tools/verification-reference.cpp) across 744,960 binary32 values, and with each other on hidden and decision addresses. The [cold controls](raw.json) and [resident trials](dialogue.json) used the same browser-target bundle in Node, each with a separate process. The resident trials first completed the cube function. Each time below starts with the second input and excludes provider setup.

| Initial conditions | First visible text | Complete | Projection products | Checkpoint bytes | State bytes read |
| --- | ---: | ---: | ---: | ---: | ---: |
| Fresh input and empty weight memory | 45.053 s | 50.191 s | 28,973 | 4,204,196,370 | 0 |
| Saved state and empty weight memory | 22.122 s | 27.391 s | 14,533 | 3,622,740,498 | 66,481,171 |
| Saved state and resident weights | 19.682 s | 24.778 s | 14,533 | 621,957,138 | 66,481,171 |
| Live state and resident weights | 27.562 s | 35.787 s | 14,533 | 621,957,138 | 0 |

Using prior causal state eliminated ten prompt evaluations. Retaining the weight representations reduced checkpoint traffic by 82.8% relative to restoring into empty weight memory. Both resident trials requested exactly 617,472,000 bytes of newly selected experts. They also read 4,485,120 bytes for first encounters with fixed operands, including 4,481,538 authentication bytes, and reread 18 bytes of already verified fixed data. No routed payload was reread. Reader traffic measures the source interface, independently of OS disk caching.

Checkpoint verification took 2.546 s after a cold restoration and 0.449 s with resident weights. The live continuation spent 0.488 s verifying the checkpoint and 1.671 s in reader calls. It avoided state serialization and recovery, yet completed more slowly in this trial. The remaining elapsed time includes arithmetic, scheduling, memory management, observations and other work. Neither speed rankings nor per-operation prices should be inferred from a single run under varying host conditions. The live row pool peaked at 4,208,455,552 charged bytes. That figure excludes runtime overhead and neither establishes a process memory bound nor tests sustained full-context operation.

## Dense comparison

The [Muse driver](../tools/readout-muse.mjs) checks each stage against an independent C++ evaluator. It uses the two complete decoder layers, embedding and full vocabulary projection available from the first two publisher shards. After each decision, the test releases the score cursor and requests the decision again. The comparison checks that no additional matrix product or operand read occurs and that the retained decision is identical. At all three positions, 68 intermediate and final observations matched the reference, including each layer’s key and value successors. The second consumers took 30, 80 and 17 microseconds respectively with zero additional products and weight reads. The next distinct positions still required 17 projection products each. This is an ordinal comparison. Full Muse execution and its tokenizer remain outside this measurement.

## Reproduction

Use the prepared native libraries and Qwen checkpoint described in [raw.md](raw.md), the pinned wllama tree, the two authenticated [Muse shards](muse/README.md) and an empty private directory.

```sh
bash tools/check-dialogue.sh "$WLLAMA_BUILD" "$MUSE_DIRECTORY" "$PRIVATE_DIRECTORY"
node test/dialogue.test.mjs
```

OpenTelemetry separates materialization, verification, reader time, newly evaluated positions, live positions and restored positions without recording user content. The measurements cover local comparison grants. They do not exercise browser storage, the hosted chat, the installed service, OpenCode or hardware targets.
