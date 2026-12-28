# From row equations to executable code

[The equations](../tools/derive-rows.mjs) describe a row with an ordered lane, vector operands, broadcast scalars and an extent. Port ordinals and ordered operand edges identify the inputs. Vector loads and explicit rounding produce binary32. The inner arithmetic between rounds follows ECMAScript number and Math semantics. The ordered sum rounds each addition to binary32 and accepts only rounded terms. This distinction matters for RMS normalization, softmax and the prediction error in the gated delta update.

[The compiler](../tools/row-algebra.mjs) interns structurally identical terms, determines which terms depend on the lane and derives the passes required by the reductions. The generated module is ordinary static JavaScript. No source evaluation occurs in the inference process. A rounded lane shared across passes can remain in the destination row. Softmax uses that space for its exponentials and delta uses it for the decayed predecessor. The predecessor remains available to other continuations. Recurrent readout and attention scoring have distinct causal dependencies and call the same generated row function.

[The executor](../src/prism/transition.mjs) supplies the actual views, offsets and numerical scalars. Validated sessions bind the generated implementation and projection WASM to their provider evidence. Changing a physical implementation requires new executable evidence. It does not change a previously established causal address when its admitted semantics are unchanged.

Run `npm run rows:derive` to regenerate [the module](../src/prism/rows.mjs). [The tests](../test/rows.test.mjs) compare generation byte for byte and independently check reduction order, offsets, immutability, rounding and malformed definitions. The [layer trial](decoder-comparison.json) also compares real Qwen and Muse weights with a C++ reference. The [Qwen trajectory](trunk-comparison.json) checks all decoder layers, state transitions and vocabulary scores.

[Causal convolution](history.md) introduces a free channel index inside an ordered time reduction. The compiler also admits explicit gather indices for selected normalization and rejects conflicting physical interpretations of a vector port.

## Scope

These equations govern the Prism numerical graph. The inference service and Pages application still use a separate production backend. The conformance comparisons do not establish end-to-end chat speed, portability of every transcendental, full Muse generation or equivalence between distinct numerical profiles. The current emitter reuses the destination where possible. It does not search every possible provider schedule or derive every numerical kernel from this language.
