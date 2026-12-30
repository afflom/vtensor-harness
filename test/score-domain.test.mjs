import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import test from 'node:test';
import {validate,verify,plan} from '../tools/resolution/verify.mjs';
import {check} from '../tools/qualify-flows.mjs';
import current from '../prism/resolution/emission.json' with {type:'json'};
import previous from '../prism/continuity/emission.json' with {type:'json'};
import index from '../prism/resolution/index.json' with {type:'json'};
import receipt from '../prism/resolution/equivalence.json' with {type:'json'};

const folder='prism/resolution';
test('score domains close over the measured libraries, delivered service and exact continuation',()=>{
  assert.equal(verify(folder),receipt.checkpoint.checkpointKappa);
  const changed=plan(folder);
  changed.steps.find(s=>s.id.startsWith('scores-')).payloadKappa=index.cases[0].scores;
  assert.throws(()=>check(changed,receipt));
});
test('a foreign library, missing parallel trial or invalid clock cannot establish the comparison',()=>{
  const admit=x=>validate(x,current.validation.prismModel,previous.validation.prismModel);
  admit(index);
  for(const mutate of [
    x=>x.current=x.prior,
    x=>x.cases[0].samples.pop(),
    x=>x.cases[0].samples[0].ns[0]=-1,
    x=>x.cases=x.cases.filter(c=>c.streams===1)
  ]){
    const copy=structuredClone(index);
    mutate(copy);
    assert.throws(()=>admit(copy));
  }
});
test('the packaged score implementation is reconstructible from its verified predecessors',t=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-scores-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync(process.execPath,['tools/resolution/materialize.mjs',join(dir,'tree')]);
});
