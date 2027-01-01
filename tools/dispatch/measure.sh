#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
ui=$(realpath "${1:?candidate tree}")
control=$(realpath "${2:?reconstructed deployed module}")
out=$(realpath "${3:?results directory}")
# The acceptance runs have no dispatch probe in the worker.
for workload in generation prefill; do
  node tools/dispatch/trial.mjs "$ui" "$control" "$workload" | jq -s . > "$out/$workload.json"
done
node tools/dispatch/diagnostic.mjs "$ui" "$out/diagnostic.json"
node tools/prices/suite.mjs "$ui" "$out/lifecycle.json"
node tools/interleave/withdraw.mjs "$ui" "$out/withdraw.json"
node tools/ready/stream.mjs "$ui" "$out/stream.json"
