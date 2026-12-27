// Reproduce the actual distributed module tree in isolation.
import assert from "node:assert/strict";
import {cpSync,readFileSync,mkdirSync,symlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';

export function stage(root) {
  const out=resolve(root);
  mkdirSync(join(out,'src'));
  cpSync('src/prism',join(out,'src/prism'),{recursive:true});
  for(const path of ['prism','node_modules','src/telemetry.mjs'])
    symlinkSync(resolve(path),join(out,path));
  for (const file of ['grant','execution','provider','facets','application','intent','numerical','realization']) {
    const path='src/prism/'+file+'.mjs';
    assert.deepEqual(readFileSync(join(out,path)),readFileSync(path));
  }
}
if(import.meta.main)stage(process.argv[2]);
