# Keeping executable rows through a provider change

The [Qwen trial](projection-handoff.json) used a fresh 40-layer text graph, the [compiled row guest](equations-trunk.json) and a separately authorized projection memory. The first session evaluated the 13-token dialogue prefix and saved the causal state. Its authority then expired. The second session acquired new evidence for the [phase guest](planes-trunk.json) and recovered the causal state from 684 extents. Only then did it receive the eight-token follow-up.

The original activation provider never received the follow-up. The two providers used distinct executable and authority identities. The storage owner, model source, row program and process remained alive. The experiment measures a provider handoff within a process. The [cold control](frontier.md) starts a different process, where the previous projection memory is unavailable.

| Work after the first turn | Cold restoration | Retained projection memory |
| --- | ---: | ---: |
| Restore 66,529,768 state bytes | 0.677 s | 0.741 s |
| Process the follow-up | 20.688 s | 17.422 s |
| Evaluate the predicted token | 2.498 s | 1.969 s |
| Sum of those measured calls | 23.863 s | 20.132 s |
| Model bytes delivered for follow-up | 3,378,924,288 | 504,706,176 |
| Model bytes delivered for prediction | 99,028,992 | 63,160,320 |
| Follow-up projection products | 11,583 | 11,583 |
| Prediction projection products | 1,475 | 1,475 |

The second cold observation took 26.098 s with the same byte counts. These timings show why a price is specific to the measured placement and resource conditions. They are insufficient for a general speed claim. Retaining weights reduced checkpoint delivery by 83.7% across the follow-up and prediction, compared with cold restoration. Reader traffic includes authentication edges. It does not measure disk activity.

In the recorded retained run, opening the model and binding the graph took 465 ms. The first provider's admission took 43 ms, the prefix took 32.537 s and saving its numerical state took 1.254 s. Replacement admission took 16 ms. These costs are separate from the three measured calls above. Both resumed boundaries matched all 496,640 native binary32 scores, causal keys, predicted tokens and projection counts. The checkpoint vocabulary decoded the tokens to a space and the digit 5. This checks the same public completion as the cold trial. It does not exercise the OpenCode GUI or browser chat.

## Authority and physical lifetime

The [inference family](../src/prism/inference.mjs) accepts a storage grant as its third argument. The owner supplies a scope, a capacity in bytes, an abort signal and a synchronous authorization function. This grant is independent of permission to run a graph or to restore a conversation. The normal session issuer still has to cover every binding and numerical obligation. Without storage authority, closing the host releases its operands.

The [execution family](../src/prism/transition.mjs) derives the storage identity from the scope, verification mode, graph subject, contraction profile and projection program digest. The grant owner checks that identity together with the new provider, authority and requested capacity on each acquisition. The first successful admission establishes the executable. Replacements can use a different activation executable. An incompatible row program requires an independently admitted physical realization. Source invalidation or storage revocation disposes of the old one.

Each projection memory has a single execution owner at a time. All streams of that owner share the same charged pool. Session closure releases streams, recurrent frames, causal payloads, temporary activation products, idle work buffers and pending demands. The owner checks that no live causal claims remain before parking the row guest. Its surviving representations remain individually subject to the existing retirement cost model. A smaller grant forces retirement before execution. Returning to a larger grant allows new demands to reconstruct missing rows. A failed authority or integrity check never triggers a retry through another implementation.

The handoff retained 3,906,560,000 mapped weight bytes and 3,913,605,632 total charged bytes across the first session boundary. The follow-up had 12,408 row or constant reuses and zero complete result hits. Its new projection bytes entered the guest directly, with zero staged bytes. The final session released all causal state. Revoking the storage grant left zero charged or mapped resident bytes. These counters exclude process overhead and do not imply that a JavaScript engine returned its entire linear memory to the OS immediately.

## Reproduction

Use the same native reference directories as in [the cold control](frontier.md). Run the two experiments separately on the prepared host. The driver checks the public token inputs and independently generated native score files before reporting.

```sh
node tools/projection-handoff.mjs "$WLLAMA_BUILD" "$work/prompts/${prefix%% *}" "$work/prompts/${full%% *}" > "$work/handoff.json"
node test/decoder-admission.test.mjs
node test/projection-handoff.test.mjs
```

The [admission tests](../test/decoder-admission.test.mjs) exercise dense Muse execution, client revocation, authority changes, incompatible offers, smaller capacity and source invalidation. The [report tests](../test/projection-handoff.test.mjs) reconstruct the two Qwen evidence sets and compare the resulting addresses, observations and OpenTelemetry spans to the cold control.
