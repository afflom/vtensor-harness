# Native workspace admission under competing demand

**Decision.** Keep the v0.7.48 allocator. The proposed [change](candidate.diff) counts clean inactive file pages as reclaimable when sizing the primary workspace. A larger grant consumed headroom for another causal sequence even when the original graph already processed every position in one execution.

Two runs used the published coding vector, fresh processes, the same verified checkpoint, no prompt cache, and the order control, candidate, candidate, control. Only the context translation unit changed. The rebuilt control library matched the packaged library byte for byte. Each sample completed all 48 input positions in one graph and matched the release's winning token and five reported log probabilities. Each trial requested one output token to check the numerical result. These observations do not measure the quality of a complete answer or sustained generation.

| Trial | Library | Mean elapsed | Mean physical reads | Mean workspace mapped | Peer admissions in replay |
| --- | --- | ---: | ---: | ---: | ---: |
| First | Release | 86.23 s | 4.46 GB | 4.10 GB | 8/8 |
| First | Candidate | 63.16 s | 3.82 GB | 7.28 GB | 0/8 |
| Repeat | Release | 12.36 s | 1.83 GB | 4.31 GB | 5/8 |
| Repeat | Candidate | 8.20 s | 0 B | 6.75 GB | 2/8 |

The host was also serving an independent request during the first comparison. The repeat began with the service idle. Processes share the kernel page cache. Both candidate processes in the repeat recorded zero physical reads, while the first control read 3.66 GB. These timings cannot establish a speedup. Linux process read counters exclude page-cache hits. Mapped workspace describes reserved address space. The samples distinguish it from resident and swapped pages.

For each trial the report replays both measured placements per library against each of four observed host snapshots using the provider's own admission function. This tests sensitivity to the available bytes and thread count. The eight decisions per library are counterfactual calculations. No clients were started by the replay. Lost peer admission occurred on four snapshots in the first trial and three in the repeat.

## Disclosed demand

A separate experiment used the released runtime. An allocator inquiry with the exact disclosed input width priced the graph at 738,726,976 bytes in both trials. It performed no token evaluation. The primary received that byte grant and the normal scheduler admitted a second worker. Both executing workers kept the full 1,048,576-position logical context. The test exercised short inputs only.

| Trial | Inquiry | One-position response | 48-position response | Both leases released |
| --- | ---: | ---: | ---: | ---: |
| First | 1.22 s | 5.98 s | 18.91 s | 19.17 s |
| Repeat | 0.71 s | 3.75 s | 16.73 s | 16.86 s |

Delivery and release times start when the pair enters the scheduler, after verification, inquiry and primary startup. Both workers held six threads concurrently and matched their respective numerical fixtures with zero cached positions. These timings use different execution conditions from the single-worker comparison. The experiment establishes feasibility for disclosed inputs. It does not change live reservation policy or demonstrate an OpenCode latency improvement.

## Reproduction

Run from the repository root.

```sh
node tools/workspace/report.mjs
node --test test/workspace-trial.test.mjs
```

Each [first](receipt.json) and [repeat](repeat/receipt.json) Console receipt binds the fixture, model, runtime, proposed change, observations and derived decision. Console verified dependency closure. Numerical and physical checks run locally. Only operation IDs, content addresses, edges and flow controls went to Console.

On a prepared Linux checkout with matching local build objects, checkpoint, Node dependencies, cgroup v2 and a user systemd manager, reproduce the comparison in a new directory.

```sh
bash tools/workspace/measure.sh .local/workspace-trial
```

The script rebuilds the two libraries using the existing local CMake recipes and removes its temporary build tree on exit. It keeps only the observations and inputs in the requested directory. A second argument may specify a trusted local change to the allocator patch. Review it before running native code. A fresh comparison exits unsuccessfully on lost admission, even if every score matches. Activation and verification errors also fail the run. The released worker can exhaust its workspace after checkpoint verification in a constrained cgroup. A failed startup produces no numerical result and cannot count as a successful comparison.

## Production qualification check

The separate [teams trial](../teams.json) used the ordinary release launch with no experimental grant. One activation failed during native context initialization with `Prism workspace exhausted`. Repeating the same command with the same 8,085,807,104-byte cgroup limit admitted both workers. The available capacity sample at that admission was 7,707,484,160 bytes. The first worker mapped 3,236,499,456 bytes of workspace. A memory limit alone cannot establish the capacity available after verification.

The one-position input generated two tokens in 8.98 seconds while the 48-position input generated five in 35.43 seconds. Both complete output digests matched their isolated runs and the previous release observations. The failed activation is excluded from these response times. A reliable fix must account for reclaimable verification pages while reserving workspace for actual demand across consumers.
