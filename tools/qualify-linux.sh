#!/usr/bin/env bash
# Resolve a prepared release in an isolated checkout. The live service is
# never a trial worker. Keep the budget tied to observed workspace charges.
set -euo pipefail
cd "$(dirname "$0")/.."
tree=$(realpath "${1:?prepared browser build}")
control=$(realpath "${2:?control checkout}")
pages=$(realpath "${3:?deployed browser results}")
trace=$(realpath "${4:?deployed browser log}")
test "$control" != "$PWD"
# Include the Emscripten tools shipped beside the selected Binaryen build.
export PATH="$PATH:$(dirname "$(command -v wasm-dis)")/../emscripten"
command -v wasm-dis em++ >/dev/null
mkdir -p .local/qualification
exec 9>.local/qualification/lock
flock -n 9
for phase in measure teams listener; do
  grant=$(node --input-type=module - "$control" "$phase" <<'JS'
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {capacity} from './src/host/capacity.mjs';
const read=name=>JSON.parse(readFileSync(join(process.argv[2],'prism',name+'.json')));
const quote=Math.max(...read('worker-pair').map(r=>r.trial.memory.quote));
const observed=read('concurrent').observed;
const need=process.argv[3]==='measure'?quote:Math.max(observed.peakChargedBytes,quote);
if(!Number.isSafeInteger(need)||need<=0)throw Error('Missing physical capacity evidence');
console.error('Waiting for',process.argv[3],need,'bytes');
if(process.argv[3]!=='listener')while(need>capacity().bytes)await wait(1000);
console.log(need);
JS
)
  args=("$(command -v node)" tools/qualify-release.mjs "$phase" "$tree" "$control" "$pages" "$trace")
  if [[ $phase == listener ]]; then
    # The listener owns a new unit with its own memory grant. The observer
    # must stay outside that unit to attribute its cgroup charges correctly.
    MEMORY_GRANT="$grant" "${args[@]}"
  else
    systemd-run --user --wait --collect --pipe --working-directory="$PWD" \
      -p MemoryMax="$grant" -p MemorySwapMax=0 -p CPUWeight=idle --setenv=MEMORY_GRANT="$grant" \
      --setenv=PATH="$PATH" --setenv=npm_config_offline=true "${args[@]}"
  fi
done
