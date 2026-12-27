#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npm run prism:check
bash native/assemble.sh
bash native/host.sh
node native/pack.mjs .local/build/native/build/bin .local/build/provider/release/libvtensor_backend.so
