#!/usr/bin/env bash
# Reuse the pinned compiler and patches, but stage a separate build tree.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/leaves
sed -e 's|^cd "$(dirname "$0")/.."$|cd "$PWD"|' \
    -e 's|^base=.*|base=$PWD/.local/leaves|' \
    -e '/^cp native\/capacity.rs/,/^"\$root\/check-capacity"$/d' \
    -e '/^# Identify the reference implementation/,$d' native/provider.sh > .local/leaves/build.sh
bash .local/leaves/build.sh
