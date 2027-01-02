# Prism Platform qualification

Start at the repository root with `node tools/platform/review.mjs`. This offline
preflight replays the target, application package and trial receipts, reconstructs the disclosed
occupancy bound and reports whether the selected worker is still current.
The Neon review runs it before consulting a peer and compares the evidence
with the public revision. The repository test suite runs it independently.
No timing trial or remote grant is requested by replay.

## Share prerequisites and keep authority local

The browser and the AArch64 board have distinct application models, APIs,
emissions and physical implementations. The compiler reads each declaration
and replays each guest's own admission operation. It addresses common standard
witnesses by kernel and standard ID. Only those prerequisites can be shared.
Model terms bind the model and emission. Realization terms additionally
require evidence of the linked implementation for that target.

The catalog witness is from Prism Console 1.64.0. Its 36 catalog entries
and 79 negative checks concern Console's catalog. The two pinned applications
reference six common standards and share admission kernel 7.9.0. Their
emissions retain their own specification versions. This check establishes
neither complete application conformance to every standard nor hardware
performance.

| Question | Evidence |
| --- | --- |
| Does each guest admit exactly its required facets? | Every one of 4,096 masks per guest |
| What happens when inputs disappear? | 304 false or missing input cases derived from the six browser operations and their grants |
| Can one linked image settle both targets? | The browser image resolves two terms. The board implementation and realization stay unresolved |
| How much changes on replay? | Repeating identical facts evaluates zero terms. Removing the browser link restores the prior dependency graph |

A real invocation must still supply its authorized observations. A test vector
never gives a running tab permission to read storage or export data. The
board used here is the revision in this repository. A Desktop checkout with
a different board or policy must supply its own evidence.

The preflight also joins the browser image to the existing shell receipt.
It reconstructs the 296 declared resources, including the direct responses
and the packed image, and checks the service worker against the same site
identity. These resources cover the application shell. Checkpoint weights
have their own provenance and are outside this count.

## Development sequence

1. Identify a missing dependency or failed outcome in the preflight. Separate
   proof of eligibility to prepare from authority to execute. Give the
   compiler a rule over declared inputs, including negative cases.
2. Reuse the shared proof program. Add an adapter only for genuinely new
   physical observations. Withhold evidence in turn and inspect which terms
   remain unresolved. A different target cannot supply a missing grant.
3. For a changed physical realization, prove simultaneous placement,
   ownership and numerical agreement. Record independent counts for
   computation, occupancy and reader traffic. Compare wall time and visible
   output in both execution orders before promotion.
4. Preserve a rejected comparison with its selected worker. See the
   [browser comparison](../debt/README.md) for an example.

Run `node tools/platform/verify.mjs` to replay only the platform graph.
For a reviewed change, obtain the current `prism_verify_standards` witness
through Prism Console and compare it with `standards.json`. Review changes
before replacing that input. Run `node tools/platform/verify.mjs "$EMPTY" issue`
with an empty output directory. Issuance compares the pinned catalog with
Console and checks the new graph receipt. Inspect the changed bindings and
residual terms before accepting the new records. Ordinary replay never
rewrites a receipt.
