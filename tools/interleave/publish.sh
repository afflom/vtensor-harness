#!/usr/bin/env bash
# Stage the already qualified browser artifact and attach the new receipt
# to the production and decoder flows using the existing sealing procedure.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?measured browser scratch directory}")
ui=$work/ui
out=prism/interleave
for name in control lifecycle coordinates instructions image orders withdraw stream; do
  cp "$work/results/$name.json" "$out/"
done
node tools/pins/package.mjs "$ui"
bash tools/equations/site.sh "$ui"
bash pages/stage.sh "$ui"
node tools/interleave/verify.mjs "$out" issue
bash tools/interleave/seal.sh
