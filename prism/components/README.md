# Sharing the next browser prompt after an unrelated request

A previous terminal row should control execution order only where it has an actual dependency. The [scheduler](../../tools/components/site.mjs) preserves the dependency discovered when choosing a live successor. If no such edge exists, requests already waiting can establish their own chain. An independently requested terminal read can produce the exact input row required by a longer request.

The scheduler still favors exact waiting readers of a live row, followed by its actual extensions. It preserves the existing closed admission set, owner, tool and template identity, cache consent and cancellation checks. Scheduling cannot grant access. The numerical worker validates the actual state before reuse. Only one lease can advance the recurrent state. A failed or still running request cannot authorize a new reader.

## Chromium experiment

An unrelated one-position input settles. Two clients then disclose a 49-position prompt and its 48-position prefix, in that order. The previous scheduler evaluated both in full. The new scheduler evaluated the requested prefix once, then extended it by one position. All reported token IDs and probabilities match the independent controls.

| Trial | Host | Fresh positions | Checkpoint bytes | Both follow-ups | Total |
| --- | --- | ---: | ---: | ---: | ---: |
| 1 | Previous | 98 | 8,715,145,456 | 111.62 s | 128.53 s |
| 2 | Candidate | 50 | 5,339,943,152 | 89.77 s | 96.60 s |
| 3 | Candidate | 50 | 5,339,943,152 | 80.27 s | 85.90 s |
| 4 | Previous | 98 | 8,715,145,456 | 122.33 s | 126.58 s |

Each total starts after activation. Peak transfer workspace was 3,604,480 bytes in every run. These are local Chromium measurements under variable load with the installed checkpoint. Reader bytes measure neither physical disk reads nor network usage. The test exercises token-array prompts with a shared causal prefix. It does not establish simultaneous matrix execution across arbitrary chat sessions.

[Trials](trials.json) · [Worker verification](browser.json) · [Prism receipt](equivalence.json)

Use a clean checkout with the verified wllama UI tree and checkpoint. The reproduction command stages the built website in the checkout.

```sh
node tools/components/verify.mjs prism/components
bash tools/components/reproduce.sh "$prepared_ui" "$new_work_directory"
```
