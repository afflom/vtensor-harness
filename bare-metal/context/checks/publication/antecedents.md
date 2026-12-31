# Outstanding proof dependencies

Of 7,609 open claims, 5,327 have no further derivation recorded and 2,282 have a conditional rule. 0 depend on an unresolved cycle.

Each row groups conclusions by their complete set of outstanding prerequisite kinds. The verifier requires evidence at every referenced coordinate. These counts do not establish correctness or estimate latency.

| Conditional conclusion | Required together | Claims |
|---|---|---:|
| relative return | callee frame + memory authority + stack separation | 269 |
| return target | callee frame + entry and exception authority + memory authority + stack separation | 269 |
| control and exception sites | callee frame + entry and exception authority + memory authority + stack separation | 241 |
| return target | entry and exception authority | 107 |
| relative return | memory authority + stack separation | 88 |
| return target | entry and exception authority + memory authority + stack separation | 88 |
| relative return | callee frame + entry and exception authority + memory authority | 80 |
| return target | callee frame + entry and exception authority + memory authority | 80 |
| control and exception sites | entry and exception authority | 73 |
| control and exception sites | callee frame + entry and exception authority + memory authority | 71 |
| stack separation | callee frame + entry and exception authority + memory authority | 71 |
| control and exception sites | entry and exception authority + exception or system effect + external frame effect | 70 |
| relative return | exception or system effect + external frame effect | 70 |
| return target | entry and exception authority + exception or system effect + external frame effect | 70 |
| relative return | callee frame + entry and exception authority + indirect targets + memory authority | 65 |
| return target | callee frame + entry and exception authority + indirect targets + memory authority | 65 |
| control and exception sites | callee frame + entry and exception authority + indirect targets + memory authority | 42 |
| stack separation | callee frame + entry and exception authority + indirect targets + memory authority | 42 |
| return target | entry and exception authority + relative return | 33 |
| relative return | callee frame + indirect targets + memory authority + stack separation | 30 |
| return target | callee frame + entry and exception authority + indirect targets + memory authority + stack separation | 30 |
| control and exception sites | callee frame + entry and exception authority + indirect targets + memory authority + stack separation | 29 |
| control and exception sites | exception or system effect | 22 |
| control and exception sites | entry and exception authority + memory authority + stack separation | 20 |
| relative return | callee frame + external frame effect + memory authority + stack separation | 17 |
| relative return | entry and exception authority + memory authority | 17 |
| return target | callee frame + entry and exception authority + external frame effect + memory authority + stack separation | 17 |
| return target | entry and exception authority + memory authority | 17 |
| control and exception sites | callee frame + entry and exception authority + external frame effect + memory authority + stack separation | 16 |
| control and exception sites | entry and exception authority + exception or system effect + indirect targets + relative return | 16 |
| control and exception sites | indirect targets | 16 |
| control and exception sites | entry and exception authority + memory authority | 15 |
| stack separation | entry and exception authority + memory authority | 15 |
| control and exception sites | entry and exception authority + exception or system effect | 14 |
| relative return | exception or system effect | 14 |
| return target | entry and exception authority + exception or system effect | 14 |
| control and exception sites | entry and exception authority + relative return | 9 |
| control and exception sites | entry and exception authority + exception or system effect + relative return | 8 |
| control and exception sites | exception or system effect + indirect targets | 7 |
| control and exception sites | callee frame + entry and exception authority + exception or system effect + memory authority + stack separation | 6 |
| relative return | callee frame + exception or system effect + memory authority + stack separation | 6 |
| return target | callee frame + entry and exception authority + exception or system effect + memory authority + stack separation | 6 |
| signed prefix safety | absolute contribution bound | 3 |
| control and exception sites | callee frame + entry and exception authority + exception or system effect + external frame effect + memory authority + stack separation | 2 |
| relative return | callee frame + exception or system effect + external frame effect + memory authority + stack separation | 2 |
| relative return | exception or system effect + memory authority + stack separation | 2 |
| relative return | indirect targets + memory authority + stack separation | 2 |
| return target | callee frame + entry and exception authority + exception or system effect + external frame effect + memory authority + stack separation | 2 |
| return target | entry and exception authority + exception or system effect + memory authority + stack separation | 2 |
| return target | entry and exception authority + indirect targets + memory authority + stack separation | 2 |
| control and exception sites | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| control and exception sites | entry and exception authority + external frame effect | 1 |
| control and exception sites | entry and exception authority + external frame effect + memory authority + stack separation | 1 |
| relative return | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| relative return | external frame effect | 1 |
| relative return | external frame effect + memory authority + stack separation | 1 |
| return target | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| return target | entry and exception authority + external frame effect | 1 |
| return target | entry and exception authority + external frame effect + memory authority + stack separation | 1 |
| stack separation | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |

## Shared prerequisites

These figures count dependent conclusions only. The intersection identifies relationships that must be resolved together in this graph. It grants no proof credit.

| Prerequisite | Dependent claims | Requiring this alone | Always required alongside |
|---|---:|---:|---|
| absolute contribution bound | 3 | 3 | — |
| callee frame | 1,462 | 0 | memory authority |
| entry and exception authority | 1,732 | 180 | — |
| exception or system effect | 337 | 36 | — |
| external frame effect | 272 | 1 | — |
| indirect targets | 346 | 16 | — |
| memory authority | 1,733 | 0 | — |
| relative return | 66 | 0 | entry and exception authority |
| stack separation | 1,149 | 0 | memory authority |

## No further derivation recorded

| Required proof | Claims |
|---|---:|
| instruction refinement | 967 |
| resource and settlement | 967 |
| memory authority | 858 |
| physical transition | 440 |
| indirect targets | 416 |
| callee frame | 408 |
| stack separation | 315 |
| exception or system effect | 313 |
| source derivation | 240 |
| facet realization | 96 |
| external frame effect | 90 |
| semantic refinement | 88 |
| launcher effects | 64 |
| relative return | 33 |
| packaged operand | 15 |
| entry and exception authority | 7 |
| literal exclusion | 7 |
| absolute contribution bound | 3 |

See the [full inventory](obligations.md) for the linked scope and reproduction commands.
