#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath "$1")
parent=$(realpath "$2")
export NODE_LICENSE="$PWD/.local/build/node-LICENSE"
bin=.local/build/native/build/bin
lib=.local/build/provider/release/libvtensor_backend.so
node tools/overlap/parent.mjs assemble "$parent" "$tree/$bin" "$tree/$lib"
cd "$tree"
node tools/overlap/parent.mjs bind
node tools/workspace/emit.mjs
node native/pack.mjs "$bin" "$lib"
(cd .local && sha256sum -c prism.sha256)
