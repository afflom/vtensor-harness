#!/usr/bin/env bash
# Both sides use the identical, previously admitted volume and catalog.
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
image=$(realpath "${2:?physical Prism volume}")
map=$(realpath "${3:?private directory with catalog.json and headers.bin}")
work=$(realpath "${4:?empty work directory}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
cp src/prism/volume.mjs "$work/control/"
cp -a "$work/control" "$work/candidate"
node tools/pitch/site.mjs "$work/candidate"
out="$work/results"
probe(){
  local dir="$out/$1"
  mkdir "$dir"
  cp prism/volume/pin.json prism/linear-use/selection.json "$dir/"
  XDG_DATA_HOME="$work/empty" node tools/pitch/probe.mjs "$work/candidate" "$dir" "$image" "$map" "$1"
}
probe lifecycle
bash tools/pitch/compare.sh "$work" "$image" "$map"
probe withdraw
probe damage
node tools/pitch/verify.mjs "$out" prepare
node tools/pitch/verify.mjs "$out" issue
node tools/pitch/verify.mjs "$out"
