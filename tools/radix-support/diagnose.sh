#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
stage=tools/occupied/diagnose.sh
for step in meter probe evidence;do grep -Fq "node tools/occupied/$step.mjs" "$stage";done
bash -c "$(sed 's@node tools/occupied/@node tools/radix-support/@g' "$stage")" "$stage" "$@"
