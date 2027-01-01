# Linux v0.7.49 RC 21

The [same factor program](../factors/README.md) now runs in the Linux API and the browser. It prepares a query bank once for each active token and stream in an attention index fragment and a key view once across heads. It preserves the masked domain, integer products and float reduction order. Different requests can consume an established numerical row with independent samplers. Separate workers still evaluate independent products.

## Continuation across implementations

The [admission rule](../../tools/scope/edge.mjs) binds the predecessor's serialized state representative to the new consumer. It checks the parent application, provider digest, transformation, generated bindings, test geometries and score identities. The [package check](../../tools/scope/provider.mjs) extracts the actual shared library and checks both its manifest address and SHA-256. A successor requires its own evidence. No weight, prefix or state may be reused merely because a version number matches.

Both the [RC 20 transfer and streaming restart](upgrade.json) restored 87 positions and evaluated the remaining 25. Scores and answers matched. In the [sampler trial](reads.json) the two readers consumed one 48-position computation and produced different outputs matching their independent controls. The [projection checks](result.json) counted 42,260 borrowed operand references across the team fixtures. The count measures logical references. Disk reads require separate instrumentation.

## Measurements

The [index fixture](index.json) compares the packaged numerical library with its RC 20 predecessor. All output bytes matched including the single-worker candidate. Durations average the two 12-worker runs in opposite orders, each with ten calls.

| Visible domain fixture | RC 20 | RC 21 |
| --- | ---: | ---: |
| 11,880 keys | 53.33 ms | 44.20 ms |
| 2,049 keys | 38.84 ms | 29.55 ms |
| 13 keys | 1.96 ms | 1.74 ms |
| One key | 1.09 ms | 1.20 ms |

The [fresh structured request](cold.json) settled with the correct object after 24.44 s under the 2,663,305,216-byte cgroup. It processed 49 prompt positions and generated seven tokens. The repeat used zero new positions. Elapsed times in that file run from a common origin.

| Service trial | [RC 20](../borrow/result.json) | [RC 21](result.json) |
| --- | ---: | ---: |
| Isolated 48-position prefill | 36.89 s | 17.08 s |
| Subsequent generation | 0.416 tokens/s | 0.777 tokens/s |
| Overlapping long request | 42.69 s | 22.13 s |
| Overlapping short request | 7.45 s | 4.83 s |

The service trials took place under different loads. They do not isolate the effect of the indexer. Cold prompts and independent decode remain expensive. The [mapped verification study](../residence/README.md) stays outside the Linux executable.

## Reproduction

Use the released RC 20 binary as the parent, the pinned vTensor source, the Linux GGML build, Node license and the existing full local checkpoint. The assembly checks the packaged host against the parent before binding new numerical evidence. Rebuilt libraries must qualify against their own measured identities.

```sh
bash tools/scope/build.sh "$work/app" "$previous"
bash tools/scope/qualify.sh "$work/app" "$work/results" "$previous"
node tools/scope/verify.mjs prism/scope
node --test test/scope.test.mjs
```
