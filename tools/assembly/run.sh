#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
folder=$(realpath "$2")
phase=$3
out="$work/results"
order=(control candidate candidate control)
case "$phase" in
  first) ;;
  reverse)
    node tools/assembly/verify.mjs "$out" check
    order=(candidate control control candidate) ;;
  *) exit 1 ;;
esac
for i in "${!order[@]}";do
  stem="$out/$phase-$i"
  node tools/assembly/trial.mjs "$work" "${order[i]}" stream "$stem.json" "$folder" >"$stem.log" 2>&1 ||
    { tail -16 "$stem.log"|cut -c1-155;exit 1; }
  node -e 'const r=require(process.argv[1]);console.log(r.arm,r.longest,r.readyMs,r.firstMs,r.elapsedMs,r.wallMs)' "$stem.json"
done
