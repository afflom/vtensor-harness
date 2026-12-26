#!/usr/bin/env bash
# Install the browser integration into an unpacked, patched wllama tree.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "${1:?Expected the prepared wllama directory}"
node "$repo/pages/bind-worker.mjs"
overlay=examples/main/overlay/src/lib/wllama
cp "$repo/pages/"{startup.mjs,shards.mjs,ModelStart.svelte} "$overlay/"
cp "$repo/dist/harness.wasm" "$overlay/"
"$repo/node_modules/.bin/esbuild" "$repo/src/host/weight-reader.mjs" --bundle --format=esm --platform=browser --outfile="$overlay/weight-reader.mjs"
# Reuse the exact GGUF reader and writer of this wllama release.
cp src/gguf-split.ts "$overlay/gguf.ts"
printf '\nexport { readHeader, Writer, GGUF_MAGIC };\n' >> "$overlay/gguf.ts"
"$repo/node_modules/.bin/esbuild" "$repo/src/telemetry.mjs" --bundle --format=esm --platform=browser --minify --outfile="$overlay/telemetry.mjs"
mkdir -p "$overlay/prism"
cp "$repo"/node_modules/prism-code/src/{errors,sha256,blake3,uorc}.mjs "$overlay/prism/"
sed 's|../../node_modules/prism-code/src/|./prism/|g' "$repo/src/packer/local-model.mjs" > "$overlay/local-model.mjs"
"$repo/node_modules/.bin/esbuild" "$overlay/gguf.ts" --format=esm --outfile=check-gguf.mjs
node "$repo/pages/check-shards.mjs" "$PWD/check-gguf.mjs"
