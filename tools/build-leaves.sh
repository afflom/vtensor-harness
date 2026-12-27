#!/usr/bin/env bash
# Reuse the pinned compiler and patches, but stage a separate build tree.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/leaves
sed -e 's|^cd "$(dirname "$0")/.."$|cd "$PWD"|' \
    -e 's|^base=.*|base=$PWD/.local/leaves|' \
    -e '/^export CARGO_TARGET_DIR/i node tools/stage-leaves.mjs "$src"' \
    -e '/^# Identify the reference implementation/,$d' native/provider.sh > .local/leaves/build.sh
bash .local/leaves/build.sh
