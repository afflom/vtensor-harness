#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${2:?qualification directory}")
root=$work/wasm
image=esm/wasm/wllama.wasm
cmp "$root/$image" "$work/candidate/$image"
cmp "$root/incumbent.wasm" "$work/control/$image"
unit="$root/llama.cpp/ggml/src/ggml-cpu/ggml-cpu.cpp"
test -f "$unit" && test ! -L "$unit"
test ! -e "$root/qualified.cpp"
mv "$unit" "$root/qualified.cpp"
export measured=$(jq -er '.providers[1].module' "$work/results/rows.json")
script=tools/pareto/build.sh
bash -c "$(sed -e 's@^digest=.*@digest=$measured@' -e 's/incumbent.wasm/linked.wasm/g' \
  -e 's@tools/pareto/lower.mjs@tools/linear-use/meter.mjs@;s/pareto.c/qualified.c/g;s/> pareto.json/> exposure.json/' \
  -e 's/^  test -L /  test ! -L /' "$script")" "$script" "$1" "$root"
cp -a "$work/control" "$work/meter"
cp "$root/$image" "$work/meter/$image"
cp "$root/exposure.json" "$work/results/meter.json"
for task in generation prefill; do
  node tools/linear-use/probe.mjs "$work/meter" "$work/control/$image" "$task" >"$work/results/exposure-$task.json"
done
