#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared browser checkout}")
model=$(realpath "${2:?offline model directory}")
work=$(realpath "${3:?empty scratch directory}")
out="$work/results"
bash tools/shell/build.sh "$source" "$work"
node tools/headers/control.mjs "$work"
cp -a "$work/control" "$work/candidate"
node tools/volume-grant/site.mjs "$work/candidate"
node --test test/browser-volume-grant.test.mjs
cp "$out/owner.json" "$out/binding.json"
bash tools/headers/site.sh "$work"
node tools/volume-grant/verify.mjs "$out" commit
run(){
  local name=$1 arm=$2 task=$3 format=$4
  local args=()
  if [[ $format == image ]];then args+=("$model");fi
  echo "$name"
  node tools/volume-grant/probe.mjs "$work" "$arm" "$task" "$out/$name.json" "${args[@]}" >"$out/$name.log" 2>&1 || {
    tail -18 "$out/$name.log" |cut -c1-170
    exit 1
  }
}
for phase in forward reverse; do
  arms=(candidate control)
  formats=(image files)
  if [[ $phase == reverse ]];then arms=(control candidate);formats=(files image);fi
  for layout in "${formats[@]}";do
    for task in prefill stream;do
      for arm in "${arms[@]}"; do run "$layout-$phase-$arm-$task" "$arm" "$task" "$layout"; done
    done
  done
done
for layout in image files;do
  for task in damage gap lifecycle;do run "$layout-$task" candidate "$task" "$layout";done
done
node tools/volume-grant/verify.mjs "$out" issue
