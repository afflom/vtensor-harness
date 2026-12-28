# Raw UTF-8 completion across provider lifetimes

The [text provider](../src/prism/text-provider.mjs) opens a verified checkpoint lease and the two numerical guests. It shares executable weights and lexical tables across requests. Each request starts an independent causal cursor. The Node adapter and a browser-target ECMAScript bundle use that same interface. The tests ran both in Node with the authenticated filesystem reader.

## Try a completion

From this candidate with the local Qwen shards and dependencies installed, run

```sh
printf 'def cube(x):\n    return' | npm run --silent complete -- --line
```

The measured continuation was ` x*x*x` followed by two newlines. The line contract finishes at the whole token containing the first newline. Omit `--line` for generation through an admitted end token. Input is literal, well-formed UTF-8. There is no role template or implicit special-token parsing. This is a local numerical comparison command. It does not replace the installed inference service.

## Which dependencies survive a restart?

The [completion stream](../src/prism/completion.mjs) retains the hidden frontier when its caller provides a state lease and a publisher. An immutable manifest binds the decoder law, operand bindings, evidence scope, state and ordered inputs. The wrapper scopes the lease to the principal and a streaming digest of the exact consumed token sequence in little-endian uint32 form. It leaves the root grant with the caller. The last emitted token is still pending until it enters a later activation. A recipient must independently authorize the saved address. It also checks the recorded position, causal key and state equivalence address.

The next request tokenizes the complete text, including the earlier answer. A change to a merge at the join can change the earlier tokens. Prefix disagreement refuses the grant before a state read. An exact prefix permits the provider to recover its state and evaluate the remainder, including any pending token. Matching output alone cannot establish state equivalence. A request without a state grant begins independently. No state is loaded by guessing a directory entry.

In the [recorded trial](raw.json) a Node process evaluated the cube request, persisted its ten consumed inputs, then evaluated the extended prompt independently. After it exited, a new process running the portable bundle received the grant separately from the state directory. The independent control used the identical bundle in another new process without a grant. The next request appended a square function to the completed cube function.

```python
def cube(x):
    return x*x*x

def square(x):
    return
```

Both executions continued with ` x*x` followed by two newlines. The independent native trajectory matched every binary32 score, token and output byte. Both Prism paths also matched every hidden successor and decision address.

| Measurement | Fresh process | Process with authorized state |
| --- | ---: | ---: |
| Provider opening including bundle build | 1.553 s | 1.577 s |
| Time from request to first visible text | 45.053 s | 22.122 s |
| Request through completion | 50.191 s | 27.391 s |
| Prompt positions evaluated | 18 | 8 |
| Projection products through completion | 28,973 | 14,533 |
| Checkpoint transport during request | 4,204,196,370 B | 3,622,740,498 B |
| State read | 0 B | 66,481,171 B |
| Peak row pool | 4,194,668,416 B | 3,617,652,608 B |

Recovery took 711,680 microseconds with zero weight reads and zero projection products. Opening transported another 11,006,784 bytes in each process. The state write was charged to the preceding request. These are single observations, with distinct capacity grants and uncontrolled filesystem cache warmth. The [live comparison](dialogue.md) separately measures the impact of retaining executable weights across requests. The row pool excludes process overhead, admission buffers, JavaScript objects, comparisons and OS caching. No whole-process bound or sustained throughput follows from this experiment.

## Independent verification

The [reader](../src/prism/gguf-model.mjs) extracts typed GGUF records through the same authenticated checkpoint as the decoder. The lexical binding covers the model fields, ordered merges, end-token evidence and pinned scalar partition. The compact tables occupy 8,039,241 bytes excluding construction scratch and JavaScript metadata. The [native lexical reference](../tools/lexicon-reference.cpp) checked 248,320 pieces and termination flags. The [corpus](../tools/lexical-cases.mjs) includes every Unicode scalar, mixed scripts, arbitrary byte boundaries in vocabulary pieces, long runs, literal control syntax and embedded NULs. All 7,296,617 token IDs across 494,224 strings agreed. This corpus does not exhaust all possible input strings.

The [comparison driver](../tools/raw-comparison.mjs) reads prompts as text. It opens reference files only after closing the provider. Across the three distinct prompts it checked nine complete score rows, or 2,234,880 binary32 values, against the [independent native evaluator](../tools/verification-reference.cpp). The shipped records contain digests and counters for public fixtures. Neither the model nor private state extents are included. OpenTelemetry emits operation counts and physical measurements without the input or generated text.

With the prepared native reference environment from [decisions.md](decisions.md), pinned wllama tree and an empty private directory, run

```sh
bash tools/check-raw.sh "$WLLAMA_BUILD" "$EMPTY_PRIVATE_DIRECTORY"
node test/raw.test.mjs
```

The current lexical profile covers the admitted Qwen checkpoint. The [earlier Muse comparison](readouts.md) remains a two-layer numerical test. No deployed browser, browser storage, bare-metal board, chat service or full-context endurance run was performed here. The [versioned 19-step receipt investigation](restart.md#prism-evidence) is separate from this candidate's pending packed and production workflow evidence.
