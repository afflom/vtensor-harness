import {execFileSync} from "node:child_process";
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/coordinates/result.json' with {type:'json'};
extendProvider('native/ordering',parent,'^cargo --config .*build --locked','"$repo/native/ordering/lower.sh"');

// Only the pinned vTensor target guarantees a stable ordered prefix for TOP_K.
function insert(path,anchor,prelude){
  const source=readFileSync(path,'utf8');
  assert.equal(source.split(anchor).length,2,path);
  writeFileSync(path,source.replace(anchor,()=>prelude+'\n'+anchor));
}
insert('native/host.sh','patch --batch --fuzz=0 -d "$root" -p1 < native/qwen-tokenizer.patch',
  'patch --batch --fuzz=0 -d "$root" -p1 < native/ordering/host.diff');
const before='bash .local/build/production.sh';
insert('native/assemble.sh',before,`cat >>.local/build/production.sh <<'CHECK'
rustc --edition 2021 -O -Cpanic=abort -L "dependency=$(dirname "$reference")" \\
  --extern "verdant_tensor=$reference" --extern "verdant_row_ranking=$(artifact verdant_row_ranking)" \\
  "$root/check.rs" -o "$root/check-ranking"
"$root/check-ranking"
CHECK`);
// Both source files already participate in the authenticated release.
execFileSync('patch',['--batch','--fuzz=0','-p1','-i','tools/ordering/demand.diff']);
