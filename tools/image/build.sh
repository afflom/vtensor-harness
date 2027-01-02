#!/usr/bin/env bash
# Build from the same control as the sealed volume trial.
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
volume=$(realpath "${2:?immutable Prism volume}")
map=$(realpath "${3:?directory with catalog.json and headers.bin}")
destination=$(realpath -m "${4:?new package directory on the volume filesystem}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
ui="$work/control"
node tools/pins/package.mjs "$ui"
node tools/image/site.mjs "$ui"
bash tools/equations/site.sh "$ui"
node tools/image/pack.mjs "$ui" "$volume" "$map" "$destination"
