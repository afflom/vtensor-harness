#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?measured scratch tree}")
out=$work/results
node tools/grid-step/verify.mjs "$out" admit
source <(sed -n '/^mkdir /,$p' tools/grid-index/confirm.sh|sed 's@tools/grid-index/trial.mjs@tools/residual/bind.mjs@')
node tools/grid-step/verify.mjs "$out" compare
