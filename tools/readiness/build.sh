#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:?new build directory required}
parent=$(realpath "${2:?verified parent executable required}")
node tools/ordering/materialize.mjs "$tree"
cd "$tree"
node tools/readiness/operand.mjs "$parent"
node tools/readiness/prepare.mjs
node tools/readiness/bind.mjs
node tools/workspace/emit.mjs
bash native/host.sh
node native/pack.mjs .local/build/native/build/bin .local/build/provider/release/libvtensor_backend.so
(cd .local && sha256sum --check prism.sha256)
