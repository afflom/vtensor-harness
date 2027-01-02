#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "$1")
pkg=$(realpath "$2")
phase=$3
case "$phase" in
  first) order=(control candidate candidate control) ;;
  reverse)
    node tools/occupancy/verify.mjs "$work/results" check
    order=(candidate control control candidate) ;;
  *) exit 1 ;;
esac
for i in "${!order[@]}"; do
  stem="$work/results/$phase-$i"
  python3 -IB tools/occupancy/measure.py "$work" "$pkg" "${order[i]}" "$stem.json" > "$stem.log" 2>&1 ||
    { tail -18 "$stem.log"|cut -c1-149;exit 1; }
  node -e 'const {arm,chat,wallMs}=require(process.argv[1]);console.log(arm,chat.activationMs,chat.rowMs,chat.signatureMs,chat.completionMs,wallMs)' "$stem.json"
done
