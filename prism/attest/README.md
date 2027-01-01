# Browser verification under concurrent load

The browser can derive verification lanes from the intersection of available workers and the selected expert domain. Each auxiliary lane borrows its own verifier, reads a disclosed leaf, verifies the payload and transfers ownership to the requesting worker. Corruption prevents delivery. The owner keeps the ordered install barrier.

In Chromium each run evaluated the same 48 uncached positions and generated one token. The two execution orders produced the reference scores and identical checkpoint demand. The candidate reserved 917,504 additional bytes of verifier storage.

| Trial order | Released prefill | Parallel prefill | Released materialization | Parallel materialization |
|---|---:|---:|---:|---:|
| Parallel first | 58.48 s | 71.63 s | 23.38 s | 22.58 s |
| Released first | 84.55 s | 131.41 s | 31.34 s | 44.49 s |

A Linux inference request ran on the same host. The controls varied substantially. The measured change in materialization reversed sign, and neither order demonstrated an elapsed time improvement. The released worker remains in use. Cumulative hashing spans can overlap and are accounted separately from elapsed time.

[Observations](measurements.json) · [Prism dependency verification](equivalence.json)

Run `node tools/attest/verify.mjs prism/attest` to check the evidence. To repeat with the installed checkpoint, run `bash tools/attest/reproduce.sh VERIFIED_UI_SOURCE NEW_DIRECTORY`. The fixture records worker and module identities, scores and aggregate counters. Console verifies the dependency graph over commitments to these observations. Chromium supplies the numerical and timing evidence.
