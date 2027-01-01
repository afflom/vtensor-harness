#!/usr/bin/env bash
# Reconstruct the verified loader before specializing the route owner.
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
node tools/loader/site.mjs "$work/control"
node tools/ready/site.mjs "$work/control"
node tools/joins/site.mjs "$work/control"
cp -a "$work/control" "$work/candidate"
node tools/leaf-join/site.mjs "$work/candidate"
bash tools/leaf-join/measure.sh "$work"
bash tools/leaf-join/phase-build.sh "$work"
node tools/leaf-join/phase-run.mjs "$work" "$out/phases.json"
node tools/leaf-join/verify.mjs "$out" select
node tools/pins/package.mjs "$work/candidate"
bash tools/equations/site.sh "$work/candidate"
