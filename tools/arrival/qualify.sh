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
mkdir -p "$work/split/results"
ln -s "$work/control" "$work/split/control"
cp -a "$work/control" "$work/split/candidate"
bash tools/arrival/measure.sh "$work/split" tools/arrival
mv "$work/split/results" "$out/residual"
cp -a "$work/control" "$work/candidate"
bash tools/arrival/measure.sh "$work" tools/arrival/first
bash tools/arrival/balance.sh "$work"
node tools/arrival/verify.mjs "$out" select
node tools/pins/package.mjs "$work/candidate"
bash tools/equations/site.sh "$work/candidate"
