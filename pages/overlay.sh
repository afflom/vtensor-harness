#!/usr/bin/env bash
# Install the browser integration into an unpacked, patched wllama tree.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "${1:?Expected the prepared wllama directory}"
npm --prefix "$repo" run prism:check
node "$repo/pages/check-runtime.mjs"
node "$repo/pages/bind-worker.mjs"
overlay=examples/main/overlay/src/lib/wllama
"$repo/node_modules/.bin/esbuild" "$repo/pages/startup.mjs" --bundle --format=esm --platform=browser --outfile="$overlay/startup.mjs"
cp "$repo/pages/"{shards.mjs,ModelStart.svelte} "$overlay/"
# Use the exact feature probes and RPC limit of the pinned runtime.
cp src/utils.ts src/prism-probes.ts
printf '\nexport { isSupportSIMD, isSupportExceptions };\n' >> src/prism-probes.ts
printf "export { isSupportSIMD, isSupportExceptions, isSupportMultiThread, isSupportJSPI, isSupportRelaxedSIMD, canUseAsyncFileRead, MAX_RPC_WORKERS } from './prism-probes';\n" > src/browser-probes.ts
"$repo/node_modules/.bin/esbuild" src/browser-probes.ts --bundle --format=esm --outfile="$overlay/browser-probes.mjs"
cp "$repo/dist/harness.wasm" "$overlay/"
"$repo/node_modules/.bin/esbuild" "$repo/src/host/weight-reader.mjs" --bundle --format=esm --platform=browser --outfile="$overlay/weight-reader.mjs"
node --input-type=module -e '
  import { MAX_RPC_WORKERS } from "./examples/main/overlay/src/lib/wllama/browser-probes.mjs";
  import { browserLimits } from "./examples/main/overlay/src/lib/wllama/weight-reader.mjs";
  if (MAX_RPC_WORKERS !== browserLimits.maxRpcWorkers) throw new Error("Prism RPC limit drift");
' >/dev/null
# Reuse the exact GGUF reader and writer of this wllama release.
cp src/gguf-split.ts "$overlay/gguf.ts"
printf '\nexport { readHeader, Writer, GGUF_MAGIC };\n' >> "$overlay/gguf.ts"
"$repo/node_modules/.bin/esbuild" "$repo/src/telemetry.mjs" --bundle --format=esm --platform=browser --minify --outfile="$overlay/telemetry.mjs"
mkdir -p "$overlay/prism"
cp "$repo"/node_modules/prism-code/src/{errors,sha256,blake3,uorc}.mjs "$overlay/prism/"
sed 's|../../node_modules/prism-code/src/|./prism/|g' "$repo/src/packer/local-model.mjs" > "$overlay/local-model.mjs"
"$repo/node_modules/.bin/esbuild" "$overlay/gguf.ts" --format=esm --outfile=check-gguf.mjs
node "$repo/pages/check-shards.mjs" "$PWD/check-gguf.mjs"
