#!/usr/bin/env bash
# Build the next native package without overwriting the measured release.
set -euo pipefail
cd "$(dirname "$0")/../.."
base="$PWD/.local/build"
provider="$base/provider/release/libvtensor_backend.so"
test -f "$provider"
test -f "$base/llama.tar.gz"
test -s "$base/node-LICENSE"
out=${1:?new staging directory required}
node tools/workspace/stage.mjs "$out"
cd "$out"
node tools/workspace/emit.mjs
mkdir -p .local/build
ln -s "$base/llama.tar.gz" .local/build/llama.tar.gz
bash native/host.sh
NODE_LICENSE="$base/node-LICENSE" node native/pack.mjs .local/build/native/build/bin "$provider"
(cd .local && sha256sum --check prism.sha256)
.local/prism --version
