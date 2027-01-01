#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
original=$(realpath "${1:?verified control Wllama tree}")
work=$(realpath -m "${2:?new scratch directory}")
mkdir "$work" "$work/results"
# Reconstruct the historical control. Its two digests must still match
# the original activation evidence, independent of today's live worker.
stage=tools/successors/stage.sh
grep -Fqx "import {verifyModule} from './tools/worker-identity.mjs';" "$stage"
for build in control candidate; do
  bash -c "$(sed "s@import {verifyModule} from './tools/worker-identity.mjs';@import {worker as verifyModule} from './tools/demand/outcomes.mjs';@" "$stage")" "$stage" "$original" "$work/$build"
  for phase in access prefix chain origin idle components placement boundaries segments;do
    node "tools/$phase/site.mjs" "$work/$build"
  done
  node tools/segments/telemetry.mjs "$work/$build"
done
node tools/pins/site.mjs "$work/candidate"
node tools/pins/telemetry.mjs "$work/candidate"
node tools/pins/suite.mjs "$work/candidate" "$work/results/lifecycle.json"
node tools/pins/trial.mjs "$work/control" "$work/candidate" | jq -s . > "$work/results/pairs.json"
node tools/pins/withdraw.mjs "$work/candidate" "$work/results/withdraw.json"
node --test test/browser-pins.test.mjs
node tools/pins/package.mjs "$work/candidate"
bash tools/equations/site.sh "$work/candidate"
bash pages/stage.sh "$work/candidate"
node tools/pins/verify.mjs "$work/results" issue
