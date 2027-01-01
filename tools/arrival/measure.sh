#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?prepared control and candidate directory}")
out=$work/results
phase=${2:?compiler directory}
node "$phase/site.mjs" "$work/candidate"
for workload in generation prefill;do
  node "$phase/trial.mjs" "$work/control" "$work/candidate" "$workload" | jq -s . > "$out/$workload.json"
done
node "$phase/suite.mjs" "$work/candidate" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$work/candidate" "$out/withdraw.json"
node tools/ready/stream.mjs "$work/candidate" "$out/stream.json"
