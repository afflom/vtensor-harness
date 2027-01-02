#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
folder=$(realpath "$2")
phase=$3
out=$work/results
run(){
  local task=$1 platform=$2
  shift 2
  local count=0
  for arm in "$@"; do
    local stem="$out/$phase-$platform-$count"
    local args=("$work" "$arm" "$task" "$stem.json")
    if [[ $platform == volume ]]; then args+=("$folder"); fi
    node tools/cover/trial.mjs "${args[@]}" > "$stem.log" 2>&1 || { tail -16 "$stem.log" | cut -c1-160;exit 1; }
    echo "$phase $platform $arm"
    grep -E '"(readyMs|verifyMs|elapsedMs|wallMs|routeMacs)"' "$stem.json"
    count=$((count+1))
  done
}
case "$phase" in
  initial)
    run prefill volume control candidate candidate control
    run prefill shards candidate control control candidate ;;
  confirm)
    node tools/cover/decision.mjs "$out" bound
    run prefill shards control candidate candidate control
    run prefill volume candidate control control candidate ;;
  *) exit 1 ;;
esac
