#!/usr/bin/env bash
# Only local, published validation fixtures. strace never attaches to the service.
set -euo pipefail
cd "$(dirname "$0")/../.."
binary=$(realpath "${1:?RC 11 Linux executable}")
browser=$(realpath "${2:?Control browser build}")
out=$(realpath "${3:?Evidence destination}")
umask 077
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
tree="$d/tree"
node tools/lanes/materialize.mjs "$tree"
node tools/demand/stage.mjs "$tree" "$binary" prism/lanes
bytes=$(node --input-type=module <<'JS'
import {capacity} from './src/host/capacity.mjs';
import workers from './prism/worker-pair.json' with {type:'json'};
console.log(Math.min(capacity().bytes,Math.max(...workers.map(w=>w.trial.memory.quote))));
JS
)
trial() {
  local output=$1
  shift
  systemd-run --user --wait --collect --pipe --working-directory="$tree" \
    -p MemoryMax="$bytes" -p MemorySwapMax=0 -p IOSchedulingClass=idle \
    --setenv=PATH="$PATH" "$@" >"$d/$output.json"
}
# Trace only memory management on a separate, untimed run. The same
# executable and graph counters validate the recovered advice stream.
trial trace "$(command -v strace)" -f --seccomp-bpf -ttt -yy \
  -e trace=mmap,madvise,munmap,clone,clone3 -o "$d/hints.log" \
  "$(command -v node)" tools/paired.mjs isolated overlap
node tools/demand/browser.mjs "$tree" "$browser" prism/lanes >"$d/browser.json"
trial overlap "$(command -v node)" tools/paired.mjs overlap isolated
trial isolated "$(command -v node)" tools/paired.mjs isolated overlap
node tools/demand/report.mjs "$d" "$(getconf PAGESIZE)" "$out"
