# Acquiring a verified price before the first local execution

The [linked row comparison](../strip/README.md) found that measuring the alternatives could dominate executing the chosen program. The [earlier shared admission](../prices/README.md) already verified a complete tile once across workers, but still required every worker to run every ordinary program before comparing sustained times. A first local use was a scheduling obligation even when the provider already held a compatible price.

## Rule

The [compiler](../../tools/acquired/lower.mjs) derives an observed cost for each program, worker and geometry from the [indexed operand contract](../obligations/demand.mjs). The authority boundary includes the executable instance, row function identities, codec, width, storage strides, tile rows, live columns and output pitch. On a new binding a single claimant compares the numerical outputs of the admitted programs on the same live tile. Rank publication and borrow stay ordered. The existing reference program is authorized to resolve independent tiles while a claim is pending. No consumer may use a candidate price until verification and release publication complete.

Each acquired price describes one complete tile in milliseconds. Before a local execution it is the evidence available to that worker. When a selected program finishes its first useful local tile, the worker records that local duration independently. Subsequent measured durations refine its mean. The selector minimizes observed duration in declaration order over the same admitted programs. An unselected program retains its last evidence. No clock reading or threshold forces it to run. The policy can miss an improvement confined to an unselected program until new evidence becomes available.

This shares cost evidence only. The tile, ordered reduction, input activation, output and subsequent worker observations remain private. The [concurrency checks](../../test/browser-acquired.test.mjs) hold an owner during verification, exercise a different activation and a non-unit pitch, switch programs when measured costs change, and reject a mismatched witness.

## Measurement boundaries

The [diagnostic lifecycle](diagnostic.json) collects cumulative counts from the linked image at completion. A start is the first ordinary execution of a program on a worker binding following publication. A worker can start several programs as its measured costs change. Untried worker/program pairs have no local sustained observation. They are not necessarily missed opportunities or avoided work. The [accounting](../../tools/acquired/observe.mjs) separates required tiles from extra comparisons, rank formation and rank borrow. The old comparison count is a counterfactual for the same bindings. Its tiles can have different sizes. Program admission intervals are nested in total claimant service, and different claimants may execute concurrently.

The [fresh generation](generation.json) and [fresh prompt](prefill.json) comparisons use independent Chromium launches with identical local checkpoint shards. Each image runs first and second in paired trials. No diagnostic callback is installed during these measurements. The [existing decision](../../tools/joins/promote.mjs) prices mean inference and complete probe wall time independently for each task. All runs count. The comparison includes startup and teardown in wall time and excludes initial network discovery and model download. No calibration service, hash time or transport wait is added to wall time.

## Measured admission

The instrumented history recorded 960 worker bindings, 112 shared publications and 1,146,716 useful tile executions. The same bindings under the original rule would require 6,720 additional evaluations. This run performed 448. The numerical comparisons and rank operations accounted for those extra evaluations.

| Program | Initial service across all publications | Worker bindings starting local use | Subsequent executions |
| --- | ---: | ---: | ---: |
| Direct | 9.285 ms | 376 | 176,646 |
| Lookup | 694.620 ms | 0 | 0 |
| Compact | 5.075 ms | 941 | 965,867 |

Total claimant time was 724.640 ms, including the three rows of service above. The lookup program remained eligible throughout. An earlier [separate trial](../prices/diagnostic.json) reported 960 ordinary lookup executions in addition to admissions. That comparison describes how the policies differ. Its wall time does not enter the release decision.

The first request established nine shared bindings and the prompt later brought the total to 112. Exact replay consumed no additional numerical tiles. No position was clipped. The earlier [finite basis](../prices/basis.json) was independently reproduced, including 26,112 differential scores. Full request checks compare routed operand identities, numerical work, usage, output IDs and recorded leading scores. They do not compare all logits.

## Reproduction

Use the existing browser toolchain and authenticated local checkpoint. Supply the prepared Wllama release tree and a fresh scratch directory.

```sh
node --test test/browser-acquired*.test.mjs
node tools/acquired/verify.mjs prism/acquired
bash tools/acquired/qualify.sh "$WLLAMA_ROOT" "$(mktemp -d)"
```

The qualification script rebuilds the control and candidate, collects diagnostics, runs the uninstrumented comparisons, and checks the separate adjacent tile experiment. Packaging proceeds only for a candidate meeting the release criterion. Receipt verification also checks the asset digests of the selected site.

## Request measurements

| Workload | Clock | Deployed mean | Candidate mean | Candidate pair wins |
| --- | --- | ---: | ---: | ---: |
| One position, eight generated | Inference | 16.800 s | 15.758 s | 2 of 4 |
| One position, eight generated | Wall | 26.657 s | 25.858 s | 2 of 4 |
| 48 positions, one generated | Inference | 25.911 s | 26.384 s | 1 of 4 |
| 48 positions, one generated | Wall | 35.889 s | 36.470 s | 1 of 4 |

The [selection](selection.json) retains the existing [Pages assets](site.json). Generation improved in the mean, while prompt evaluation regressed on both clocks. Host contention varied across launches. Four pairs do not establish stable effects across hosts.

Each fresh prompt requested 4,743,311,484 reader bytes with no repeat expert reads. Both images evaluated 47,135,588,352 logical routed multiply-accumulates across 44,952 columns and 11,067 products. Peak reported runtime occupancy rose from 2,921,600,424 to 2,921,645,272 bytes. Peak transport was 3,604,480 bytes in both cases. These peaks can overlap. Reader counts do not establish physical disk traffic or process memory consumption.

## Pricing an unseen tile

A high initial quote can suppress a program whose sustained cost would be lower. The [adjacent tile experiment](tiles.json) uses authenticated checkpoint leaves, deterministic signed inputs, the linked row entry points, and the [dispatch dimensions](../dispatch/binding.json). For each of three operand geometries it measures each live column count through one complete tile. After comparing the programs on the first tile it reverses the execution order on the next, disjoint set of weight rows. The later result cannot participate in the earlier choice.

All three programs agreed on the output bytes for both tiles in both modules. Compact won both passes in all 48 cases per image. The candidate's first pass cost 128.00 ms across the 48 cases. On the second pass lookup took 116.81 ms, direct took 3.46 ms and compact took 1.68 ms. The comparison exercises one lane without Chromium worker contention. The direct starts in the live diagnostic demonstrate that the isolated winners cannot determine a universal ranking.

A subsequent design should distinguish the cost of verifying a numerical transformation from the cost of acquiring another timing observation. In particular, the first useful local observation may already be sufficient to displace a shared price. The measurements do not establish a global bound on the cost of an alternative that is never observed again.

## State and delivery

The [uninstrumented history](lifecycle.json) issued no additional reads on replay. On the same uncached 48-position prompt, prior computation supplied 599,908,352 resident expert bytes. The provider restored another 390,160,384 prior bytes without repeating their verification. This accounts for the reader difference separately from the unchanged routed work. The [cancellation check](withdraw.json) preserved the surviving request's scores and usage. The [streaming check](stream.json) returned the expected Python lambda, with first content at 27.29 s and completion at 40.74 s after activation. This is a single local stream, with no paired delivery clock.
