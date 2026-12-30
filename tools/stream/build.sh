#!/usr/bin/env bash
# Host ABI and the executable equations have independent provenance.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:?new build directory required}
parent=$(realpath "${2:?RC 9 executable required}")
node tools/equations/materialize.mjs "$tree"
cd "$tree"
bin=.local/build/native/build/bin
node tools/stream/host.mjs "$parent" "$bin"
node tools/stream/prepare.mjs
NODE_OPTIONS="--import=\"$PWD/tools/stream/inputs.mjs\" ${NODE_OPTIONS:-}" bash native/assemble.sh
node tools/stream/bind.mjs
node tools/workspace/emit.mjs
node native/pack.mjs "$bin" .local/build/provider/release/libvtensor_backend.so
(cd .local && sha256sum --check prism.sha256)
