#!/usr/bin/env bash
# Run against an isolated service using the release's actual memory grant.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "${1:?prepared service}")
shift
node --input-type=module - "$tree" <<'JS'
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {schedule} from './tools/demand/stage.mjs';
const file=path=>join(process.argv[2],'tools',path+'.mjs');
writeFileSync(file('paired'),schedule(readFileSync(file('check-teams'),'utf8')));
JS
bytes=$(node --input-type=module <<'JS'
import {capacity} from './src/host/capacity.mjs';
import workers from './prism/worker-pair.json' with {type:'json'};
console.log(Math.min(capacity().bytes,Math.max(...workers.map(w=>w.trial.memory.quote))));
JS
)
systemd-run --user --wait --collect --pipe --working-directory="$tree" \
  -p MemoryMax="$bytes" -p MemorySwapMax=0 -p IOSchedulingClass=idle \
  --setenv=PATH="$PATH" "$(command -v node)" tools/paired.mjs "$@"
