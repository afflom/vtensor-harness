#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:?new build directory required}
export NODE_LICENSE=${NODE_LICENSE:-"$PWD/.local/build/node-LICENSE"}
test -s "$NODE_LICENSE"
parent=$(realpath "${2:?RC 12 executable required}")
node tools/subwords/materialize.mjs "$tree"
node --input-type=module - "$parent" "$tree" <<'JS'
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {host} from './tools/stream/host.mjs';
import baseline from './prism/subwords/result.json' with {type:'json'};
host(readFileSync(process.argv[2]),join(process.argv[3],'.local/build/native/build/bin'),baseline.build);
JS
cd "$tree"
node tools/continuous/prepare.mjs
NODE_OPTIONS="--import=$PWD/tools/stream/inputs.mjs" bash native/assemble.sh
node tools/continuous/bind.mjs
node tools/workspace/emit.mjs
node native/pack.mjs .local/build/native/build/bin .local/build/provider/release/libvtensor_backend.so
(cd .local && sha256sum --check prism.sha256)
