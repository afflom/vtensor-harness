#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dest=$(realpath "${1:?dedicated build folder}")
test "$dest" != "$(realpath prism/products)"
mkdir -p "$dest"
node --input-type=module - <<'NODE'
import {readFileSync} from 'node:fs';
import {derive} from './tools/derive-contractions.mjs';
import assert from 'node:assert/strict';
assert.equal(derive(),readFileSync('prism/products/contractions.rs','utf8'));
NODE
cp prism/products/{rows.rs,grid.bin,consequence.rs,contractions.rs,direct.rs} "$dest/"
case "${2:-direct}" in
  direct) ;;
  grouped) node tools/derive-grouped.mjs "$dest/direct.rs" ;;
  oriented)
    cp prism/products/orientation.rs "$dest/"
    node --input-type=module - "$dest/direct.rs" <<'NODE'
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const path=process.argv[2],source=readFileSync(path,'utf8');
const start=source.indexOf('#[inline(always)]\nfn walk_grid<');
const end=source.indexOf('#[inline(always)]\nfn expert<',start);
assert.ok(start>=0&&end>start);
writeFileSync(path,source.slice(0,start)+'include!("orientation.rs");\n'+source.slice(end));
NODE
    ;;
  factored)
    cp prism/products/factors.rs "$dest/"
    node --input-type=module - "$dest/contractions.rs" <<'NODE'
import {writeFileSync} from 'node:fs';
import {derive} from './tools/derive-contractions.mjs';
writeFileSync(process.argv[2],derive(true));
NODE
    ;;
  *) echo 'Unknown contraction lowering' >&2; exit 1 ;;
esac
printf '\n#[path="direct.rs"]\npub mod direct;\n' >>"$dest/rows.rs"
