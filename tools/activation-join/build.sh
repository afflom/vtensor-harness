#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?verified loader and arithmetic}")
test ! -e "$work/candidate"
cp -a "$work/control" "$work/candidate"
node tools/volume-grant/site.mjs "$work/candidate"
node tools/activation-join/site.mjs "$work"
stage=tools/headers/site.sh
grep -q '^node tools/shell/compile.mjs ' "$stage"
bash -c "$(sed 's@^node tools/shell/compile.mjs @node --import ./tools/activation-join/arm.mjs tools/shell/compile.mjs @' "$stage")" "$stage" "$work"
node tools/volume-grant/held.mjs "$work"
