# Qwen prediction on the common decoder provider

The [model binder](../src/prism/prediction.mjs) binds all 912 tensors in the admitted Qwen checkpoint. The [target](trunk.md) accounts for 882 of them. Each draft instance consumes its own attention, expert and head parameters plus views of the existing input table and output projection. The archive in this trial has 30 additional tensors, including three routed expert matrices. The target keeps its original binding and can be evaluated without reading a draft payload.

The target and draft remain separate causal sequences. For a prompt of length N, the target generates its own hidden states and predicts a token at the final position. The draft consumes the next prompt token at each position before that boundary and the target prediction at the boundary. It then feeds back its own prediction and residual. A draft is a proposal. This experiment does not promote proposals to accepted target outputs or measure speculative decoding throughput.

## One provider and two distinct laws

The prepared sources disagree on a reduction domain. The existing native Qwen implementation reshapes the residual into streams and computes an RMS over each stream. The prepared wllama source first normalizes the whole residual, then reshapes it. Both use a learned scale for every channel. The same parameter bytes have different numerical consequences. A shape match alone cannot authorize either substitution.

The importer takes the ordered leading axes to reduce as part of the mathematical definition. Missing or incompatible axes refuse admission. The provider uses the existing RMS, view and multiplication operations for either domain. Embedding normalization is computed once. The [column relation](../src/prism/columns.mjs) broadcasts its output across residual streams and joins each ordered pair before activation encoding. A split reduction would change the quantization basis. Each column uses the same encoded projection and immutable matrix. The map reserves one joined input column and the projected result across all columns, 49,152 bytes for this checkpoint. This figure excludes the decoder pool, source verification, returned values and trial observers.

The indexed attention decoder, routed experts, readout, selection, KV state and pool history use the existing transition implementation. The comparison binds all graph instances to a single row and activation provider. The ordered column mapping has separate index requirements and a binding in the head identity. The trial uses a local comparison grant. It cannot confer production authority.

## Independent observations

| Comparison | Per-stream RMS | Whole-residual RMS |
| --- | ---: | ---: |
| Prompt positions | 3 | 3 |
| Subsequent draft positions | 2 | 2 |
| Binary32 values compared | 1,470,976 | 1,470,976 |
| Vocabulary scores included | 1,241,600 | 1,241,600 |
| First proposal at the prompt boundary | 99956 | 6025 |
| Restored bytes | 42,208 | 42,208 |
| Restore projection products | 0 | 0 |
| Weight bytes read by restore | 0 | 0 |

The [stream observation](prediction-stream.json) uses the installed build tree's native equations. The [residual observation](prediction-residual.json) uses a [private native build](../tools/prediction-control.py) with the alternate scale declaration and input equations from the prepared wllama tree. The control rebuilds one translation unit and relinks the library in a private directory. It retains the native attention implementation, tensor backend and CPU arithmetic. This isolates the equations and does not test browser execution.

The [native reference](../tools/prediction-reference.cpp) compares every draft output and hidden state with and without observation. The [independent Prism run](../tools/prediction-trial.mjs) compares the target residual, draft embedding, both normalized vectors, joint projection, attention result, head mixture, draft residual and logits byte for byte. Native values are comparison outputs only. The two definitions produce equal input embeddings and target residuals. They already disagree on the first normalized hidden value. The repeated proposal in the stream observation illustrates why matching the reference alone cannot establish a useful draft acceptance rate.

A new process receives the trusted pin after the first exits. The persisted decoder state includes the output residual, KV and pooled key state. The storage scope commits to the head binding and predicted token. A changed token, different head binding or refused authority must fail. Each restored continuation matches the uninterrupted trajectory and native scores. Authentication of the source, establishing the provider and computing new positions incur additional costs.

## Reproduction

Use the matching [native comparison and GGUF environment](numerical-continuity.md) with its CMake build tree, compilation database, C++ compiler, Python 3, Node dependencies and prepared wllama source. The driver needs no model download. It creates and removes a private working directory and saves only the public comparison results.

```sh
set -eu
work=$(mktemp -d)
bash tools/check-prediction.sh "$WLLAMA_BUILD" "$work"
node test/architecture.test.mjs
```

The [semantic suite](../tools/check-semantic.sh) runs the same comparison. The reports cover this checkpoint and the disclosed positions. They do not establish which variant matches a separate training implementation, long-context behavior, execution on a physical board or deployment to the Pages application and service.
