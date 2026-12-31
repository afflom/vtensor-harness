# Reusing the last browser row after idle

The browser can finish an input before any follow-ups arrive. Its worker can still hold the verified numerical row. Previously, with an empty queue, the scheduler had discarded the raw prompt and lost the ability to recognize which later requests were continuations.

The [compiled relation](../../src/prism/row-idle.mjs) retains the position count beside the existing frontier identity. It retains no additional raw token array while idle. When independent consumers compete, the scheduler can use an authorized consumer's prefix to reconstruct that coordinate for the duration of the decision. Owner, template, ordered history, consent, positions and exact tokens must agree. An exact waiting reader takes precedence. The [existing scheduler](../origin/README.md) orders compatible extensions and the worker verifies actual numerical state before use. Failed or cancelled grants confer no reuse.

## Chromium observations

The first request finishes with no waiters. Two independent follow-ups then arrive together, longest first. The coding fixture uses 48, 50 and 49 input positions. With the prior host the last request needs an earlier recurrent state that the worker has already advanced past. Resolving the 49-position request first lets each follow-up advance just one position. All winners and reported probabilities matched the reference.

| Order | Host | First request | Both follow-ups after first delivery | Total | Fresh positions after first delivery | Checkpoint bytes after first delivery |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | Previous | 104.40 s | 73.80 s | 178.20 s | 51 | 4,211,892,800 |
| 2 | Idle row | 72.91 s | 16.31 s | 89.23 s | 2 | 501,506,624 |
| 3 | Idle row | 131.28 s | 12.09 s | 143.37 s | 2 | 501,506,624 |
| 4 | Previous | 57.70 s | 46.62 s | 104.32 s | 51 | 4,211,892,800 |

The follow-up interval was shorter in both orders. The total was longer in the reverse pair because the first request took longer. The change applies only after that request. Checkpoint reads across all three requests fell from 8,914,546,928 to 5,204,160,752 bytes. The smaller input fixture evaluated three fresh positions instead of five and read 827,868,000 bytes in both runs.

These are local checkpoint reader counts and post-activation timings with other Linux, browser and VM workloads on the same machine. Physical disk traffic, online model discovery and general long-form throughput require separate measurements.

[Measurements](trials.json) · [Worker lifecycle](browser.json) · [Console receipt](equivalence.json)

Run `node tools/idle/verify.mjs prism/idle` at this release. To generate fresh observations and stage the site in a clean checkout, use `bash tools/idle/reproduce.sh "$prepared_ui" "$new_work_directory"`.
