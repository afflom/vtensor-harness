#!/usr/bin/env bash
# Use one overlay for all worker variants. Start a fresh Chromium instance
# for every trial. Keep scores and timing in different processes.
set -euo pipefail
cd "$(dirname "$0")/.."
baseline=$(realpath "${1:?baseline browser tree}")
compact=$(realpath "${2:?signed worker WASM}")
recurrent=$(realpath "${3:?signed and recurrent worker WASM}")
out=${4:?new output directory}
mkdir "$out"
node -p 'JSON.stringify(require("./prism/representation-comparison.json").request)' > "$out/request.json"
worker() {
    mkdir -p "$out/$1/esm/wasm"
    cp "$2" "$out/$1/esm/wasm/wllama.wasm"
    for file in esm/index.js check-gguf.mjs examples; do
        ln -s "$baseline/$file" "$out/$1/$file"
    done
}
worker compact "$compact"
worker recurrent "$recurrent"
trials=()
for name in baseline compact recurrent recurrent baseline; do
    tree="$out/$name"
    if [[ "$name" == baseline ]]; then tree="$baseline"; fi
    sample="$out/${#trials[@]}-$name.json"
    node tools/measure-fresh.mjs browser "$tree" "$out/request.json" > "$sample"
    trials+=("$name" "$sample")
done
node tools/summarize-browser-fold.mjs "$baseline" "$out/compact" "$out/recurrent" \
    "$out/request.json" "${trials[@]}" > "$out/comparison.json"
node tools/check-browser-scores.mjs "$out/recurrent" > "$out/scores.json"
