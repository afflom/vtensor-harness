#!/usr/bin/env bash
# Time from process spawn through actual delivery, in both orders. Apply
# exactly the same instrumentation to each version's own qualification tool.
set -euo pipefail
cd "$(dirname "$0")/../.."
control=$(realpath "${1:?RC 13 tree}")
candidate=$(realpath "${2:?RC 14 tree}")
parent=$(realpath "${3:?control executable}")
dest=$(realpath "${4:?new observations directory}")
bytes=$(node -p 'require("./prism/continuous/result.json").cold.observations[0].max')
for tree in "$control" "$candidate";do
  node --input-type=module - "$tree" <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const dir=join(process.argv[2],'tools');
let source=readFileSync(join(dir,'cold.mjs'),'utf8');
for(const [from,to] of [
  ['const api=spawn','const birth=performance.now();\nconst api=spawn'],
  ['const runner=spawn','const readyMs=performance.now()-birth;\n  const runner=spawn'],
  ['JSON.stringify({modelKappa,weights','JSON.stringify({readyMs,dispatchMs:start-birth,modelKappa,weights']
]){
  assert.equal(source.split(from).length,2);
  source=source.replace(from,()=>to);
}
writeFileSync(join(dir,'activation-trial.mjs'),source,{flag:'wx'});
JS
done
for side in control candidate; do
  if [[ $side == control ]];then order=(control candidate);else order=(candidate control);fi
  for run in "${order[@]}";do
    if [[ $run == control ]]; then tree=$control;bin=$parent;else tree=$candidate;bin=.local/prism;fi
    systemd-run --user --wait --collect --pipe --working-directory="$tree" \
      -p MemoryMax="$bytes" -p MemorySwapMax=0 -p IOSchedulingClass=idle \
      --setenv=PATH="$PATH" "$(command -v node)" tools/activation-trial.mjs "$bin" > "$dest/$side-$run.json"
  done
done
