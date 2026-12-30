import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {check} from '../tools/qualify-flows.mjs';
import {plan,verify} from '../tools/words/verify.mjs';

const dir='prism/word-views';
test('storage and reduction evidence is bound to the exact delivered provider',()=>{
  const {checks,receipt}=JSON.parse(readFileSync(join(dir,'contractions.json')));
  assert(verify(dir));
  for(const mutate of [
    rows=>rows.pop(),
    rows=>rows[0].patterns--,
    rows=>rows[0].width++,
    rows=>rows[0].wallNs[0]++,
    rows=>rows[0].storage=rows[1].storage,
  ]){
    const changed=structuredClone(checks);
    mutate(changed);
    assert.throws(()=>check(plan(dir,changed),receipt));
  }
});

test('the native client and service reproduce the independently admitted application',t=>{
  const temp=mkdtempSync(join(tmpdir(),'prism-storage-'));
  t.after(()=>rmSync(temp,{recursive:true,force:true}));
  const tree=join(temp,'service');
  execFileSync(process.execPath,['tools/words/materialize.mjs',tree]);
  execFileSync(process.execPath,['--test','test/sequences.test.mjs'],{cwd:tree});
});
