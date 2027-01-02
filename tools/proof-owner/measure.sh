#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?isolated browser tree}")
package=$(realpath "${2:?model directory}")
out="$work/results"
probe(){
  local id=$1-$2-$3
  node tools/proof-owner/probe.mjs "$work" "$2" "$3" "$out/$id.json" "$package"
}
for phase in forward reverse; do
  arms=(candidate control)
  if [[ $phase == reverse ]]; then arms=(control candidate); fi
  for task in prefill stream; do
    for arm in "${arms[@]}"; do probe "$phase" "$arm" "$task"; done
  done
done
for task in gap damage lifecycle; do probe check candidate "$task"; done
