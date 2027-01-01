#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
stage=tools/check-rank-rows.sh
export admission=$(realpath "${1:?compiled Console record}")
bash -c "$(sed '/^cp tools\/browser-ranks.rs/a node tools/rank-layout/lower.mjs "$d" "$admission" > "$d/layout.json"' "$stage")" "$stage"
