#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama source tree}")
work=$(realpath "${2:?empty work directory}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
ui="$work/control"
node tools/pins/package.mjs "$ui"
cp src/prism/volume.mjs "$ui/"
node tools/shell/lower.mjs "$ui"
bash tools/equations/site.sh "$ui"
cp config.json "$ui/examples/main/dist/"
mkdir "$work/site"
bash tools/shell/stage.sh "$ui" "$work/site" > "$work/results/compiled.json"
