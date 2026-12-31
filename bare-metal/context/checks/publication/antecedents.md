# Outstanding proof dependencies

Of 7,733 open claims, 5,117 have no further derivation recorded and 2,616 have a conditional rule. 0 depend on an unresolved cycle.

Each row groups conclusions by their complete set of outstanding prerequisite kinds. The verifier requires evidence at every referenced coordinate. These counts do not establish correctness or estimate latency.

| Conditional conclusion | Required together | Claims |
|---|---|---:|
| relative return | callee frame + entry and exception authority + live write exclusion + memory authority | 273 |
| return target | callee frame + entry and exception authority + live write exclusion + memory authority | 273 |
| control and exception sites | callee frame + entry and exception authority + live write exclusion + memory authority | 226 |
| stack separation | callee frame + entry and exception authority + live write exclusion + memory authority | 226 |
| return target | entry and exception authority | 128 |
| relative return | entry and exception authority + live write exclusion + memory authority | 96 |
| return target | entry and exception authority + live write exclusion + memory authority | 96 |
| control and exception sites | entry and exception authority | 94 |
| relative return | callee frame + entry and exception authority + indirect targets + memory authority | 65 |
| return target | callee frame + entry and exception authority + indirect targets + memory authority | 65 |
| relative return | callee frame + entry and exception authority + memory authority | 57 |
| return target | callee frame + entry and exception authority + memory authority | 57 |
| control and exception sites | callee frame + entry and exception authority + memory authority | 55 |
| stack separation | callee frame + entry and exception authority + memory authority | 55 |
| control and exception sites | entry and exception authority + live write exclusion + memory authority | 48 |
| stack separation | entry and exception authority + live write exclusion + memory authority | 48 |
| control and exception sites | callee frame + entry and exception authority + indirect targets + memory authority | 42 |
| control and exception sites | entry and exception authority + exception or system effect + external frame effect | 42 |
| relative return | exception or system effect + external frame effect | 42 |
| return target | entry and exception authority + exception or system effect + external frame effect | 42 |
| stack separation | callee frame + entry and exception authority + indirect targets + memory authority | 42 |
| return target | entry and exception authority + relative return | 33 |
| relative return | callee frame + entry and exception authority + indirect targets + live write exclusion + memory authority | 32 |
| return target | callee frame + entry and exception authority + indirect targets + live write exclusion + memory authority | 32 |
| control and exception sites | callee frame + entry and exception authority + indirect targets + live write exclusion + memory authority | 29 |
| stack separation | callee frame + entry and exception authority + indirect targets + live write exclusion + memory authority | 29 |
| callee frame | entry and exception authority + live write exclusion + memory authority | 26 |
| control and exception sites | indirect targets | 23 |
| control and exception sites | exception or system effect | 22 |
| relative return | entry and exception authority + memory authority | 22 |
| return target | entry and exception authority + memory authority | 22 |
| control and exception sites | entry and exception authority + exception or system effect | 21 |
| relative return | exception or system effect | 21 |
| return target | entry and exception authority + exception or system effect | 21 |
| control and exception sites | entry and exception authority + relative return | 17 |
| control and exception sites | entry and exception authority + indirect targets + relative return | 16 |
| control and exception sites | entry and exception authority + memory authority | 16 |
| relative return | callee frame + entry and exception authority + external frame effect + live write exclusion + memory authority | 16 |
| return target | callee frame + entry and exception authority + external frame effect + live write exclusion + memory authority | 16 |
| stack separation | entry and exception authority + memory authority | 16 |
| control and exception sites | callee frame + entry and exception authority + external frame effect + live write exclusion + memory authority | 15 |
| stack separation | callee frame + entry and exception authority + external frame effect + live write exclusion + memory authority | 15 |
| relative return | callee frame + entry and exception authority + exception or system effect + live write exclusion + memory authority | 8 |
| return target | callee frame + entry and exception authority + exception or system effect + live write exclusion + memory authority | 8 |
| external frame effect | exception or system effect | 7 |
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
| control and exception sites | entry and exception authority + external frame effect + live write exclusion + memory authority | 2 |
| stack separation | entry and exception authority + external frame effect + live write exclusion + memory authority | 2 |
| control and exception sites | callee frame + entry and exception authority + exception or system effect + external frame effect + live write exclusion + memory authority | 1 |
| control and exception sites | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| control and exception sites | entry and exception authority + external frame effect | 1 |
| relative return | callee frame + entry and exception authority + exception or system effect + external frame effect + live write exclusion + memory authority | 1 |
| relative return | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| relative return | external frame effect | 1 |
| return target | callee frame + entry and exception authority + exception or system effect + external frame effect + live write exclusion + memory authority | 1 |
| return target | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |
| return target | entry and exception authority + external frame effect | 1 |
| stack separation | callee frame + entry and exception authority + exception or system effect + external frame effect + live write exclusion + memory authority | 1 |
| stack separation | callee frame + entry and exception authority + exception or system effect + memory authority | 1 |

## Shared prerequisites

These figures count dependent conclusions only. The intersection identifies relationships that must be resolved together in this graph. It grants no proof credit.

| Prerequisite | Dependent claims | Requiring this alone | Always required alongside |
|---|---:|---:|---|
| absolute contribution bound | 3 | 3 | — |
| callee frame | 1,656 | 0 | entry and exception authority + memory authority |
| entry and exception authority | 2,497 | 222 | — |
| exception or system effect | 273 | 50 | — |
| external frame effect | 207 | 1 | — |
| indirect targets | 375 | 23 | — |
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
| source derivation | 240 |
| exception or system effect | 142 |
| facet realization | 96 |
| semantic refinement | 88 |
| launcher effects | 64 |
| external frame effect | 61 |
| relative return | 33 |
| packaged operand | 15 |
| entry and exception authority | 7 |
| literal exclusion | 7 |
| absolute contribution bound | 3 |

See the [full inventory](obligations.md) for the linked scope and reproduction commands.
