#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?paired browser roots}")
package=$(realpath "${2:?verified browser image}")
out=$work/results
run(){
  local arm=$1 task=$2 id=$3
  echo "$id"
  node tools/activation-join/probe.mjs "$work" "$arm" "$task" "$out/$id.json" "$package" >"$out/$id.log" 2>&1 ||
    { tail -18 "$out/$id.log"|cut -c1-155;exit 1; }
}
case "${3:?integrity, worker or ui}" in
 integrity)
   for task in missing gap damage lifecycle;do run candidate "$task" "$task";done
   node tools/activation-join/withdraw.mjs "$work/candidate" "$out/withdraw.json" "$package" ;;
 worker)
   node tools/activation-join/verify.mjs "$out" commit
   for phase in forward reverse; do
     arms=(candidate control)
     if [[ $phase == reverse ]]; then arms=(control candidate); fi
     for task in prefill stream; do
       for arm in "${arms[@]}"; do run "$arm" "$task" "$phase-$arm-$task"; done
     done
   done
   node tools/activation-join/verify.mjs "$out" observe ;;
 ui)
   node tools/activation-join/verify.mjs "$out" replay
   runner=tools/occupancy/measure.py
   grep -q "'node', 'tools/headers/trial.mjs'" "$runner"
   for phase in first reverse;do
     order=(control candidate candidate control)
     if [[ $phase == reverse ]];then order=(candidate control control candidate);fi
     for i in "${!order[@]}";do
       stem="$out/$phase-$i"
       echo "$phase-$i ${order[i]}"
       python3 -IB <(sed "s@'node', 'tools/headers/trial.mjs'@'node','--import','./tools/activation-join/arm.mjs','tools/headers/trial.mjs'@" "$runner") \
         "$work" "$package" "${order[i]}" "$stem.json" > "$stem.log" 2>&1 ||
         { tail -16 "$stem.log"|cut -c1-180;exit 1; }
     done
   done
   node tools/activation-join/verify.mjs "$out" issue ;;
 *) exit 1 ;;
esac
