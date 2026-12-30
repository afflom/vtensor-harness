#!/usr/bin/env bash
# Build the native provider and its client together under one activation.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:?new build tree required}
node tools/resolution/materialize.mjs "$tree"
cd "$tree"
node tools/coordinates/prepare.mjs
bash native/assemble.sh
node tools/words/bind.mjs
node tools/workspace/emit.mjs
bash native/host.sh
node native/pack.mjs .local/build/native/build/bin .local/build/provider/release/libvtensor_backend.so
(cd .local && sha256sum --check prism.sha256)
