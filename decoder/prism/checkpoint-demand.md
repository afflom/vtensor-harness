# Checkpoint admission and continuation

The shared [extent plan](../src/prism/extents.mjs) checks the pinned catalog and separates each shard into fixed intervals and indexed operands. The browser reads the fixed intervals as a concatenated Blob. The [comparison reader](../src/prism/checkpoint.mjs) streams the same intervals from stable descriptors through the existing SIMD verifier. The GGUF decoder reads headers from those descriptors. The imported parameter graph, operand addresses, binding and ordered expert intervals must match before execution.

## Measured work

One local [Node and WASM run](checkpoint-trial.json) used the five positions of the public arithmetic fixture and its own prediction as the next input. Each guest reproduced every one of the 248,320 binary32 logits per evaluated boundary, the greedy token and the successor address. The reference came from [the independent native executable](../tools/prompt-reference.cpp). A repeated fixture controls numerical behavior. It cannot establish chat latency on unseen requests.

| Phase | Seconds | Model bytes read through the file API | Newly verified expert bytes |
| --- | ---: | ---: | ---: |
| Open addressed checkpoint and interpret layout | 6.19 | 5,104,676,160 | 0 |
| Fresh guest, prompt and continuation | 16.35 | 3,124,089,792 | 1,280,679,936 |
| Second fresh guest including state retention | 15.07 | 3,124,089,792 | 0 |
| Open independent process checkpoint and interpret layout | 7.05 | 5,104,676,160 | 0 |
| Restore and evaluate continuation | 4.42 | 2,250,774,432 | 407,371,776 |

The full SHA-256 control took 42.17 seconds for verification and layout import. It hashed all 18,543,226,176 bytes and read headers separately. Addressed admission hashed 5,054,344,512 fixed bytes, including the header region, and requested 50,331,648 header bytes during parsing. The first execution checked 3,015 selected leaves. An unselected corrupt leaf remains undetected until requested. The control ran last, with a potentially warmer filesystem cache. Both the verification algorithm and coverage differ.

The first guest spent 13.51 seconds on prefill and 2.78 seconds on the next step. These observations omit UI, tokenization and delivery. The second guest reused proofs on the same lease while reading every required byte again. Its costs include retention, so the elapsed difference cannot isolate the value of proof reuse.

The new process opened its own descriptors. The private test authority granted a single continuation root. Restoration took 0.73 seconds, with zero projection products and zero model reads during restoration itself. It consumed 66,318,550 bytes from the state store. The next step used 1,475 products. Process launch, graph construction and guest setup outside the measured intervals are excluded. File API counters do not measure physical drive traffic. The test grants no access to production conversations.

## Lifetime and limits

Full leaves go straight to the supplied destination. For partial first reads the verifier streams the complete leaf and copies only the overlap. The dedicated verifier and its input scratch require 192,512 bytes. This grant excludes JavaScript metadata, temporary header buffers, catalog decoding, the separate global payload verifier and guest capacity. The startup scan yields at each verifier chunk. Synchronous graph reads require an isolated worker or equivalent provider.

The reader relies on a trusted, stable read lease. The local adapter checks device, inode, size, modification and change timestamps before and after accesses. A mismatch, invalid digest, short read, cancellation or close revokes the lease. These checks do not make writable files immutable. Proofs never transfer to a new descriptor by digest alone. The supervisor's full-shard grants are separate. The archived OpenTelemetry attributes distinguish transported bytes, verified bytes, I/O time, hashing and scheduling delay. Times overlap the measured phase and must not be added to it.

## Reproduction

Run from the project root with the prepared build and authenticated checkpoint described in [numerical continuity](numerical-continuity.md). Use an empty private results directory. The first command builds the native oracle and writes the score files. The second uses a private temporary store and deletes it after the child exits.

```sh
bash tools/check-prompt.sh "$WLLAMA_BUILD" "$RESULTS"
node tools/checkpoint-trial.mjs "$WLLAMA_BUILD" "$RESULTS" > checkpoint-trial.json
node --test test/checkpoint-demand.test.mjs test/checkpoint-lease.test.mjs test/paging.test.mjs
```

The [interleaved trial](execution-family.md) exercises the same reader for Qwen and an independent source for the Muse layer. This evidence covers the comparison executor. It does not establish native service, browser UI or embedded performance.
