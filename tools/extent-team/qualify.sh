#!/usr/bin/env bash
# Rebuild from the authenticated Wllama source and the deployed SIMD image.
# The historical UI and the new UI share only their dependency tree.
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared control sources}")
work=$(realpath "${2:?empty scratch directory}")
out=$work/results
mkdir "$out"
node tools/extent-team/catalog.mjs "$out/catalog.json"
cmp "$out/catalog.json" prism/extent-team/catalog.json
stage=tools/successors/stage.sh
bash -c "$(sed "s@import {verifyModule} from './tools/worker-identity.mjs';@import {worker as verifyModule} from './tools/demand/outcomes.mjs';@" "$stage")" "$stage" "$source" "$work/control"
for phase in access prefix chain origin idle components placement boundaries segments;do
  node "tools/$phase/site.mjs" "$work/control"
done
node tools/segments/telemetry.mjs "$work/control"
node tools/pins/site.mjs "$work/control"
node tools/pins/telemetry.mjs "$work/control"
cp -a "$work/control" "$work/candidate"
node tools/extent-team/site.mjs "$work/candidate"
node tools/extent-team/trial.mjs "$work/control" "$work/candidate" | jq -s . > "$out/pairs.json"
node tools/extent-team/startup.mjs "$work/control" "$work/candidate" | jq -s . > "$out/startup.json"
node tools/extent-team/chromium.mjs "$work/candidate" "$out/chromium.json"
node tools/extent-team/suite.mjs "$work/candidate" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/pins/package.mjs "$work/candidate"
bash tools/equations/site.sh "$work/candidate"
