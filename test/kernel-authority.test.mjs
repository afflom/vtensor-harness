import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import test from 'node:test';
import {check} from '../tools/qualify-flows.mjs';
import {plan,verify} from '../tools/coordinates/verify.mjs';
import receipt from '../prism/coordinates/equivalence.json' with {type:'json'};
import emission from '../prism/coordinates/emission.json' with {type:'json'};

const dir='prism/coordinates';
test('every generated kernel and both forms of numerical evidence are bound to delivery',()=>{
  assert.equal(verify(dir),receipt.checkpoint.checkpointKappa);
  const proposal=plan(dir);
  const {coordinates}=emission.validation.prismModel.facets.desiredState.execution.schedule;
  const required=coordinates.kernels.map(x=>x.library);
  const execution=proposal.steps.find(s=>s.id==='executable');
  assert(required.length);
  for(const name of required){
    assert(execution.requires.includes(name));
    const changed=structuredClone(proposal);
    changed.steps.find(s=>s.id===name).payloadKappa=coordinates.identity;
    assert.throws(()=>check(changed,receipt));
  }
  const changed=structuredClone(proposal);
  changed.steps.at(-1).requires.pop();
  assert.throws(()=>check(changed,receipt));
});

test('an admitted source reconstruction links the generated dependencies before compiling',t=>{
  const dir=mkdtempSync(join(tmpdir(),'prism-kernels-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const tree=join(dir,'tree');
  execFileSync(process.execPath,['tools/coordinates/materialize.mjs',tree]);
  const script=readFileSync(join(tree,'native/assemble.sh'),'utf8');
  assert.match(script,/source native\/coordinates\/lower.sh/);
  assert.match(script,/--remap-path-prefix=\$root=\/provider-source/);
});
