#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source=$(realpath "${1:?prepared Wllama tree}")
work=$(realpath "${2:?empty work directory}")
package=$(realpath "${3:?verified browser package}")
stage=tools/port-source/qualify.sh
bash -c "$(sed '/^cp -a /,$d' "$stage")" "$stage" "$source" "$work"
build="$work/control"
out="$work/results"
node tools/pins/package.mjs "$build"
cp src/prism/volume.mjs "$build/"
cp prism/volume/pin.json prism/linear-use/selection.json "$out/"
XDG_DATA_HOME="$work/empty" node tools/incidence/capture.mjs "$build" "$out" "$package"
node tools/incidence/compile.mjs "$out" "$package"
bash tools/incidence/measure.sh "$build" "$package" "$out" initial
node tools/incidence/price.mjs "$out" prepare
node tools/port-overlap/confirm.mjs issue < "$out/protocol-graph.json" > "$out/protocol.json"
bash tools/incidence/measure.sh "$build" "$package" "$out" confirm
node tools/incidence/price.mjs "$out" evaluate
node tools/incidence/verify.mjs "$out" prepare
node tools/visit-price/receipt.mjs < "$out/graph.json" > "$out/equivalence.json"
node tools/incidence/verify.mjs "$out"
