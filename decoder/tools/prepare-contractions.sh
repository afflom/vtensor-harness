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
form=compact
case "${2:-direct}" in
  direct) ;;
  grouped) form=unrolled ;;
  oriented)
    cp prism/products/orientation.rs "$dest/"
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
node tools/derive-grouped.mjs "$dest/direct.rs" "$form"
node tools/derive-grid.mjs "$dest" "${2:-direct}"
printf '\n#[path="direct.rs"]\npub mod direct;\n' >>"$dest/rows.rs"
