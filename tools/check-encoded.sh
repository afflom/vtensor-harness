#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
build=${1:?prepared wllama directory}
headers=${2:?Node include directory containing node_api.h}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
bash tools/build-encoded.sh "$work" "$headers"
node tools/encoded-trajectory.mjs "$build" "$work" .local/build/native/build/bin > "$work/comparison.json"
cmp "$work/comparison.json" prism/encoded-comparison.json
echo 'Verified encoded activation trajectory and state transitions'
