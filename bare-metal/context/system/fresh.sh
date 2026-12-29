#!/bin/bash
# Build only in this checkout's ignored directories and a new output directory.
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1
dest=$(realpath -m "${1:?supply a new output directory (absolute path)}")
mkdir "$dest"
python3 system/prepare.py
python3 index.py
node system/lexicon.mjs "$(python3 -c 'import index; print(index.harness)')" \
    "$(python3 -c 'import index; print(index.files()[0])')"
python3 system/plan.py
bash system/build.sh
python3 system/media.py export image "$dest/prism.img"
bash system/package.sh "$dest"
