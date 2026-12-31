# Checkpoint coordinates and activation evidence

Linux RC 13 and the browser use the [same dictionary compiler](../../native/continuous/dictionary.mjs) to bind the admitted checkpoint, physical tensor layout, shard extents, ordinal domain and ordered projection families. Changing a binding changes what is admissible. The [independent check](../../tools/continuous/verify.mjs) compares all 31,488 addresses with the original catalog, including deferred entries. Deferred entries keep their original execution permissions.

The Linux lowering emits a 1,007,616-byte read-only address table into the provider. The release check locates the complete binary table in the authenticated shared library. Consumers borrow their tensor's range without constructing a heap label and resolving it a second time. Its pages can be file backed. This says nothing about whether two processes have the same physical copy resident at the moment of execution.

The browser derives fixed verification ranges and indexed digest strings during activation. Successful verification of fixed bytes is scoped to the same immutable Blob and shard. File objects require verification on reopening. The reader binds a transport commitment to the live span, name and ordinal on actual demand. A retired payload can reuse the commitment while its span is alive. A new span must establish its own binding. The worker still authenticates the bytes it first consumes. The runtime does not prefetch unselected experts or synthesize a conversation.

## Readiness

During a control run, an RC 12 worker exited with `Missing initialized input layout`. Its compute buffer log lacked the usual prefix. The native logger can write prefixes and bodies separately on the same stream as provider receipts. The exact interleaving on the failed worker was not captured.

The [launcher lowering](../../tools/continuous/channels.mjs) uses the native JSONL interface on stdout and the control protocol on stderr. An allocation message cannot deliver an input plan. The listener joins the socket announcement and the installed layout before health, allocation and capability checks. The [ordering test](../../tools/continuous/barrier.mjs) exercises the actual generated listeners across 21 shuffles, including a diagnostic containing a plausible control message. Malformed JSON, a missing plan and an extra layout field all fail admission.

## Measurements

The [Chromium run](browser.json) used the actual installed checkpoint as browser File inputs. It verified numerical scores, usage and continuation in nine cases. The complete harness took 104.42 s including launch, activation, the requests and shutdown. The fixed verification stage covered 5,054,344,512 bytes in about 9.72 s. The trial bypasses network discovery and first installation.

| Workload | Elapsed | New view addresses | Reused addresses | Source bytes |
| --- | ---: | ---: | ---: | ---: |
| First position | 6.17 s | 960 | 0 | 407,372,064 |
| Exact repeat | 18.6 ms | 0 | 0 | 0 |
| One more position | 3.58 s | 642 | 0 | 272,941,344 |
| Two outputs without prefix reuse | 3.83 s | 0 | 0 | 0 |
| Eight outputs | 16.11 s | 1,833 | 75 | 810,862,272 |
| 48 fresh positions | 40.40 s | 8,733 | 948 | 4,116,270,768 |

These are logical reader bytes. Each reused address avoids deriving the view commitment again. It does not remove a Blob read, verify a new payload or imply a saved contraction. The [RC 12 single-run observations](../subwords/browser.json) used the same arithmetic module. The new extension was slower. A single comparison cannot establish a browser throughput gain.

The [Linux qualification](result.json) returned the expected structured answer after 49 input positions and seven generated tokens in 37.38 s after readiness, under a 2,663,305,216-byte cgroup limit. The repeat required zero token work. The secondary test ran under a different, provider-derived 5,815,717,888-byte limit. The 48-position request including generation took 43.12 s in isolation and 37.43 s with another active request. Its isolated read counter was 7.31 GB. The [continuation probe](probe.json) evaluated one new position after restoring nine. It took 0.86 s after reopening and 3.04 s from scratch, with matching answer commitments.

The [application receipt](emission.json), [contraction receipt](contractions.json), [continuation receipt](continuation.json) and [joint receipt](equivalence.json) record distinct obligations. Console verifies graph closure. The independent measurements establish the observed scores, readiness interleavings and latency on this host.

## What remains input dependent

