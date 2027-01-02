#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
dir=$(realpath "$1")
image=$(realpath "$2")
whole=$(realpath "$3")
out=$dir/results
node tools/whole/verify.mjs "$out" check
for step in $(node -p "require('$out/order.json').join(' ')"); do
  kind=${step#*-}
  if [ -e "$out/$step.json" ]; then continue; fi
  node tools/whole/trial.mjs "$dir" "${!kind}" "$kind" "$out/$step.json" >"$out/$step.log" 2>&1 || {
    tail -18 "$out/$step.log"|cut -c1-160;exit 1; }
  node -e 'const {kind,chat,wallMs}=require(process.argv[1]);console.log(kind,chat.activationMs,chat.rowMs,chat.signatureMs,chat.completionMs,wallMs)' "$out/$step.json"
done
