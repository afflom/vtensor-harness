#!/usr/bin/env bash
# Stage a dedicated Linux runtime from existing builds. Keep the GGML CPU
# reference plugin outside the loader's search directories.
set -euo pipefail
if [[ $# != 3 ]]; then
  echo "Usage: $0 LLAMA_BUILD_BIN LIBVTENSOR_BACKEND_SO NEW_RUNTIME_DIR" >&2
  exit 2
fi
bin=$1
plugin=$2
runtime=$3
if [[ ! -x "$bin/llama-server" || ! -f "$plugin" || ! -e "$bin/libggml.so" ]]; then
  echo "Expected a shared llama-server build and a vTensor plugin" >&2
  exit 1
fi
mkdir -p -- "$(dirname -- "$runtime")"
mkdir -- "$runtime"
install -Dm755 -- "$bin/llama-server" "$runtime/bin/llama-server"
install -Dm755 -- "$plugin" "$runtime/lib/libvtensor_backend.so"
mkdir -- "$runtime/host-lib"
for lib in "$bin"/lib{ggml,ggml-base,llama,llama-common,llama-server-impl,mtmd}.so*; do
  if [[ -e "$lib" ]]; then
    cp -a -- "$lib" "$runtime/host-lib/"
  fi
done
printf 'Installed Llama Chat runtime in %s\n' "$runtime"
