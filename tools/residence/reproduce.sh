#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
work=$(realpath -m "${1:?empty study directory}")
previous=$(realpath "${2:?RC 20 Linux binary}")
archive=$(realpath "${3:?BLAKE3 crate}")
browser=$(realpath "${4:?admitted browser build}")
mkdir "$work"
node tools/residence/compile.mjs "$browser" "$work/demand.json"
cmp "$work/demand.json" prism/residence/demand.json
node tools/residence/browser.mjs "$browser" "$work/trace.json"
node tools/residence/coverage.mjs "$browser" "$work/trace.json" > "$work/coverage.json"
cmp "$work/coverage.json" prism/residence/coverage.json
node tools/borrow/materialize.mjs "$work/app"
node --input-type=module - "$previous" "$work" <<'JS'
import {readFileSync} from 'node:fs';
import {host} from './tools/stream/host.mjs';
import release from './prism/borrow/result.json' with {type:'json'};
host(readFileSync(process.argv[2]),process.argv[3]+'/control/bin',release.build);
JS
bash tools/residence/build.sh "$work/app" "$work" "$archive"
cmp "$work/realization.json" prism/residence/realization.json
ln -s "$work/app/src" "$work/variant/src"
ln -s "$PWD/node_modules" "$work/variant/node_modules"
node tools/residence/trial.mjs "$work" > "$work/pairs.jsonl"
jq -s . "$work/pairs.jsonl" > "$work/pairs.json"
node tools/residence/verify.mjs "$work" check
