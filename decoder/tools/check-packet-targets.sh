#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cp prism/products/{rows.rs,grid.bin,consequence.rs} "$work/"
cp tools/packing-check.rs "$work/lib.rs"
node --input-type=module - "$work" <<'NODE'
import {derivePacking} from './tools/derive-packing.mjs';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
const {ports,source}=derivePacking();
writeFileSync(join(process.argv[2],'packing.rs'),source);
writeFileSync(join(process.argv[2],'ports.rs'),Object.entries(ports)
  .map(([key,method])=>'pub use packing::'+method+' as '+key.toLowerCase()+';').join('\n'));
NODE
for target in thumbv7em-none-eabihf wasm32-unknown-unknown;do
  flags=()
  if [[ "$target" == wasm32-* ]];then flags=(-Ctarget-feature=+simd128);fi
  rustc --edition=2021 -O -Adead_code --crate-type rlib --target "$target" "${flags[@]}" "$work/lib.rs" -o "$work/$target.rlib"
done
rustc --edition=2021 -O -Adead_code --test "$work/lib.rs" -o "$work/compare"
"$work/compare"
