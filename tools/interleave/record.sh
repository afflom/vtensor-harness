#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?measured scratch directory}")
out=$work/results
original=$work/wasm/original.wasm
candidate=$work/wasm/esm/wasm/wllama.wasm
cmp "$candidate" "$work/ui/esm/wasm/wllama.wasm"
node tools/interleave/withdraw.mjs "$work/ui" "$out/withdraw.json"
node tools/interleave/stream.mjs "$work/ui" "$out/stream.json"
bash tools/interleave/inspect.sh "$original" > "$work/input.json"
bash tools/interleave/inspect.sh "$candidate" > "$work/output.json"
jq -s '{control:.[0],candidate:.[1]}' "$work/input.json" "$work/output.json" > "$out/instructions.json"
jq -n --arg original "$(git hash-object "$original")" --argjson bytes "$(stat -c%s "$original")" \
  --arg wasmSha256 "$(sha256sum "$candidate"|cut -d' ' -f1)" \
  --argjson cases "$(node tools/interleave/check.mjs)" \
  '{original:$original,bytes:$bytes,wasmSha256:$wasmSha256,cases:$cases}' > "$out/image.json"
