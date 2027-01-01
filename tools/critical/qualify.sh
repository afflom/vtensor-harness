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
node tools/critical/site.mjs "$work/candidate"
bash tools/critical/measure.sh "$work"
for variant in control candidate;do
  cp -a "$work/control" "$work/clock-$variant"
  node tools/critical/profile.mjs "$variant" "$work/clock-$variant"
  node tools/critical/probe.mjs "$variant" "$work" "$out/$variant.json"
done
node tools/critical/verify.mjs "$out" select
node tools/pins/package.mjs "$work/candidate"
bash tools/equations/site.sh "$work/candidate"
