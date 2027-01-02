#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
pkg=$(realpath "${2:?verified model folder}")
work=$(realpath "${3:?empty work directory}")
sources=$(realpath "${4:?original checkpoint directory}")
test -z "$(ls -A "$work")"
out="$work/results"
bash tools/shell/build.sh "$upstream" "$work"
node tools/headers/control.mjs "$work"
cp -a "$work/control" "$work/candidate"
node tools/occupancy/lower.mjs "$work/candidate" > "$out/binding.json"
bash tools/headers/site.sh "$work"
probe(){
  node tools/occupancy/probe.mjs "$work" "$1" "$2" "$out/$1-$2.json" "$pkg"
}
probe candidate prefill
probe control prefill
probe candidate lifecycle
bash tools/occupancy/run.sh "$work" "$pkg" first
node tools/occupancy/verify.mjs "$out" commit
bash tools/occupancy/run.sh "$work" "$pkg" reverse
probe control lifecycle
probe candidate gap
probe candidate damage
probe control stream
probe candidate stream
node tools/image/stream-check.mjs "$sources" "$pkg" > "$out/projection.json"
node tools/occupancy/settle.mjs "$out" issue
