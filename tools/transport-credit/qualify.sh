#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${2:?empty scratch}")
model=$(realpath "${3:?verified Prism image folder}")
test -z "$(ls -A "$work")"
node tools/transport-credit/admit.mjs
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$1" "$work"
node tools/image/check.mjs "$model" >"$work/results/grant.json"
node tools/transport-credit/verify.mjs "$work/results" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/transport-credit/trial.mjs@g' "$stage")" "$stage" "$work" "$model"
node tools/transport-credit/verify.mjs "$work/results" issue
