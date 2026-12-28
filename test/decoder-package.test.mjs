import {test} from 'node:test';
import {mkdtempSync,rmSync,symlinkSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import manifest from '../decoder/distribution.json' with {type:'json'};
import receipts from '../decoder/prism/decoder-receipts.json' with {type:'json'};

test('the shipped decoder rebuilds from the release tree with all cross-checkpoint edges',t=>{
  const folder=mkdtempSync(join(tmpdir(),'decoder-build-'));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  const dir=join(folder,'package');
  execFileSync(process.execPath,['tools/assemble-decoder.mjs',dir]);
  symlinkSync(resolve('node_modules'),join(dir,'node_modules'),'dir');
  const checked=JSON.parse(execFileSync(process.execPath,['tools/distribution.mjs'],{cwd:dir}));
  assert.equal(checked.root,receipts.at(-1).checkpoint.checkpointKappa);
  assert.equal(checked.receipts,receipts.length);
  assert.equal(new Set(manifest.paths).size,manifest.paths.length);
});
