#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath -m "${1:?new Linux checkout}")
previous=$(realpath "${2:?RC 20 binary}")
export NODE_LICENSE=${NODE_LICENSE:-"$PWD/.local/build/node-LICENSE"}
test -s "$NODE_LICENSE"
node tools/borrow/materialize.mjs "$tree"
node --input-type=module - "$previous" "$tree" <<'JS'
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {host} from './tools/stream/host.mjs';
import release from './prism/borrow/result.json' with {type:'json'};
host(readFileSync(process.argv[2]),join(process.argv[3],'.local/build/native/build/bin'),release.build);
JS
root=$PWD
node tools/factors/parent.mjs "$previous" "$tree/.local/build/control.so"
cd "$tree"
node tools/scope/prepare.mjs
NODE_OPTIONS="--import=$PWD/tools/stream/inputs.mjs" bash native/assemble.sh
node tools/resolution/compare.mjs "${GGML_BUILD:-$root/.local/build/native}" .local/build/control.so \
  .local/build/provider/release/libvtensor_backend.so "$(node -p "require('./prism/factors/index.json').cases[0].columns")" > .local/build/index.json
node tools/scope/bind.mjs
node tools/workspace/emit.mjs
node native/pack.mjs .local/build/native/build/bin .local/build/provider/release/libvtensor_backend.so
(cd .local && sha256sum --check prism.sha256)
