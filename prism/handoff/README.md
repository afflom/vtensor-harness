# When is a verified operand usable?

The [prior dispatch experiment](../dispatch/README.md) found 4.703 GB of distinct first-use operands for 48 input positions. This experiment isolates one possible source of delay between disclosing a coordinate and receiving its bytes. Both browser builds use the same numerical WASM, proof program, original checkpoint, admitted transport frontier, reservations and publication barrier.

## Execution contract

The [compiler](../../tools/handoff/definition.mjs) contracts an immutable range read, its proof and a transfer on the same exclusive worker grant. The indexed demand must share one support and both bytes and proof must remain live until return. The lane can own only one pending job. Its [FileReaderSync](https://developer.mozilla.org/en-US/docs/Web/API/FileReaderSync/readAsArrayBuffer) reads just the selected Blob slice. The owner keeps its asynchronous reads and its ability to accept replies from other workers. Verification of an already placed shared view uses the existing shared path.

The worker transfers the same buffer it proved. The owner checks the pending identifier, size, digest and service receipt. It retains sole authority over the destination and its publication. Neither the full file nor a pointer into a live numerical view goes to the reader. A failed read or validation fails the grant. Termination invalidates a late reply. An in-progress synchronous read cannot service another message until it returns. This strategy still allocates an ArrayBuffer and retains the transfer and final placement costs.

## Fresh requests

Four independent Chromium launches per image and workload occupy both orders of each adjacent pair. Inference starts after readiness. Wall time also includes startup and teardown. All measurements use local checkpoint files, excluding first-time remote discovery and download. The [decision](selection.json) keeps the individual pairs, signed differences and means obtained by omitting each pair in turn. The omission analysis has no vote in admission.

| Mean seconds | Deployed inference | Candidate inference | Deployed wall | Candidate wall |
|---|---:|---:|---:|---:|
| [48 input positions](prefill.json) | 25.418 | 24.361 | 33.579 | 32.475 |
| [Eight generated tokens](generation.json) | 11.960 | 12.282 | 20.072 | 20.261 |

Prompt inference was faster in two pairs. Omitting the pair containing the 35.13 second control yields a 0.95 second disadvantage. The worker had no eligible dedicated reads in the generation trials. Both generation clocks regressed, so the deployed worker remains selected. The trials support neither a general acceleration claim nor a causal attribution of generation variance to synchronous reading.

Each prompt used 8,898 dedicated jobs and the same total reader traffic of 4,743,311,484 bytes across all paths. For the candidate, cumulative dedicated read service averaged 29.98 seconds, verification 5.12 seconds and issue through response 70.69 seconds. These times sum worker observations that run concurrently. The difference includes dispatch, message delivery and waiting to receive a reply. It cannot be subtracted from inference latency.

## Reproduce

Use the prepared browser tree, repository history, local model shards and Chromium installation required by [the release control](../joins/README.md).

```sh
node --test test/browser-handoff*.test.mjs
node tools/handoff/verify.mjs prism/handoff
work=$(mktemp -d)
bash tools/handoff/qualify.sh "$WLLAMA_ROOT" "$work"
```

Qualification writes the raw runs to the scratch tree. A negative decision stops packaging. The [Console receipt](equivalence.json) binds the compiler, selected assets, [continuation](lifecycle.json), [cancellation](withdraw.json), [stream](stream.json) and diagnostic evidence. Timing and numerical evidence come from Chromium. The compared numerical outputs are the returned token IDs and scores.

## Where the time goes after computation

A [separate probe](../../tools/handoff/clock.mjs) uses one shared integer per verification team. Each worker increments it after computing the payload digest and immediately before posting its reply. At admission of the next proof batch the owner reads that counter and its own count of accepted replies. The counter is reset only after the owner has checked every reply. It grants no authority and does not participate in the production worker or the selection trials.

| One fresh prompt per instrumented image | [Deployed strategy](control.json) | [Candidate strategy](candidate.json) |
|---|---:|---:|
| Dedicated jobs | 8,898 | 8,898 |
| Digests computed by batch entry | 7,941 | 8,041 |
| Replies processed by batch entry | 0 | 0 |
| Batches with all digests computed | 850 of 1,323 | 874 of 1,323 |
| Time through last accepted reply in those batches | 0.876 s | 1.088 s |
| Time through last accepted reply in remaining batches | 0.739 s | 0.649 s |

These are disjoint owner intervals from batch entry through the last accepted dedicated reply. The intervals include any other work performed on that owner. They measure neither idle time nor a guaranteed saving. The prompt took 19.62 and 22.51 seconds respectively in these diagnostic launches. The event counter establishes when digest computation finished relative to demand. It cannot determine whether a message was already enqueued, or how long the browser and owner took individually to deliver it.

The next comparison should separate completion of the digest, transfer of the bytes and permission to consume them. An independently reserved, provider-charged range could receive a proof before the current numerical readers drain. An active view cannot be overwritten. Any additional buffer, proof of source identity, cancellation fence and displacement must participate in the same request measurement. The observed delivery intervals explain only part of total latency.

The local [coding stream](stream.json) delivered its first content at 31.84 seconds and finished at 45.83 seconds. The lambda computes the requested result but the Markdown fences still violate the bare-expression format.
