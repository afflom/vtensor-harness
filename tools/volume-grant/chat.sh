#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?qualified worker directory}")
pkg=$(realpath "${2:?offline model directory}")
out="$work/results"
node tools/volume-grant/held.mjs "$work"
node tools/volume-grant/chat.mjs "$out" commit
stage=tools/occupancy/run.sh
for order in first reverse;do
  bash -c "$(sed 's@tools/occupancy/verify.mjs@tools/volume-grant/chat.mjs@' "$stage")" "$stage" "$work" "$pkg" "$order"
done
node tools/volume-grant/chat.mjs "$out" issue
