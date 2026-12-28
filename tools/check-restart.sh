#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
bash tools/build-encoded.sh "$work" "${2:?Node header directory}"
node tools/restart-trial.mjs "${1:?prepared wllama directory}" "$work" .local/build/native/build/bin
