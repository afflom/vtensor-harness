#!/usr/bin/env bash
# Both paths must be independently built, ABI-compatible vTensor libraries.
set -euo pipefail
cd "$(dirname "$0")/../.."
root=${1:?native GGML build directory}
reference=$(realpath "${2:?reference library}")
current=$(realpath "${3:?current library}")
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
lib=$(realpath "$root/build/bin")
c++ -O2 -std=c++17 -I"$root/llama.cpp/ggml/include" tools/relations/check.cpp \
  -L"$lib" -Wl,-rpath,"$lib" -lggml -lggml-base -o "$dir/check"
read -r width rows calls < <(node -e '
 const {layers,predictions,attention,compression}=require("./prism/trunk.json").parameters;
 console.log(attention.idx,attention.top,compression.slice(0,layers-predictions).filter(n=>n>0).length)')
echo "width=$width rows=$rows visits=$calls"
for backend in "$reference" "$current" "$current" "$reference";do
  sha256sum "$backend" | cut -d" " -f1
  "$dir/check" "$backend" "$width" "$rows" "$calls"
done
