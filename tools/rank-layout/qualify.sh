#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
upstream=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty scratch directory}")
stage=tools/rank-layout
bash tools/residual/control.sh "$upstream" "$work"
bash "$stage/build.sh" "$work"
bash "$stage/measure.sh" "$work"
bash "$stage/confirm.sh" "$work"
bash tools/residual/diagnose.sh "$upstream" "$work"
node "$stage/peers.mjs" "$work/control" "$work/results" >"$work/results/peers.json"
node "$stage/verify.mjs" "$work/results" issue
node "$stage/report.mjs" "$work/results" > "$work/results/README.md"
