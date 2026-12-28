# From admitted archives to resumable computation

[Qwen GGUF](../src/prism/trunk.mjs) and [Muse safetensors](../src/prism/text.mjs) now declare ordered stages to [one sequence binder](../src/prism/architecture.mjs). Each architecture supplies its mathematical composition, dimensions, sharing and deferred roles. The binder specializes each distinct builder once per sequence, checks every physical span identity and binds one operand per port. A declared alias can reference the same parameter in multiple stages. Each occurrence retains its own position in the composition. The top-level result contains two independently selectable graphs for logits and greedy selection.

The [Muse importer](../tools/import-muse.mjs) captures the admitted configuration and immutable tensor inventory. Its `bindText` method uses the decoder definition that also produced the structural report. The bidirectional image attention declaration has no cross-token KV predecessor. The causal text decoder declares an append successor and reads its keys and values. The [text comparison](../tools/muse-trajectory.mjs) now enters through this importer. The complete multimodal model remains a structural import.

## Deriving causal state

The lowered successor relation identifies the writer of each predecessor slot. The writer determines whether the initial domain is empty or contains zero-valued numerical data. For a shift, the convolution using the same slot and source determines the channel count and stride. Its history contains `channels × stride × (kernel − 1)` words. For the gated delta update each head has a square matrix over its channel domain. The remaining histories start empty. An unrecognized writer, ambiguous history reader or unrepresentable dimension refuses admission.

Physical access uses a caller-supplied authenticated reader. No weight payload is needed to derive the sequence. The binding covers the ordered definitions, parameters and addressed operands. The [continuation contract](restart.md) independently checks each authorized state transfer. Reopening a process requires fresh provider admission and an authorized root. Neither the architecture report nor the binding alone authorizes a restore.

## Numerical checks

The [observation](architecture.json) connects each imported schedule to the [independent decoder comparisons](planes-layers.json) and [three-stream restart](coverage-restart.json). The [provider driver](../tools/shared-provider.mjs) selects the unique stage matching the numerical binding and checks the entire operand address set. Layer configuration now comes from the architecture. The observer compares the resulting trajectory with the independently configured native fixture.

| Text schedule | Stage instances including greedy | Definitions | Successor slots | Unique operands | Deferred |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen | 44 | 6 | 82 | 882 | 30 prediction operands |
| Muse | 55 | 4 | 52 | 627 | 809 visual operands |

The coefficient-domain Qwen layer and the encoded full Qwen text graph have distinct numerical identities. The same archive and causal geometry do not make their computations interchangeable. The real layer trials cover 78 Qwen and 30 Muse observations per position across five positions. The full [Qwen trajectory](planes-trunk.json) additionally checks all 40 main layers and five readouts.

| Restored graph | State bytes read | Previous positions recovered | New positions compared | Prefix projection products |
| --- | ---: | ---: | ---: | ---: |
| Qwen recurrent layer | 2,229,383 | 3 | 2 | 0 |
| Muse attention layer | 35,211 | 3 | 2 | 0 |
| Qwen text | 66,260,950 | 3 | 2 | 0 |

The first process exits before the second opens the saved roots. A different executable and grant resume all three histories. Each restore reads zero weight bytes. Opening and authenticating the checkpoint, verifying persisted state and executing new positions cost additional work. The reader and numerical provider both release all tracked state and row leases at close. The [separate dialogue experiment](frontier.md) measures an actual follow-up after a restart.

## Reproduction

Use the [prepared numerical comparison environment](numerical-continuity.md) and the [earlier provider checkout](coverage.md). The current and older checkout must have their own dependencies and runtime digests. Supply the verified GGUF archive and the layer fixtures.

```sh
set -eu
work=$(mktemp -d)
node test/architecture.test.mjs
node tools/coverage-restart.mjs "$WLLAMA_BUILD" "$LAYER_WEIGHTS" "$EARLIER_CHECKOUT" > "$work/resume.json"
node tools/verify-architecture.mjs "$WLLAMA_BUILD" "$work/resume.json" > "$work/architecture.json"
cmp prism/architecture.json "$work/architecture.json"
```

The [verifier](../tools/verify-architecture.mjs) strips machine-specific timing and capacity from this comparison. It checks the boundary pins, prefix work, activation digests, successor keys and continuation against the uninterrupted observations. It does not issue provider grants. The full Muse archive was unavailable for this run. Only the real Muse layer and complete metadata were rechecked. This comparison does not establish production service upgrades, deployed browser persistence, physical board execution, long-context stability or a speedup for fresh inputs.
