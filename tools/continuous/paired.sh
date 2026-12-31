#!/usr/bin/env bash
# Run both execution orders with identical cgroup limits and real model data.
set -euo pipefail
cd "$(dirname "$0")/../.."
parent=$(realpath "${1:?materialized control}")
child=$(realpath "${2:?qualified candidate}")
out=$(realpath "${3:?output directory}")
bytes=$(node --input-type=module <<'JS'
import {capacity} from './src/host/capacity.mjs';
import workers from './prism/worker-pair.json' with {type:'json'};
console.log(Math.min(capacity().bytes,Math.max(...workers.map(w=>w.trial.memory.quote))));
JS
)
for tree in "$parent" "$child"; do
  node --input-type=module - "$tree" <<'JS'
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
const root=join(process.argv[2],'tools');
let source=readFileSync(join(root,'check-teams.mjs'),'utf8');
for(const [match,to] of [
    ['const verified=','const launched=performance.now();\nconst verified='],
    ['const runtime=','const authenticated=performance.now();\nconst runtime='],
    ['const pool=sequences','const activated=performance.now();\n    const pool=sequences'],
    ['const trial={...verified,','const trial={startup:{verifyMs:authenticated-launched,activateMs:activated-authenticated},...verified,']
]){
  assert.equal(source.split(match).length,2);
  source=source.replace(match,()=>to);
}
writeFileSync(join(root,'continuous-trial.mjs'),source,{flag:'wx'});
JS
done
for order in control candidate; do
  if [[ $order == control ]]; then sequence=(control candidate);else sequence=(candidate control);fi
  for side in "${sequence[@]}"; do
    if [[ $side == control ]]; then tree=$parent;else tree=$child;fi
    systemd-run --user --wait --collect --pipe --working-directory="$tree" \
      -p MemoryMax="$bytes" -p MemorySwapMax=0 -p IOSchedulingClass=idle \
      --setenv=PATH="$PATH" "$(command -v node)" tools/continuous-trial.mjs > "$out/$order-$side.json"
  done
done
