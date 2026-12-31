# Executing a disclosed chain of browser requests

A single recurrent worker can extend its state but cannot recover an arbitrary earlier position by deleting tokens. For three independent requests at positions 48, 50 and 49 on the same path, serving 50 first can force the worker to rebuild all 49 positions for the last client.

The [browser relation](../../src/prism/row-chain.mjs) first asks the existing scheduler which path to serve. It checks whether a waiting reader is an exact intermediate input on that path. The granted input, principal, consent, ordered token coordinates and template binding must match. The reader must leave the row available to its successor. Unrelated siblings and requests that might advance the row cannot act as intermediate reads. The worker rechecks physical eligibility. The set of waiting requests closes on settlement, so there is no delay to collect work.

## Chromium results

Each run starts a fresh browser worker. All three clients submit their requests together, each for one token and its five highest reported log probabilities. The two extensions use the actual winners from the [previous release](../prefix/trials.json). The worker, WASM and checkpoint are the same. Scores are compared by consumer, independently of dispatch order.

| Host | Fresh positions | Checkpoint GB | First sample | Both remaining samples after first | All three |
| --- | ---: | ---: | ---: | ---: | ---: |
| Previous | 99 | 8.91 | 46.40 s | 32.59 s | 78.99 s |
| Candidate | 50 | 5.20 | 80.95 s | 5.84 s | 86.78 s |
| Candidate | 50 | 5.20 | 37.04 s | 3.48 s | 40.52 s |
| Previous | 99 | 8.91 | 47.03 s | 24.76 s | 71.78 s |

The second and third requests together needed two new positions in each candidate run. All reported scores matched. After the first sample, the mean time to serve both remaining clients fell from 28.67 s to 4.66 s. Overall time averaged 75.39 s previously and 63.65 s on the candidate. The first comparison was slower overall. Qualification work was running on the same machine during part of this experiment. Four observations cannot establish a stable latency improvement.

The [measurements](trials.json) count checkpoint-reader traffic, including reads that the operating system may serve from memory. The [worker suite](browser.json) also covers startup, repeated inputs, sampling, extension and generation. Chromium used locally supplied checkpoint files. The trial does not include Pages model discovery or downloads and does not establish acceleration for unrelated prompts.

## Reproduction

Run `bash tools/chain/reproduce.sh "$prepared" "$work"` from a clean release checkout with the verified wllama tree and local checkpoint. This stages the Pages application. Run `node tools/chain/verify.mjs prism/chain` to check the generated site, measured host identities, ordered dependencies, scores and Prism Console receipt.
