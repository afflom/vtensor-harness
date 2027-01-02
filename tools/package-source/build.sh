#!/usr/bin/env bash
# Derive the Pages application from the same pinned loader as the local package.
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty work directory}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
ui="$work/control"
node tools/pins/package.mjs "$ui"
node tools/package-source/site.mjs "$ui"
bash tools/equations/site.sh "$ui"
cp config.json "$ui/examples/main/dist/"
