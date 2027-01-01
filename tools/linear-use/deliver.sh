#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?measured browser tree}")
ui=$work/candidate
out=$work/results
node tools/linear-use/verify.mjs "$out"
node tools/linear-use/lifecycle.mjs "$ui" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$ui" "$out/withdraw.json"
node tools/ready/stream.mjs "$ui" "$out/stream.json"
node tools/pins/package.mjs "$ui"
bash tools/equations/site.sh "$ui"
