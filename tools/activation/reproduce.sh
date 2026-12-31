#!/usr/bin/env bash
# Use a fresh output directory and the authenticated predecessor binary.
# Updates the generated Pages files. Does not install or publish a release.
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath -m "${1:?new output directory}")
prior=$(realpath "${2:?RC 13 binary}")
archive=$(realpath "${3:?pinned crate archive}")
web=$(realpath "${4:?prepared Wllama working copy}")
mkdir "$work"
mkdir "$work/pairs"
node tools/continuous/materialize.mjs "$work/control"
bash tools/activation/build.sh "$work/release" "$prior" "$archive"
bin=.local/build/native/build
node tools/activation/assemble.mjs "$prior" "$work/control/$bin/bin" "$work/control/.local/build/provider/release/libvtensor_backend.so"
node tools/activation/scan.mjs "$work/release/$bin" "$work/control/$bin" > "$work/scan.log"
bash tools/activation/qualify.sh "$work/release" "$work/results"
bash tools/activation/paired.sh "$work/control" "$work/release" "$prior" "$work/pairs"
node tools/activation/site.mjs "$web"
node tools/activation/compare-browser.mjs "$web" > "$work/browser-scan.log"
node tools/activation/measure.mjs "$web" "$work/results/browser.json"
bash tools/equations/site.sh "$web"
bash pages/stage.sh "$web"
node tools/activation/browser-pair.mjs "$web" "$work/results/browser-pair.json"
node tools/activation/verify.mjs "$work/results" "$work"
node tools/activation/report.mjs "$work/results"
