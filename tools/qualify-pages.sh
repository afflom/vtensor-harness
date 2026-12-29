#!/usr/bin/env bash
# Rebuild the linked browser caller in the prepared build tree. Only the
# qualification checkout receives the staged assets.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tree=$(realpath "${1:?expected prepared browser build directory}")
cd "$root"
bash pages/overlay.sh "$tree"
(cd "$tree/examples/main" && bash build.sh)
bash pages/stage.sh "$tree"
