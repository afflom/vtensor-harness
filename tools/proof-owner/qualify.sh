#!/usr/bin/env bash
# Rebuild both programs from one independently bound numerical worker.
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama source}")
package=$(realpath "${2:?verified model directory}")
scratch=$(realpath "${3:?empty scratch directory}")
test -z "$(ls -A "$scratch")"
mkdir "$scratch"/{residual,physical,evidence}
bash tools/shell/build.sh "$source" "$scratch/residual"
node tools/headers/control.mjs "$scratch/residual"
cp -a "$scratch/residual/control" "$scratch/physical/control"
mkdir "$scratch/physical/results"
compile(){
  local path="$scratch/$1"
  cp -a "$path/control" "$path/candidate"
  node "tools/proof-owner/$2.mjs" "$path/candidate" >"$path/results/owner.json"
  ln -s "../$1/results" "$scratch/evidence/$1"
}
compile residual lower
compile physical placement
node tools/proof-owner/protocol.mjs "$scratch/evidence" issue
for variant in residual physical; do
  bash tools/proof-owner/measure.sh "$scratch/$variant" "$package"
done
node tools/proof-owner/verify.mjs "$scratch/evidence" issue
