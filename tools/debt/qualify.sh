#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${2:?empty directory}")
folder=$(realpath "${3:?offline model}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$1" "$work"
mkdir "$work/shadow" "$work/shadow/results"
cp -a "$work/control" "$work/shadow/control"
node tools/debt/probe.mjs "$work/shadow" candidate stream "$work/shadow/results/stream.json" "$folder"
node tools/debt/verify.mjs "$work/results" commit
stage=tools/proof-owner/measure.sh
bash -c "$(sed 's@tools/proof-owner/probe.mjs@tools/debt/trial.mjs@g' "$stage")" "$stage" "$work" "$folder"
node tools/debt/verify.mjs "$work/results" issue
