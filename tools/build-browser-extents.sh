#!/usr/bin/env bash
# Use the exact sealed comparison worker, including the same return policy.
set -euo pipefail
cd "$(dirname "$0")/.."
bash tools/build-browser-resident.sh "$@"
out=$(realpath "${3:?output directory}")
patch --batch --fuzz=0 "$out/src/prism/placement.mjs" < tools/browser-extents.patch
(cd "$out" && node pages/bind-worker.mjs)
