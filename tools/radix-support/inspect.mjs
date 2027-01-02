import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {program} from './lower.mjs';

export function scan(folder){
  const {proof:{type}}=program();
  const instruction='i'+type.slice(1)+'.ctz';
  // Inspect the linked recurrent function. Static sites are separate
  // from the number of dynamic visits to each partial sum.
  const text=execFileSync('bash',['-c',`set -eo pipefail
    wasm-tools print "$1" | LC_ALL=C awk -v op="$2" '
    /^  \\(func / {active=$2=="$prism_delta"; if(active) found++}
    active && $1==op {n++}
    END {if(found!=1)exit 1;print n+0}'`,'inspect',join(folder,'esm/wasm/wllama.wasm'),instruction],{encoding:'utf8'});
  const sites=Number(text.trim());
  assert(Number.isSafeInteger(sites)&&sites>=0);
  return {instruction,sites};
}
if(import.meta.main)console.log(JSON.stringify(process.argv.slice(2).map(scan),null,2));
