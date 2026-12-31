#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath -m "${1:?new release tree}")
prior=$(realpath "${2:?authenticated RC 18 executable}")
export NODE_LICENSE="$PWD/.local/build/node-LICENSE"
bin=.local/build/native/build/bin
lib=.local/build/provider/release/libvtensor_backend.so
node tools/rows/materialize.mjs "$tree"
node tools/dependencies/parent.mjs assemble "$prior" "$tree/$bin" "$tree/$lib"
(cd "$tree" && node tools/dependencies/prepare.mjs)
for check in readers cleanup check;do node tools/witness/fixtures.mjs "$tree" "$check";done
cd "$tree"
node tools/dependencies/parent.mjs bind
node tools/workspace/emit.mjs
node native/pack.mjs "$bin" "$lib"
(cd .local && sha256sum -c prism.sha256)
