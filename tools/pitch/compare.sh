#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?staged browser pair}")
image=$(realpath "${2:?Prism image}")
map=$(realpath "${3:?verified metadata}")
out="$work/results"
export XDG_DATA_HOME="$work/empty"
index=0
for side in control candidate candidate control candidate control control candidate;do
  index=$((index+1))
  dir="$out/stream-$index"
  mkdir "$dir"
  cp prism/volume/pin.json "$dir/"
  if [[ $side = control ]];then entry=volume;else entry=pitch;fi
  node --import ./tools/pitch/clock.mjs "tools/$entry/probe.mjs" "$work/$side" "$dir" "$image" "$map" stream
  jq -c -s --arg side "$side" '{side:$side, mount:.[0].mountMs,ready:.[1].readyMs,first:.[2].firstMs,total:.[2].totalMs}' \
    "$dir/stream-mount.json" "$dir/clocks.json" "$dir/stream.json"
done