Address binding prepares metadata. Coefficients selected by a new activation must still be made accessible to the provider. Computed activations and causal state have different dependencies. Unknown future routing gives no entitlement to read a particular expert. There is no cross-worker computation claim, no general idle preparation queue and no proof that a later execution will inherit all previously measured costs.

## Reproducing the release

Use the [RC 12 build recipe](../subwords/README.md) to obtain the authenticated Linux parent and prepared browser tree. Use a new destination for each generated tree. The Linux build needs the same vTensor source and Node license as RC 12.

```sh
bash tools/continuous/build.sh "$native" "$parent"
node tools/continuous/site.mjs "$web"
bash tools/equations/site.sh "$web"
bash pages/stage.sh "$web"
bash tools/continuous/qualify.sh "$native" "$web" "$evidence"
```

Verify committed evidence and reconstruct the emitted provider without building weights or starting an inference session.

```sh
node tools/continuous/verify.mjs prism/continuous
node tools/continuous/materialize.mjs "$new_tree"
node tools/continuous/check-site.mjs
```

To run the order-balanced checks, first prepare a disposable RC 12 tree with `node tools/subwords/materialize.mjs "$control"` and `node tools/demand/stage.mjs "$control" "$parent" prism/subwords`. Use the same prepared Linux and browser builds as above. The service driver uses a single measured cgroup limit for all four observations. The fresh browser driver changes only the two host bindings. Both drivers check the same scores and issue the comparison receipts through Prism Console.

```sh
bash tools/continuous/paired.sh "$control" "$native" "$trials"
node tools/continuous/compare.mjs "$trials"
node tools/continuous/browser-pair.mjs "$web"
```

The last two commands replay the committed observations offline when called without arguments.

## Paired Linux results

The [Linux observations](paired.json) use the same 8,085,807,104-byte cgroup limit, swap disabled and 12 workers. The control and candidate each ran once in each order. The scheduled service checks and the isolated measurements are separate. Each row below is the mean of the two runs of that version, in seconds.

| Observation | RC 12 | RC 13 |
| --- | ---: | ---: |
| Executable verification including checkpoint | 27.920 | 32.188 |
| Unpack and activate worker | 1.970 | 1.675 |
| Isolated prompt evaluation, 48 positions | 30.108 | 28.525 |
| Subsequent generation for that prompt | 8.091 | 10.990 |
| Isolated 48-position request, total | 38.254 | 39.577 |
| Concurrent 48-position request, total | 35.503 | 43.376 |
| Isolated single-position request, total | 3.790 | 5.409 |
| Concurrent single-position request, total | 8.269 | 9.781 |

Verification ended before unpacking. All request times start after worker activation. The two independent fixtures generated five and two positions. The full input and output commitments agreed in every case. The isolated 48-position request took 40.54 and 35.97 s on RC 12 and 43.75 and 35.40 s on RC 13. The observed input processing and activation times decreased on average. Generation and concurrent latency regressed. Neither attempt controls the page cache, outside load or memory pressure. Treat this as a readiness correction with measured performance costs.

## Fresh browser comparison

The [browser observations](browser-pair.json) used a new Chromium process for every 48-position request, unlike the ninth request of the earlier suite. The two bindings used identical checkpoint files, arithmetic image and worker. All four requests returned the same scores with zero cached positions, 11,067 leaf reads and 4,702,654,128 logical source bytes each.

| Seconds | RC 12 first | RC 13 second | RC 13 first | RC 12 second |
| --- | ---: | ---: | ---: | ---: |
| Snapshot verification | 8.42 | 14.70 | 11.80 | 8.75 |
| Uncached inference | 42.23 | 49.23 | 34.35 | 46.16 |
| Launch through result | 65.45 | 83.10 | 64.63 | 71.60 |

Inference averaged 44.19 s for RC 12 and 41.79 s for RC 13. Launch through result averaged 68.53 s and 73.86 s respectively. The measurement includes browser setup and local file admission, excluding checkpoint download. The verification clock uses the browser probe's start and completion messages. A prior comparison terminated during the second launch and is excluded in full. With only two completed pairs and the direction reversing between orders, no consistent speedup has been established.
