#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=$(realpath -m "${1:?new release tree}")
prior=$(realpath "${2:?authenticated RC 16 executable}")
export BLAKE3_CRATE=$(realpath "${3:?pinned BLAKE3 crate}")
export NODE_LICENSE="$PWD/.local/build/node-LICENSE"
bin=.local/build/native/build/bin
lib=.local/build/provider/release/libvtensor_backend.so
node tools/overlap/materialize.mjs "$tree"
node tools/witness/parent.mjs assemble "$prior" "$tree/$bin" "$tree/$lib"
(cd "$tree" && node tools/witness/prepare.mjs && bash native/activation/build.sh "$bin/verify-stream" "$BLAKE3_CRATE")
for check in readers cleanup check;do node tools/witness/fixtures.mjs "$tree" "$check";done
cd "$tree"
node tools/witness/parent.mjs bind
node tools/workspace/emit.mjs
node native/pack.mjs "$bin" "$lib"
(cd .local && sha256sum -c prism.sha256)
