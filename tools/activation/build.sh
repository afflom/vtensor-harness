#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath -m "${1:?new release tree}")
parent=$(realpath "${2:?authenticated predecessor}")
export BLAKE3_CRATE=$(realpath "${3:?pinned verifier source archive}")
export NODE_LICENSE="$PWD/.local/build/node-LICENSE"
bin=.local/build/native/build/bin
lib=.local/build/provider/release/libvtensor_backend.so
node tools/continuous/materialize.mjs "$tree"
node tools/activation/assemble.mjs "$parent" "$tree/$bin" "$tree/$lib"
cd "$tree"
node tools/activation/prepare.mjs
bash native/activation/build.sh "$bin/verify-stream" "$BLAKE3_CRATE"
node tools/activation/bind.mjs
node tools/workspace/emit.mjs
node native/pack.mjs "$bin" "$lib"
(cd .local && sha256sum -c prism.sha256)
