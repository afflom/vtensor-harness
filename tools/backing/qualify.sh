#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared browser tree}")
bundle=$(realpath "${2:?verified browser bundle}")
folder=$bundle/model
scratch=$(realpath "${3:?empty scratch directory}")
out=$scratch/public
mkdir "$out" "$scratch/build"
node tools/backing/seal.mjs "$folder" "$out/physical.json"
cmp "$out/physical.json" prism/backing/physical.json
bash tools/backing/stream.sh "$folder" "$scratch/stream"
cp "$scratch/stream/archive.json" "$out/"
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$scratch/build"
control=$scratch/build/control
cmp "$control/esm/wasm/wllama.wasm" _app/immutable/assets/*.wasm
for phase in first second;do
  mkdir "$scratch/$phase"
  node tools/backing/capture.mjs "$control" "$scratch/$phase" "$folder"
  node tools/backing/project.mjs "$scratch/$phase" "$folder" "$out/$phase.json"
done
node tools/image/offline.mjs "$source" "$bundle" "$out/local.json"
node tools/backing/verify.mjs "$out" issue
