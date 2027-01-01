# Linux activation ownership

An execution plan identifies a selection, row partitions and a worker grant. Its lifetime can exceed the lifetime of any one activation. Each call checks the current geometry, indices and finite scales, then lends the original grouped Q8 slices to the ordered consumers until their workers join. The retained route no longer stores input codes, activation addresses or scales. The workspace quote covers the input references and selection metadata. The producer still owns the actual activation memory.

The [lowering](../../native/borrow/lower.mjs) composes the previous IQ3 coefficient and activation permutations. The encoded path uses the producer's natural lane order, as in the browser. The prepared path publishes a separate typed rank representation once. The compiler checks the correspondence of every signed rank with the admitted alphabet. Neither scale boundaries nor floating point reduction order move. An older prepared layout cannot be interpreted as this type. Selection among direct, encoded and prepared reads remains with the measured provider.

## What was checked

* The [cross-layout check](borrow.log) covers 1,048,576 indexed and 2,097,152 explicit one-hot outputs, including the minimum signed activation. Direct consumption, publication and subsequent reads must match the independently staged previous kernel bit for bit.
* The [consumer check](joins.json) reverses the batch, changes scales and omits every participant in turn. Each remaining output is compared with its own single-input control. All 3,665,920 row reductions matched. The resulting joint schedule visits 1,015,808 coefficient blocks across the two views, against 11,730,944 with separate traversals. These are counts derived from the exercised geometry. They do not measure disk traffic or demonstrate an interprocess join.
* In the [actual service check](teams.json), 42,260 activation references required zero additional packed activation arrays. OpenTelemetry records these direct loans as `operandsReused`. `operands` counts new packed copies. `plansReused` is a structural hit and provides no evidence of equal activation values. These counters do not count reused output tokens.
* The [restart probe](probe.json) evaluated one fresh position after restoring nine. The resulting answer matched fresh evaluation of ten positions. The [lease](leases.json), [branch](branches.json), [sampler](reads.json) and [migration](upgrade.json) checks cover distinct obligations.

In the [live dependency trial](after.json) both waiting branches reused 77 positions from their active predecessor and evaluated 25 new positions each. All three requests completed in 63.99 seconds after submission, with 127 fresh positions across 281 requested. The [independent sampler trial](reads.json) evaluated the 48-position input once. Two sampling policies produced their own distinct outputs from that row.

## Performance

The following observations use the same public release inputs. The host also served an active session and other workloads. Each cell is a separate observation. This comparison cannot attribute changes in elapsed time solely to the new layout.

| Measurement | [RC 19](../dependencies/result.json) | [Candidate](result.json) |
| --- | ---: | ---: |
| Fresh structured request after readiness | 68.74 s | 36.64 s |
| Isolated 48-position prefill | 25.88 s | 36.89 s |
| Isolated decode, tokens per second | 0.629 | 0.416 |
| Concurrent 48-position request | 56.93 s | 42.69 s |
| Concurrent one-position request | 9.31 s | 7.45 s |
| Concurrent one-position decode, tokens per second | 0.299 | 0.302 |

The kernel timings are mixed. The four timing columns in the log are the previous and current encoded folds followed by the current and previous resident folds. Each column sums nanoseconds in both execution orders. These exclude activation staging. Nine of sixteen encoded shapes and five of sixteen resident shapes ran faster. The isolated 48-position request was slower and incurred 808,099 major faults, compared with 336,991 in RC 19. Both concurrent requests completed sooner. These runs do not establish a general throughput improvement.

## Continuation compatibility

The first build recomputed all 112 positions during migration. It matched the reference answer but failed the state check. Binding the saved state to the entire new executable invalidated 87 compatible positions.

The [state relation](../../tools/borrow/state.mjs) names the original serialized state representation for this verified provider pair. The application graph binds the previous provider, replacement executable, coordinate derivation and exhaustive checks. The physical manifest retains the real replacement digest. Only the state address uses the verified representative. Other runtime objects, checkpoint, context, owner, token order, saved bytes and integrity checks remain in force. The [negative tests](../../test/borrow.test.mjs) cover missing or repeated backends, a changed reduction and incomplete evidence.

The corrected RC 19 to RC 20 migration and the streaming RC 20 restart each recovered all 87 previously established positions. Both evaluated 25 new positions and produced the same follow-up answer and score digest.

## Reproduction

Use a new working directory, the verified checkpoint, pinned vTensor source, Node license and the [RC 19 executable](https://github.com/afflom/vtensor-harness/releases/tag/native-v0.7.49-rc.19). Qualification uses Linux user scopes for the memory checks and [Prism Console](https://prism.uor.foundation/mcp) for the application and dependency receipts.

```sh
bash tools/borrow/build.sh "$work/app" "$previous"
bash tools/borrow/qualify.sh "$work/app" "$work/results" "$previous"
node tools/borrow/verify.mjs prism/borrow
```
