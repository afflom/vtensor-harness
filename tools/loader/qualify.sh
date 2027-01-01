#!/usr/bin/env bash
# Recreate the released startup and lift only fixed-frame addressing.
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama source tree}")
work=$(realpath "${2:?empty scratch directory}")
out=$work/results
mkdir "$out"
stage=tools/successors/stage.sh
bash -c "$(sed "s@import {verifyModule} from './tools/worker-identity.mjs';@import {worker as verifyModule} from './tools/demand/outcomes.mjs';@" "$stage")" "$stage" "$source" "$work/control"
for phase in access prefix chain origin idle components placement boundaries segments;do
  node "tools/$phase/site.mjs" "$work/control"
done
node tools/segments/telemetry.mjs "$work/control"
node tools/pins/site.mjs "$work/control"
node tools/pins/telemetry.mjs "$work/control"
node tools/extent-team/site.mjs "$work/control"
node tools/loader/trace.mjs "$work/control" "$work/control.json"
node tools/loader/catalog.mjs "$work/control.json" "$out/catalog.json"
cmp "$out/catalog.json" prism/loader/catalog.json
cp -a "$work/control" "$work/candidate"
node tools/loader/site.mjs "$work/candidate"
node tools/loader/trace.mjs "$work/candidate" "$work/candidate.json"
node tools/loader/proof.mjs "$work/control.json" "$work/candidate.json" "$out/coordinates.json"
cmp "$out/coordinates.json" prism/loader/coordinates.json
node tools/loader/trial.mjs "$work/control" "$work/candidate" | jq -s . > "$out/pairs.json"
node tools/loader/refuse.mjs "$work/candidate" "$out/refused.json"
node tools/loader/suite.mjs "$work/candidate" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/interleave/stream.mjs "$work/candidate" "$out/stream.json"
node tools/pins/package.mjs "$work/candidate"
bash tools/equations/site.sh "$work/candidate"
