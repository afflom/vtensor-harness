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
cp -a "$work/control" "$work/candidate"
node tools/joins/site.mjs "$work/candidate"
node tools/joins/trial.mjs "$work/control" "$work/candidate" generation | jq -s . > "$out/pairs.json"
node tools/joins/trial.mjs "$work/control" "$work/candidate" prefill | jq -s . > "$out/prefill.json"
node tools/joins/suite.mjs "$work/candidate" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/ready/stream.mjs "$work/candidate" "$out/stream.json"
node tools/joins/promote.mjs "$out"
node tools/pins/package.mjs "$work/candidate"
bash tools/equations/site.sh "$work/candidate"
