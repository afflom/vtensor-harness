# Executable operand lifetimes across independent sequences

[Continuous inference](../src/prism/inference.mjs) admits the union of bound graphs once. The selected provider owns matrix intervals, prepared constants and the measured placement history until their claims retire or the authority ends. Every fresh sequence starts without a predecessor. It owns only the current causal frontier. This lets a different input use resident projections directly while resolving its own routing and causal state.

The [interleaved run](execution-family.md) used this lifecycle for the Qwen main graph, a Qwen recurrent layer and a Muse dense layer. The measurements below use the complete Qwen main graph with the same arithmetic and activation bindings as the [native score comparison](prompt-demand.md).

## What changed

The [prior control](checkpoint-demand.md) deliberately created a separate WASM guest for each sequence. Both read 3,124,089,792 bytes, even though the second reused authentication evidence. In the [shared run](inference-trial.json), consecutive independent clients read zero additional model bytes when their entire working set survived. They still evaluated every required product. There were zero result cache hits.

The following comparisons use the first occurrence of each prompt in two independent provider lifetimes, reversing the order. Each cell includes prompt evaluation and the next step driven by that client's own prediction. The coding prompt contained seven positions and the arithmetic prompt contained five.

| Input | First on provider | After different input | Reduction in reader bytes | First elapsed | After different input |
| --- | ---: | ---: | ---: | ---: | ---: |
| Arithmetic | 3,124,089,792 B | 918,069,696 B | 70.6% | 16.59 s | 17.02 s |
| Python | 3,341,762,304 B | 1,135,742,208 B | 66.0% | 21.66 s | 22.10 s |

The first encounter with each prompt took slightly longer after the other request in this single pair of trials. Reduced reader traffic has yet to show a latency benefit for unfamiliar inputs. The subsequent fully resident Python and arithmetic runs took 13.80 and 10.08 seconds respectively. The arithmetic run executed 8,726 products and the Python run executed 11,614 regardless of residency. This is a local conformance measurement. File API byte counts can include page-cache hits. Times exclude loading, binding, setup, tokenization, score verification and output presentation.

## Pressure and correctness

The [pressure run](inference-pressure.json) evaluated Python, arithmetic, JavaScript, then Python again. A total of 5,313,953,792 bytes of matrix payload went directly into one projection memory whose final size was 4,294,901,760 bytes. The resolver retired 1,022,181,376 bytes of charged representations over 2,400 placement decisions. The final Python run read 376,160,256 bytes under existing leaf proofs. It took 14.87 seconds and performed no new expert verification. The provider still has a single address domain for mapped matrices. Other host memory and verifier storage are accounted separately.

Across both runs each client matched the independent native reference at both observed boundaries, including all 248,320 binary32 scores per boundary and both greedy tokens. Equal inputs yielded the same causal keys across provider lifetimes, including after eviction. The [tests](../test/inference.test.mjs) check the recorded numerical and telemetry relationships. Running the driver repeats the binary comparisons. All measured causal payloads, convolution histories and recurrent state returned to zero on client close. Final provider shutdown released all charged pool bytes. These counters do not imply an immediate reduction in process RSS.

## API and authority

Call `inference(graphs,sources)` with the actual bound graph objects and their complete set of trusted, stable read leases. The caller is responsible for this association. Each source provides a synchronous `check()` and an AbortSignal. Use the family's `select` with authorized candidates, a verifier, measured schedule pricing and a provider lifetime, or `session` for a single authorized offer. The diagnostic `compare` path cannot grant production access.

Call `host.start(graph,observer,clientSignal)` for each independent sequence. Use `prefill(inputs)` or `advance(input)` with typed inputs. Only the latest successor stays live. Use `retain(store)` and `restore(address,store)` for an independently authorized checkpoint. For branching use the underlying graph interface. A failed operation closes its client. Source invalidation tears down the whole family. Even operations with no reader callbacks check the backing before and after execution. Close each stream and then the provider. The caller owns the source leases. The scheduling contract remains synchronous and allows interleaving between calls.

## Reproduction

The prompt driver and the archived measurements use the direct guest. The [factored contraction comparison](factors.md) runs both versions on the same native score fixtures.

Use the prepared wllama and native builds described in [numerical continuity](numerical-continuity.md). Each output directory must be empty. The following public fixture strings are test inputs. The driver accepts any ordered list of nonempty prompt files compatible with the admitted model. Local reports and native outputs contain the supplied prompts.

```sh
work=$(mktemp -d)
mkdir "$work/first" "$work/second"
printf '9 + 4 =' >"$work/a"
printf 'def square(x):\n    return' >"$work/b"
printf 'const increment = (n) =>' >"$work/c"
bash tools/check-inference.sh "$WLLAMA_BUILD" "$work/first" "$work/a" "$work/a" "$work/b" "$work/b" "$work/a"
bash tools/check-inference.sh "$WLLAMA_BUILD" "$work/second" "$work/b" "$work/a" "$work/c" "$work/b"
node --test test/decoder-admission.test.mjs test/inference.test.mjs test/shared-provider.test.mjs
```

This comparison exercises local JavaScript and WASM execution. The public browser, installed API and embedded build have separate deployment and verification obligations.
