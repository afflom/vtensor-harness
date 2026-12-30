#!/usr/bin/env bash
# Use the public release's measured envelopes, including for cold activation.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "${1:?prepared native workspace required}")
out="${2:?new evidence directory required}"
mkdir "$out"
out=$(realpath "$out")
for trial in cold teams; do
  bytes=$(node --input-type=module - "$trial" <<'JS'
import workers from './prism/worker-pair.json' with {type:'json'};
import {capacity} from './src/host/capacity.mjs';
const envelope=workers.map(({trial})=>trial.memory.quote);
const bound=process.argv[2]==='cold'?Math.min(...envelope):Math.max(...envelope);
if(!Number.isSafeInteger(bound)||bound<=0||capacity().bytes<bound)throw Error('Insufficient host capacity');
console.log(bound);
JS
)
  if [[ $trial == cold ]]; then
    args=(tools/cold.mjs .local/prism)
  else
    args=(tools/check-teams.mjs)
  fi
  systemd-run --user --wait --collect --pipe --working-directory="$tree" \
    -p MemoryMax="$bytes" -p MemorySwapMax=0 -p CPUWeight=idle -p IOSchedulingClass=idle \
    --setenv=PATH="$PATH" "$(command -v node)" "${args[@]}" > "$out/$trial.json"
done
node tools/workspace/verify.mjs "$tree" "$out"
