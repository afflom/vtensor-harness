#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "${1:?qualified diagnostic tree}")
fixture=${2:?published workload}
shift 2
bytes=$(node --input-type=module <<'JS'
import {capacity} from './src/host/capacity.mjs';
import workers from './prism/worker-pair.json' with {type:'json'};
console.log(Math.min(capacity().bytes,Math.max(...workers.map(w=>w.trial.memory.quote))));
JS
)
systemd-run --user --wait --collect --pipe --working-directory="$tree" \
  -p MemoryMax="$bytes" -p MemorySwapMax=0 -p IOSchedulingClass=idle \
  --setenv=PATH="$PATH" "$(command -v node)" "$PWD/tools/arrivals/measure.mjs" "$fixture" "$@"
