#!/usr/bin/env bash
# Only _app and recommended-mcp are mirrored, never the repository root.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
upstream=${1:?Expected the prepared wllama directory}
dist="$upstream/examples/main/dist"
test -f "$dist/index.html"
test -f "$dist/service-worker.js"
test "$(find "$dist/_app" -name '*.wasm' | wc -l)" -eq 1
for dir in _app recommended-mcp; do
  rsync -a --delete "$dist/$dir/" "$repo/$dir/"
done
cp "$dist"/{apple-touch-icon-*.png,favicon*,maskable-icon-*.png,pwa-*.png,manifest.webmanifest,build.json} "$repo/"
mkdir -p "$repo/_app/splash"
cp "$dist"/apple-splash-*.png "$repo/_app/splash/"
for file in index.html service-worker.js; do
  sed 's|apple-splash-|_app/splash/apple-splash-|g' "$dist/$file" > "$repo/$file"
done
touch "$repo/.nojekyll"
mkdir -p "$repo/pages/licenses"
cp "$upstream/LICENCE" "$repo/pages/licenses/wllama.txt"
cp "$upstream/llama.cpp/LICENSE" "$repo/pages/licenses/llama.cpp.txt"
cp "$upstream/llama.cpp/ui/apps/chat/LICENSE" "$repo/pages/licenses/llama-chat.txt"
cp "$repo/node_modules/prism-code/LICENSE" "$repo/pages/licenses/prism-code.txt"
cp "$repo/node_modules/@opentelemetry/api/LICENSE" "$repo/pages/licenses/opentelemetry.txt"
cp "$repo/node_modules/hash-wasm/LICENSE" "$repo/pages/licenses/hash-wasm.txt"
# Check the code inside the generated JS string before publishing evidence.
upstream=$(realpath "$upstream")
cd "$repo"
worker=$(node tools/worker-identity.mjs "$upstream")
printf '%s\n' "$worker" > prism/worker.json
