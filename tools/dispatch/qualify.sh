#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama build}")
work=$(realpath "${2:?empty scratch directory}")
mkdir "$work/results"
out=$work/results
git cat-file blob "$(node -p "require('./prism/interleave/image.json').original")" > "$work/original.wasm"
bash tools/interleave/control.sh "$upstream" "$work"
bash tools/interleave/build.sh "$work/wasm"
bash tools/dispatch/build.sh "$upstream" "$work/wasm"
cp "$work/wasm/dispatch.json" "$out/binding.json"
stage=tools/successors/stage.sh
bash -c "$(sed "s@import {verifyModule} from './tools/worker-identity.mjs';@import {worker as verifyModule} from './tools/demand/outcomes.mjs';@" "$stage")" "$stage" "$upstream" "$work/ui"
for phase in access prefix chain origin idle components placement boundaries segments;do
  node "tools/$phase/site.mjs" "$work/ui"
done
node tools/segments/telemetry.mjs "$work/ui"
node tools/pins/site.mjs "$work/ui"
node tools/pins/telemetry.mjs "$work/ui"
for phase in extent-team loader ready joins;do node "tools/$phase/site.mjs" "$work/ui";done
cp "$work/wasm/esm/wasm/wllama.wasm" "$work/ui/esm/wasm/wllama.wasm"
bash tools/dispatch/measure.sh "$work/ui" "$work/wasm/incumbent.wasm" "$out"
node tools/dispatch/verify.mjs "$out" select
node tools/pins/package.mjs "$work/ui"
bash tools/equations/site.sh "$work/ui"
