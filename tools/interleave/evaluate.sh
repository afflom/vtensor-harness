#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath "${1:?isolated browser build}")
ui=$work/ui
out=$work/results
cp "$work/wasm/esm/wasm/wllama.wasm" "$ui/esm/wasm/"
cp "$work/wasm/coordinates.json" "$out/"
node tools/interleave/suite.mjs "$ui" "$out/lifecycle.json"
node tools/interleave/trial.mjs "$ui" "$work/wasm/original.wasm" | tee "$work/orders.jsonl" | jq -s . > "$out/orders.json"
node --input-type=module - "$out" <<'JS'
import {compare} from './tools/interleave/compare.mjs';
import {readFileSync} from 'node:fs';
const read=k=>JSON.parse(readFileSync(process.argv[2]+'/'+k+'.json'));
console.log(JSON.stringify(compare(read('control'),read('lifecycle'),read('orders')),null,2));
JS
