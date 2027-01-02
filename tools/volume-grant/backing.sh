#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?browser comparison directory}")
pkg=$(realpath "${2:?model folder}")
out="$work/results"
node tools/volume-grant/host.mjs "$out" commit
for run in forward-automation forward-chromium reverse-chromium reverse-automation; do
  stem="$out/backing-$run"
  python3 -IB -c "$(sed 's@tools/headers/trial.mjs@tools/volume-grant/backing.mjs@' tools/occupancy/measure.py)" \
    "$work" "$pkg" "${run#*-}" "$stem.json" >"$stem.log" 2>&1 || {
      tail -15 "$stem.log" |cut -c1-162
      exit 1
    }
  node -e 'const {chat,wallMs}=require(process.argv[1]);console.log(chat.backing.disabled,chat.activationMs,chat.signatureMs,chat.completionMs,wallMs)' "$stem.json"
done
node tools/volume-grant/host.mjs "$out" issue
