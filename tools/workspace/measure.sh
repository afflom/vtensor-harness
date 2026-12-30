#!/usr/bin/env bash
# Run in a prepared Linux checkout. Only use trusted changes to the local
# allocator patch. The resulting library executes native code as this user.
set -euo pipefail
cd "$(dirname "$0")/../.."
out=${1:?Provide a new directory for measurements}
change=${2:-prism/workspace-trial/candidate.diff}
mkdir -- "$out"
out=$(realpath "$out")
work=$(mktemp -d "$PWD/.local/workspace-XXXXXX")
trap 'rm -rf -- "$work"' EXIT
cp -- "$change" "$out/candidate.diff"
node tools/workspace/fixture.mjs > "$out/fixture.json"
python3 tools/workspace/relink.py "$work" "$out/candidate.diff"

# Reuse the published worker-pair envelope subject to live host capacity.
# Run each trial in its own fresh cgroup, independently of the user service.
bytes=$(node --input-type=module <<'NODE'
import {capacity} from './src/host/capacity.mjs';
import pair from './prism/worker-pair.json' with {type:'json'};
const bytes=Math.min(capacity().bytes,Math.max(...pair.map(t=>t.trial.memory.quote)));
if(!Number.isSafeInteger(bytes)||bytes<=0)throw Error('No capacity for the trial');
console.log(bytes);
NODE
)
isolate() {
  systemd-run --user --wait --collect --pipe --working-directory="$PWD" \
    -p MemoryMax="$bytes" -p MemorySwapMax=0 -p CPUWeight=idle -p IOSchedulingClass=idle \
    --setenv=PATH="$PATH" "$@"
}
isolate bash -ec '.local/prism --verify > "$1/verified.json"; node tools/workspace/compare.mjs "$1"' bash "$work"
cp -- "$work"/{verified,comparison}.json "$out/"
isolate "$(command -v node)" tools/measure-workspace.mjs > "$out/pair.json"
node tools/workspace/report.mjs "$out"
