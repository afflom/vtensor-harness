# Browser row ownership across a disclosed route

The [binding](binding.json) applies the shared [indexed operand compiler](../obligations/demand.mjs) to one published descriptor. A view depends on its expert and row tile. The result additionally depends on the selected activation incidence. The compiler checks that the supports nest and that the last use of the view is the ordered kernel call. Each worker can therefore hold a complete row tile across its columns. The reduction remains internal to the original kernel.

## Publication and release

The [lowering](../../tools/dispatch/lower.mjs) extracts the native tile dimensions, ordered row call, publication and counter operation from the reconstructed browser source. A descriptor publishes a finite set of pinned views. Workers skip empty experts in the same order. Within that set the disjoint prefix intervals of row counts in tiles assign each ticket to exactly one expert. Initial tickets are worker indices. Further tickets come from the existing counter of the first nonempty expert, initialized to the actual worker count. Every worker can cross a descriptor boundary with one unused ticket. The checked representable range includes those surplus claims.

A worker may advance while another worker still uses an earlier expert in that descriptor. They cannot cross into a replacement descriptor until all readers join. The input conversion and counter initialization barrier already precedes the first publication, where there are no earlier readers. This removes one redundant join per routed projection. The previous dispatcher also synchronized at descriptor boundaries, so pooling the expert queues does not remove a barrier per expert.

All columns on a ticket use the existing ordered column loop. The kernel still controls the reuse of decoded coefficients within a column tile and which range can publish signed ranks. A queue does not span inference requests or acquire additional views. There is no new table of weight or activation addresses.

## Measurement

[Generation](generation.json) and [prompt evaluation](prefill.json) use independent browser launches in opposite paired orders. Both images use the same JavaScript, worker count, local checkpoint shards and inputs. Each run checks route identity, usage and recorded top token scores. The latter cover the returned scores only. Timings include the candidate's counter maintenance. Only the separate [diagnostic](diagnostic.json) adds callback reporting.

The diagnostic partitions the owner's wall clock into four nonoverlapping intervals.

- `gatherUs` includes the suspended browser gather, verification, physical placement and return to WASM.
- `ownerUs` runs from that return to arrival at the next drain in the same projection. It includes reader wakeup and work on the owner.
- `joinUs` is the owner's additional wait at that drain. Other workers can wait even when this value is small.
- `otherUs` includes final descriptor consumption, other kernels, scheduling and delivery. Last readers of a projection do not reach another drain in that projection.

Transport and proof service can overlap other work. Their clocks cannot be added to this partition. The [decision](selection.json) retains first reads, repeat reads, resident hits, other checkpoint traffic, routed multiply-accumulate counts and separate provider peaks. Reader traffic excludes operating-system cache effects. Provider peaks exclude browser process overhead.

## Reproduce

Use the prepared Wllama tree, checkpoint shards, Emscripten environment, Chromium and repository history used for the [prior browser qualification](../arrival/README.md).

```sh
node --test test/browser-dispatch*.test.mjs
node tools/dispatch/verify.mjs prism/dispatch
work=$(mktemp -d)
bash tools/dispatch/qualify.sh "$WLLAMA_ROOT" "$work"
```

The script stages an isolated build and stops before packaging if either mean clock regresses on either workload. The [Console receipt](equivalence.json) binds the dependency graph to the code and observations. The [threaded witness](../../tools/dispatch/check.c) and Chromium trials supply the execution evidence.

## Decision on this host

Four fresh launches per image and workload gave the following means in seconds.

| Request | Deployed inference | Candidate inference | Deployed wall | Candidate wall |
|---|---:|---:|---:|---:|
| Eight generated tokens | 12.970 | 12.241 | 21.444 | 21.021 |
| 48 input positions, one output | 23.564 | 23.623 | 32.124 | 31.909 |

The 59 ms prompt difference is small compared with the run-to-run variation. Neither that difference nor the generation result establishes a general speedup. The existing per-clock admission rule retained the deployed module.

The 48-position launches all read 4,702,642,176 first-use bytes, zero repeat bytes and 40,669,308 proof bytes. The same 11,067 expert products served 44,952 column incidences. Each image consumed 11,604,590,592 routed coefficients and performed 47,135,588,352 routed multiply-accumulates. Larger retention cannot remove a first encounter within that workload. Generation did have repeat reads, averaging 74.51 MB for the control and 85.27 MB for the candidate.

The diagnostic prompt followed other requests in one instance. It read 4.159 GB after reusing 584.52 MB of resident operands from earlier requests. Its 26.934 seconds included 10.102 seconds inside gathers, 4.930 seconds between publication return and owner arrival, 1.148 seconds of additional owner wait at 1,323 descriptor drains and 10.753 seconds elsewhere. Eliminating just those waits would recover at most their observed duration with all other intervals fixed. During generation every projection fit a single descriptor. There were no intermediate drains to eliminate.

The [pinned ingress](../../tools/pins/ingress.mjs) already reserves the final destinations before I/O. Its explicit copies consumed 0.996 seconds in that diagnostic history. This nested counter cannot explain the whole gather interval. The next discriminating measurement is the time from the last necessary proof or read becoming ready to consumption in the final numerical layout. Resolve directly into a uniquely reserved destination when the source API permits it. Keep the destination unpublished until the proof succeeds, and preserve the immutable lease until all readers have joined. Compare the entire request including proof contention and displaced resident views. Bytes issued ahead of a request are still traffic.

The [stream](stream.json) delivered its first content in 43.56 seconds and finished in 61.99 seconds. The arithmetic in the returned Python lambda is correct. Its Markdown fences violate the requested bare-expression format. This local checkpoint test establishes delivery and comparison with the earlier text. It does not exercise first-time remote shard discovery. The [continuation](lifecycle.json) and [cancellation](withdraw.json) tests check replay, incremental extension and the surviving request independently.
