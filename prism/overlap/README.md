# Independent numerical state publication on Linux

The [release compiler](../../tools/overlap/prepare.mjs) separates two events that the [previous provider](../cohort/README.md) waited for together. First the worker finishes exporting the numerical state and confirms the byte count and saved positions. Its own strict successor can then use the live state. A different worker needs the verified, committed representation. Verification, independent template evaluation and worker I/O no longer hold the provider-wide placement lock.

## Dependencies and physical lifetime

- The producer discloses its authority, template and history before scheduling a snapshot. When the complete recurrent cuts become known, a subscriber can compare its exact token coordinates against the available live and stored states. A pending save whose cut cannot improve that match does not delay the subscriber for serialization or verification.
- Identical concurrent producers share a write. Distinct writes reserve space under the placement lock, including space for the receipt. As the payload becomes physical the reservation shrinks. Materialized blocks are charged by the host. While a partial write is in progress the full payload reservation is conservative.
- Selection and pinning share a metadata transaction. Cancellation can withdraw a pending subscriber without revoking its producer. The worker owns an in-progress restore through the idle barrier. The receipt identity and backing generation are validated around restoration.
- After its final operation a temporary worker stops accepting workspace requests. Resident pages remain visible in host accounting. The provider retains the worker's swap liability until exit. This matters because Linux can release a process address space before Node handles its exit event.
- The original model, numerical worker, arithmetic laws and checkpoint formats are unchanged. The host binding changes. The browser continues using its [single recurrent slot](../successors/README.md).

## Verification

The [controlled interleaving](barriers.json) holds the worker save open. An unrelated owner, a mismatched token prefix and a withdrawing subscriber finish before the save does. The live extension starts before the proof is released. Only the matching independent restore waits for publication. Three publishers with two distinct numerical states need two physical writes. The [reader checks](../../tools/overlap/readers.mjs) exercise both arrival orders and both cancellation owners, then corrupt the private file and require rejection.

The [Linux lifetime test](../../tools/overlap/retirement.mjs) uses a real child after kernel teardown but before the exit callback. The [old lease](control.json) samples the missing address space, causing admission to throw. The [new lease](retirement.json) performs zero late samples and admits the other worker. Two early experimental runs lost their HTTP connection after concurrent delivery. A third completed. The lifetime failure was independently reproduced. We could not establish the exact cause of each dropped connection from the original logs.

A normal stop revokes the private continuation files. A reload transfers ownership instead. The [interruption test](cleanup.json) aborts a pending snapshot while a previous committed state exists. The operation reports cancellation and both old files are removed. The [HTTP upgrade trial](upgrade.json) separately uses the published RC 15 executable as the producer, reloads the service and verifies a real continuation. It repeats the exchange with the new streaming producer.

## Measured work on Linux x86-64

The [branch trial](branches.json) established a 77-position state in 18.22 seconds. Two different consumers then ran concurrently in 9.19 seconds total. Each evaluated 25 new positions in place of the 102 in its independent control. Both answers and reported scores matched. The 154 positions avoided count work after the root already existed. Including its construction, the shared run evaluated 127 positions versus 204. The controls ran serially in 18.32 and 16.44 seconds.

The [HTTP trial](upgrade.json) restored 87 positions from 134,550,900 bytes and evaluated 25 new positions in each follow-up. After readiness the follow-ups took 12.97 seconds across the executable change and 12.82 seconds across the streaming reload. The HTTP and [provider qualification](result.json) ran concurrently on the host. The following observations describe work under that load. They are not a controlled speed comparison with RC 15.

| Request | Isolated within the tested service | Overlapping within the tested service |
| --- | ---: | ---: |
| 48 input positions, 5 generated | 20.74 s | 23.85 s |
| 1 input position, 2 generated | 2.66 s | 6.68 s |

The fresh structured request took 38.81 seconds. Exact replay added 20.8 ms. A completed export can overlap proof work, but a worker already serializing its numerical state still has to finish the export. This release shares exact predecessors. It does not combine unrelated matrix products across worker address spaces.

## Reproduction

Start with the [RC 15 build inputs](../cohort/README.md), installed dependencies, the verified local model, a user systemd session and an authenticated RC 15 executable. Use a new work directory. The HTTP reload test creates its own private runtime and uses only the public fixture.

```sh
mkdir "$work"
bash tools/overlap/build.sh "$work/current" "$previous"
bash tools/overlap/qualify.sh "$work/current" "$work/results"
node tools/overlap/cleanup.mjs "$work/current" > "$work/results/cleanup.json"
node tools/overlap/upgrade.mjs "$work/current" "$previous" > "$work/results/upgrade.json"
node tools/overlap/verify.mjs "$work/results" issue
```

To replay the published [Console receipt](equivalence.json), run `node tools/overlap/verify.mjs prism/overlap`. To reconstruct the source tree, run `node tools/overlap/materialize.mjs "$new_directory"`. Test the full checkout with `node tools/qualify-release.mjs seal`.
