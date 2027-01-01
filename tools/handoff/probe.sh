#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?staged browser workspace}")
for label in control candidate;do
  scratch=$(mktemp -d "$work/probe.XXXXXXXX")
  trap 'rm -rf -- "$scratch"' EXIT
  cp -a "$work/control" "$scratch/host"
  node tools/handoff/probe.mjs "$scratch/host" "$label" "$work/results/$label.json"
  rm -rf -- "$scratch"
  trap - EXIT
done
