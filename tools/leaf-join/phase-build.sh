#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?scratch tree}")
for variant in control candidate; do
  path="$work/clock-$variant"
  test ! -e "$path"
  cp -a "$work/control" "$path"
  node tools/leaf-join/profile.mjs "$variant" "$path"
done
