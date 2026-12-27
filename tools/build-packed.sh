#!/usr/bin/env bash
# Build the comparison against the same sealed artifacts as the full route.
set -euo pipefail
cd "$(dirname "$0")/.."
base="$PWD/.local/packed"
mkdir -p "$base"
# Preserve the earlier recipe and its pinned evidence. Insert the change
# only after applying the common route and position bindings.
sed -e '/^cd /d' -e 's@\.local/resolved@.local/packed@g' \
    -e '/^bash "\$base\/build.sh"/i cat tools/stage-packed.sh >> "$base/price.sh"' \
    tools/build-resolved.sh > "$base/assemble.sh"
# These two builds isolate the arithmetic change from lease pricing.
case "$1" in
  arithmetic) ;;
  residency) sed -i '/^bash "\$base\/build.sh"/i cat tools/stage-exposure.sh >> "$base/price.sh"' "$base/assemble.sh" ;;
  *) exit 2 ;;
esac
bash "$base/assemble.sh" demand
