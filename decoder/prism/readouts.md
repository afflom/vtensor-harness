# Independent decoder state, scores and decisions

The [sequence binder](../src/prism/architecture.mjs) finds the last stage that depends on state, external inputs, a changing index domain or position-dependent coefficients. It keeps the input and that entire causal prefix together. The remaining score stages and token selection can execute independently at the origin. The split follows the declared operations. A multi-stage readout is legal. The [Qwen prediction binder](../src/prism/prediction.mjs) consumes this same partition.

The [readout cursor](../src/prism/readouts.mjs) asks the existing inference provider to admit the three resulting graphs. The provider checks the operands and numerical requirements of each graph under its own binding. A request for scores and a request for the selected token share one projection. The pure score manifest is scoped to the readout binding, the exact activation bytes and an authorized namespace. Its mathematical dependencies exclude earlier position and route histories once their contribution has been reduced to that activation. The decision still links to the actual hidden successor for provenance.

A trusted issuer grants each root independently. Cached answers recheck authority. Score retirement releases the readout without invalidating the decoder. A new input supplied independently can advance that decoder without permission to recover a discarded readout. Changing a scoring law invalidates the score realization while leaving the causal prefix available under its own grant. [Tests](../test/readouts.test.mjs) cover distinct histories with equal residuals, unequal scores with the same winning ID, corrupted extents, changed numerical laws, revocation and comparison versus execution authority.

## Qwen continuation

The [three-process comparison](readouts.json) opened the target root produced by the [previous paired evaluator](decisions.md) at a wrong proposal. No draft binding or draft root was granted. The current executor recovered the seven consumed positions, including the first generated token. It reproduced the committed comma and processed the changed suffix of the following input.

```python
def fib(n):
    a, b = n,
```

The model continued with ` n+1` and a newline. This was a numerical completion experiment. It does not verify a Fibonacci implementation. The [independent native run](../tools/verification-reference.cpp) evaluated the entire changed input. The comparison covered all 248,320 binary32 scores at each of four generated positions, plus the token IDs and decoded bytes.

| Operation | Time | Projection products | Reader bytes | State bytes read |
| --- | ---: | ---: | ---: | ---: |
| Evaluate scores at saved position | 651.327 ms | 3 | 354,123,776 | 0 |
| Calibrate recovery of scores | 11.437 ms | 0 | 0 | 994,008 |
| Recover decoder in selected process | 636.208 ms | 0 | 0 | 66,398,981 |
| Recover scores in selected process | 12.225 ms | 0 | 0 | 994,008 |
| Select from those scores | 14.440 ms | 0 | 0 | 0 |
| Process changed suffix and generate | 23,041.315 ms | 11,676 | 3,144,360,960 | 0 |

The first process also spent 11.615 ms persisting the scores. The third process compared two measured schedules through selection using Prism's dependency and occupancy model. Both schedules included copying the observable scores. The costs describe the decision given an existing realization. They do not justify persisting every projection. The calibration and evaluation runs each measured one sample. OpenTelemetry records the individual phases. Model preparation in the selected process cost an additional 535.506 ms and transported 11,006,784 bytes. The table excludes comparison against reference data. The pool observations do not bound the memory of the entire process.

## Muse continuation

The [dense driver](../tools/readout-muse.mjs) authenticated the publisher's first two complete shards. They contain the trained embedding, two complete decoder layers, final normalization and the entire 202,048-row vocabulary projection. The driver derived the longest contiguous layer prefix whose full operands were present and checked the bindings of the prefix, scoring function and selector against the imported 52-layer text graph. Connecting the earlier residual to that head creates a separate 27-operand comparison graph.

A separate [C++ evaluator](../tools/muse-reference.cpp) and the shared provider consumed the same BF16 sources and beginning-of-sequence input. At each of three positions the provider compared 68 results with native bytes, including both KV writes per layer, intermediate activations, vocabulary scores and greedy ordinal. After the first process exited, the second restored 32,891 bytes of decoder state and 808,920 bytes of scores in 14.017 ms. Recovery required zero weight reads and zero projection products. Both further decisions, state addresses and intermediate traces matched the uninterrupted run. New positions remained expensive, taking 20.59 and 24.24 seconds in this repeat.

These observations use local comparison grants. They do not verify the full Muse trajectory on this provider, the visual encoder, browser persistence, the installed API or embedded hardware.

## Reproduction

Prepare the Qwen comparison environment described in [decisions.md](decisions.md) and the first two original [Muse shards](muse/README.md). Supply an empty private output directory.

```sh
bash tools/check-readouts.sh "$WLLAMA_BUILD" "$MUSE_DIRECTORY" "$EMPTY_PRIVATE_DIRECTORY"
node test/readouts.test.mjs
```

The script regenerates the paired root and checks its previously recorded identity before continuing. In the reported measurement the original extent store from the older build was still present. The retained state files and model weights are excluded from distribution.
