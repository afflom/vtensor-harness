# Outstanding proof dependencies

Of 7,947 open claims, 5,317 have no further derivation recorded and 2,630 have a conditional rule. 0 depend on an unresolved cycle.

Each row groups conclusions by their complete set of outstanding prerequisite kinds. The verifier requires evidence at every referenced coordinate. These counts do not establish correctness or estimate latency.

| Conditional conclusion | Required together | Claims |
|---|---|---:|
| relative return | callee frame + entry and exception authority + live write exclusion + memory authority | 272 |
| return target | callee frame + entry and exception authority + live write exclusion + memory authority | 272 |
| control and exception sites | callee frame + entry and exception authority + live write exclusion + memory authority | 225 |
| stack separation | callee frame + entry and exception authority + live write exclusion + memory authority | 225 |
| return target | entry and exception authority | 107 |
| relative return | entry and exception authority + live write exclusion + memory authority | 96 |
| return target | entry and exception authority + live write exclusion + memory authority | 96 |
| control and exception sites | entry and exception authority | 73 |
| control and exception sites | entry and exception authority + exception or system effect + external frame effect | 70 |
| relative return | exception or system effect + external frame effect | 70 |
| return target | entry and exception authority + exception or system effect + external frame effect | 70 |
| relative return | callee frame + entry and exception authority + indirect targets + memory authority | 65 |
| return target | callee frame + entry and exception authority + indirect targets + memory authority | 65 |
| relative return | callee frame + entry and exception authority + memory authority | 57 |
| return target | callee frame + entry and exception authority + memory authority | 57 |
| control and exception sites | callee frame + entry and exception authority + memory authority | 55 |
| stack separation | callee frame + entry and exception authority + memory authority | 55 |
| control and exception sites | entry and exception authority + live write exclusion + memory authority | 48 |
| stack separation | entry and exception authority + live write exclusion + memory authority | 48 |
| control and exception sites | callee frame + entry and exception authority + indirect targets + memory authority | 42 |
| stack separation | callee frame + entry and exception authority + indirect targets + memory authority | 42 |
| return target | entry and exception authority + relative return | 33 |
| relative return | callee frame + entry and exception authority + indirect targets + live write exclusion + memory authority | 32 |
| return target | callee frame + entry and exception authority + indirect targets + live write exclusion + memory authority | 32 |
| control and exception sites | callee frame + entry and exception authority + indirect targets + live write exclusion + memory authority | 29 |
| stack separation | callee frame + entry and exception authority + indirect targets + live write exclusion + memory authority | 29 |
| callee frame | entry and exception authority + live write exclusion + memory authority | 26 |
| control and exception sites | exception or system effect | 22 |
| relative return | entry and exception authority + memory authority | 22 |
| return target | entry and exception authority + memory authority | 22 |
| control and exception sites | entry and exception authority + exception or system effect + indirect targets + relative return | 16 |
| control and exception sites | entry and exception authority + memory authority | 16 |
| control and exception sites | indirect targets | 16 |
| relative return | callee frame + entry and exception authority + external frame effect + live write exclusion + memory authority | 16 |
| return target | callee frame + entry and exception authority + external frame effect + live write exclusion + memory authority | 16 |
| stack separation | entry and exception authority + memory authority | 16 |
| control and exception sites | callee frame + entry and exception authority + external frame effect + live write exclusion + memory authority | 15 |
| stack separation | callee frame + entry and exception authority + external frame effect + live write exclusion + memory authority | 15 |
| control and exception sites | entry and exception authority + exception or system effect | 14 |
| relative return | exception or system effect | 14 |
| return target | entry and exception authority + exception or system effect | 14 |
| control and exception sites | entry and exception authority + relative return | 9 |
| control and exception sites | entry and exception authority + exception or system effect + relative return | 8 |
| relative return | callee frame + entry and exception authority + exception or system effect + live write exclusion + memory authority | 8 |
| return target | callee frame + entry and exception authority + exception or system effect + live write exclusion + memory authority | 8 |
| control and exception sites | exception or system effect + indirect targets | 7 |
| control and exception sites | callee frame + entry and exception authority + exception or system effect + live write exclusion + memory authority | 6 |
| stack separation | callee frame + entry and exception authority + exception or system effect + live write exclusion + memory authority | 6 |
| relative return | entry and exception authority + exception or system effect + live write exclusion + memory authority | 5 |
| return target | entry and exception authority + exception or system effect + live write exclusion + memory authority | 5 |
| callee frame | entry and exception authority + memory authority | 4 |
| relative return | entry and exception authority + external frame effect + live write exclusion + memory authority | 4 |
| return target | entry and exception authority + external frame effect + live write exclusion + memory authority | 4 |
| callee frame | entry and exception authority + exception or system effect + memory authority | 3 |
| control and exception sites | entry and exception authority + exception or system effect + live write exclusion + memory authority | 3 |
| signed prefix safety | absolute contribution bound | 3 |
| stack separation | entry and exception authority + exception or system effect + live write exclusion + memory authority | 3 |
| control and exception sites | callee frame + entry and exception authority + exception or system effect + external frame effect + live write exclusion + memory authority | 2 |
| control and exception sites | entry and exception authority + external frame effect + live write exclusion + memory authority | 2 |
| relative return | callee frame + entry and exception authority + exception or system effect + external frame effect + live write exclusion + memory authority | 2 |
| return target | callee frame + entry and exception authority + exception or system effect + external frame effect + live write exclusion + memory authority | 2 |
| stack separation | callee frame + entry and exception authority + exception or system effect + external frame effect + live write exclusion + memory authority | 2 |
| stack separation | entry and exception authority + external frame effect + live write exclusion + memory authority | 2 |
| control and exception sites | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| control and exception sites | entry and exception authority + external frame effect | 1 |
| relative return | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| relative return | external frame effect | 1 |
| return target | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| return target | entry and exception authority + external frame effect | 1 |
| stack separation | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |

## Shared prerequisites

These figures count dependent conclusions only. The intersection identifies relationships that must be resolved together in this graph. It grants no proof credit.

| Prerequisite | Dependent claims | Requiring this alone | Always required alongside |
|---|---:|---:|---|
| absolute contribution bound | 3 | 3 | — |
| callee frame | 1,656 | 0 | entry and exception authority + memory authority |
| entry and exception authority | 2,497 | 180 | — |
| exception or system effect | 364 | 36 | — |
| external frame effect | 295 | 1 | — |
| indirect targets | 375 | 16 | — |
| live write exclusion | 1,556 | 0 | entry and exception authority + memory authority |
| memory authority | 2,081 | 0 | entry and exception authority |
| relative return | 66 | 0 | entry and exception authority |

## No further derivation recorded

| Required proof | Claims |
|---|---:|
| instruction refinement | 967 |
| resource and settlement | 967 |
| memory authority | 858 |
| physical transition | 440 |
| indirect targets | 416 |
| callee frame | 375 |
| live write exclusion | 338 |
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
