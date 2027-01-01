#!/usr/bin/env bash
# The authenticated interleave control is the only eligible input.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$(realpath "${1:?reconstructed browser tree}")
script=tools/scaled/build.sh
bash -c "$(sed 's@tools/scaled/lower.mjs@tools/grid-index/lower.mjs@;s@prism/joins/lifecycle@prism/settle/lifecycle@;s/> scaled.json/> grid-index.json/' "$script")" "$script" "$root"
