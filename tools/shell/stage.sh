#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
build=$(realpath "$1")
root=$(realpath "$2")
mkdir "$root/pages" "$root/prism" "$root/tools"
cp pages/stage.sh "$root/pages/"
cp prism/harness-model.json "$root/prism/"
cp tools/worker-identity.mjs "$root/tools/"
ln -s "$PWD/node_modules" "$root/node_modules"
bash "$root/pages/stage.sh" "$build"
rm "$root/node_modules"
cp config.json "$root/"
cmp "$root/prism/worker.json" prism/worker.json
node tools/shell/compile.mjs "$build" "$root"
