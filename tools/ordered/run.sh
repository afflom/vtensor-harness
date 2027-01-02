#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
pkg=$(realpath "$2")
phase=$3
case "$phase" in
  first) order=(control candidate candidate control) ;;
  reverse)
    node tools/ordered/verify.mjs "$work/results" check
    order=(candidate control control candidate) ;;
  *) exit 1 ;;
esac
for i in "${!order[@]}"; do
  stem="$work/results/$phase-$i"
  arm=${order[i]}
  case "$arm" in
    candidate) folder="$work/ordered" ;;
    control) folder="$pkg" ;;
  esac
  python3 -IB tools/occupancy/measure.py "$work" "$folder" "$arm" "$stem.json" > "$stem.log" 2>&1 ||
    { tail -20 "$stem.log"|cut -c1-149;exit 1; }
  node -e 'const {arm,chat,wallMs}=require(process.argv[1]);console.log(arm,chat.activationMs,chat.signatureMs,chat.completionMs,wallMs)' "$stem.json"
done
