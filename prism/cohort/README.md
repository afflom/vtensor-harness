# One numerical predecessor, independent continuations

The [Linux release compiler](../../tools/cohort/prepare.mjs) extends the [RC 14 service](../activation/README.md). The numerical worker, weights, checkpoint ABI, tokenizer, supported context and browser build are unchanged. The [Console receipt](equivalence.json) binds the numerical contract, the prior release, restart tests and the independent [branch measurements](branches.json).

## When the work is shared

Once an authorized request has settled and the worker is idle, the provider resolves the recurrent cuts and the full terminal state. A terminal state is a complete candidate even when the worker reports no intermediate forks. The original worker keeps its live state. The provider can also prepare a private serialized replica for other workers. Neither the final sampled token nor the emitted text is a substitute for a numerical checkpoint.

The runtime accepts only a proper extension of a complete cut. It checks the model, executable binding, authority, template and exact token prefix. Each consumer computes its own suffix and samples independently. The restore path pins the receipt until its own worker finishes. Overlapping readers of the same file share verification and check the physical file generation on each side of restoration. The last reader releases the proof. An interrupted consumer does not cancel another reader's restore.

The [controlled interleaving check](../../tools/cohort/check.mjs) holds two physical restores open, cancels one and requires the other to complete. It rejects cross-owner, changed-template, opted-out and mismatched-coordinate requests for the replica. It then mutates the private fixture and requires a fresh integrity failure before another worker can read it.

## Measurements

The [two-worker trial](../../tools/cohort/trial.mjs) starts a separate packaged service, asks for one score position and extends the same settled exchange with two different questions. Both calls run concurrently. Each comparison runs independently with prompt reuse disabled.

| Branch | Cached positions | New positions | Concurrent request | Fresh positions | Independent request | Answer |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| First | 77 | 25 | 19.14 s | 102 | 42.34 s | 8 |
| Second | 77 | 25 | 18.88 s | 102 | 54.51 s | 3 |

The pair took **19.14 s** after the original exchange. Initial service readiness took 19.27 s and the original answer took another 35.56 s. Both returned token and reported log-probability digests matched their independent controls. The two continuations resolved 154 previously evaluated positions out of 204. The independent requests ran sequentially. Their sum is unsuitable as a concurrent latency baseline. This fixture does not measure sustained generation or all vocabulary scores.

## Costs and scope

A temporary replica uses available storage and cannot evict committed histories. An existing numerical coordinate needs no second temporary copy. A subsequent settled claim retires its predecessor's disposable replica unless a reader still needs it or a handoff has promoted it. Once write and restore measurements exist, the provider compares estimated transfer time for the actual extent with observed evaluation time. The initial observation can still cost a write for a branch nobody requests. This is a local estimate. It does not predict future demand.

Slot serialization and publication still occupy the placement queue. Restores run outside that queue. An admitted restore reads its own private numerical state. No activation or state is transferred between unrelated browser heaps. This release does not combine the distinct matrix products of unrelated requests into a single traversal.

## Reproduce

From a checkout with the release dependencies, authenticated RC 14 executable and checkpoint available, run the following in a fresh work directory. The qualification uses the existing user systemd runner and Prism Console.

```sh
bash tools/cohort/build.sh "$work/current" "$previous"
bash tools/cohort/qualify.sh "$work/current" "$work/results"
node tools/cohort/trial.mjs "$work/current/.local/prism" > "$work/results/branches.json"
node tools/cohort/verify.mjs "$work/results" issue
```

Replay published evidence locally with `node tools/cohort/verify.mjs prism/cohort`.
