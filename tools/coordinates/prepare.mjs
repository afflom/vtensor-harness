import {extendProvider} from '../words/extend.mjs';
import parent from '../../prism/resolution/result.json' with {type:'json'};
extendProvider('native/coordinates',parent);

// Project-local Verdant sources are temporary, just like the Cargo and
// rustup roots. Exclude the build location from diagnostic source names.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
const path='native/assemble.sh';
const assemble=readFileSync(path,'utf8');
const run='bash .local/build/production.sh';
assert.equal(assemble.split(run).length,2);
writeFileSync(path,assemble.replace(run,()=>`sed -i '/^export RUSTFLAGS=/a export RUSTFLAGS="$RUSTFLAGS --remap-path-prefix=$root=/provider-source"' .local/build/production.sh
grep -Fq -- '--remap-path-prefix=$root=/provider-source' .local/build/production.sh
${run}
if grep -aFq -- "$PWD/" .local/build/provider/release/libvtensor_backend.so; then
  echo 'Local build path in native provider' >&2
  exit 1
fi`));
