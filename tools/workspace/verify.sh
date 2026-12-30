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
// Keep the original cold pressure trial. For simultaneous execution the
// measured large scope is an upper bound. The live ledger must still
// prove both workers can be admitted, and the trial must show overlap.
if(!envelope.length||!envelope.every(n=>Number.isSafeInteger(n)&&n>0))throw Error('Invalid worker evidence');
const cold=Math.min(...envelope);
const available=capacity().bytes;
if(available<cold)throw Error('Insufficient host capacity');
console.log(process.argv[2]==='cold'?cold:Math.min(available,Math.max(...envelope)));
JS
)
  if [[ $trial == cold ]]; then
    args=(tools/cold.mjs .local/prism)
  else
    args=(tools/check-teams.mjs)
  fi
  echo "$trial MemoryMax=$bytes" >&2
  systemd-run --user --wait --collect --pipe --working-directory="$tree" \
    -p MemoryMax="$bytes" -p MemorySwapMax=0 -p IOSchedulingClass=idle \
    --setenv=PATH="$PATH" "$(command -v node)" "${args[@]}" > "$out/$trial.json"
done
node tools/workspace/verify.mjs "$tree" "$out"
