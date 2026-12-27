#!/usr/bin/env bash
# Preserve the pinned upstream build recipe for historical comparisons.
# The distribution always applies the complete routed operation.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .local/build
patch --batch --fuzz=0 -o .local/build/production.sh native/provider.sh < native/production.patch
bash .local/build/production.sh
