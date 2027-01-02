#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama source}")
context=$(realpath "${2:?matching bare-metal context}")
volume=$(realpath "${3:?materialized Prism image}")
weights=$(realpath "${4:?checkpoint header source directory}")
work=$(realpath "${5:?empty work directory}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
python3 -B tools/volume/export.py "$context" "$volume" "$weights" "$work/map"
out=$work/results
node tools/volume/link.mjs "$work/map" >"$out/pin.json"
cp src/prism/volume.mjs "$work/control/"
cp prism/linear-use/selection.json "$out/"
# All image-specific files needed by the inference process are in the
# sealed directory, header data and physical volume.
for mode in lifecycle stream withdraw damage;do
  XDG_DATA_HOME="$work/empty" node tools/volume/probe.mjs "$work/control" "$out" "$volume" "$work/map" "$mode"
done
node tools/volume/verify.mjs "$out" prepare
node tools/volume/verify.mjs "$out" issue
node tools/volume/verify.mjs "$out"
