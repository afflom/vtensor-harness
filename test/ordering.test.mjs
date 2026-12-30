import {replay} from '../tools/ordering/pressure.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import test from 'node:test';
import {check} from '../tools/qualify-flows.mjs';
import {plan,validate,verify} from '../tools/ordering/verify.mjs';
import {specialize} from '../native/ordering/lower.mjs';
import receipt from '../prism/ordering/equivalence.json' with {type:'json'};
import emission from '../prism/ordering/emission.json' with {type:'json'};
import trial from '../prism/ordering/ranking.json' with {type:'json'};

const dir='prism/ordering';
const model=emission.validation.prismModel;
test('native selection is sealed to the board relation and the two compared executables',()=>{
  assert.equal(verify(dir),receipt.checkpoint.checkpointKappa);
  const proposal=plan(dir);
  proposal.steps.find(s=>s.id==='ordered-prefix').requires.pop();
  assert.throws(()=>check(proposal,receipt));
  const rust=readFileSync('decoder/prism/products/rank.rs','utf8');
  const {relation:key}=validate(trial,model);
  assert.throws(()=>specialize({rust:rust+' ',key}));
  assert.throws(()=>specialize({rust,key:trial.current}));
});
test('shape, ordinal content, cost and storage evidence must agree',()=>{
  for(const change of [
    t=>t.current=t.prior,
    t=>t.cases[0].width++,
    t=>t.cases[0].samples[0].ns.pop(),
    t=>t.cases[0].samples[1].outputBytes++,
    t=>t.serial[0].indices=t.serial[1].indices
  ]){
    const changed=structuredClone(trial);
    change(changed);
    assert.throws(()=>validate(changed,model));
  }
});
test('reconstructed host and backend consume the same ordered selection contract',async t=>{
  const tmp=mkdtempSync(join(tmpdir(),'prism-ordering-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const tree=join(tmp,'tree');
  execFileSync(process.execPath,['tools/ordering/materialize.mjs',tree]);
  const read=name=>readFileSync(join(tree,'native',name),'utf8');
  assert.match(read('host.sh'),/native\/ordering\/host.diff/);
  assert.match(read('assemble.sh'),/native\/ordering\/lower.sh/);
  assert.match(read('assemble.sh'),/check-ranking/);
  await replay(tree);
});
