#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?qualified work directory}")
bundle=$(realpath "${2:?Prism offline bundle}")
out="$work/results"
cp "$out/owner.json" "$out/binding.json"
bash tools/headers/site.sh "$work"
node tools/image/check-bundle.mjs "$bundle" >"$out/delivery.json"
node tools/image-grant/chat.mjs "$out" commit
stage=tools/headers/run.sh
for order in first reverse; do
  bash -c "$(sed 's@tools/headers/verify.mjs@tools/image-grant/chat.mjs@' "$stage")" "$stage" "$work" "$bundle/model" "$order"
done
node tools/image-grant/chat.mjs "$out" issue
