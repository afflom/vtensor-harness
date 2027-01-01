#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?control and candidate tree}")
for workload in generation prefill;do
  node tools/arrival/first/mirror.mjs "$work/control" "$work/candidate" "$workload" | jq -s . > "$work/results/mirror-$workload.json"
done
