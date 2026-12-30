#!/usr/bin/env bash
set -euo pipefail
cd "${1:?browser build with staged chat UI}"
export WLLAMA_ROOT="$PWD"
export VITE_PUBLIC_APP_NAME=$(cat examples/main/overlay/product-title.txt)
export VITE_PUBLIC_AGENTIC=false VITE_PUBLIC_HUGGING_FACE=false
export LLAMA_UI_OUT_DIR="$PWD/examples/main/dist"
cd examples/main/.build/ui/apps/chat
node_modules/.bin/vite build --config vite.config.wllama.ts
