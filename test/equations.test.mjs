import assert from 'node:assert/strict';
import test from 'node:test';
import {compile} from '../native/equations/compiler.mjs';
import domain from '../native/equations/domain.json' with {type:'json'};
import arithmetic from '../bare-metal/context/system/arithmetic.json' with {type:'json'};

test('ordered equations resolve the admitted scalar operations independently of local naming',()=>{
  const before=compile();
  const renamed=JSON.parse(JSON.stringify(domain).replaceAll('"correction"','"residual"'));
  assert.deepEqual(compile(renamed),before);
  assert.deepEqual(before.contract.operations,['accumulate','gain','product','sum']);
  const swapped=structuredClone(domain);
  swapped.delta.at(-1)[1][1][2][1].reverse();
  assert.throws(()=>compile(swapped));
  const changed=structuredClone(domain);
  changed.hyper[0][4][3][1]='weight';
  assert.throws(()=>compile(changed));
  // A different, well-typed operand selection must invalidate the receipt.
  const substituted=structuredClone(domain);
  substituted.delta.at(-1)[1][2][2][2]='decay';
  assert.notEqual(compile(substituted).contract.program,before.contract.program);
  const stale=structuredClone(arithmetic);
  stale.admission.prismModel.facets.desiredState.execution.functions.product.result[0]='add32';
  assert.throws(()=>compile(domain,stale));
});
test('no execution without precision, projection obligations, aligned views and ordered state',()=>{
  for(const alter of [
    d=>{d.rms[0][2]='zero32';},
    d=>{d.hyper[0][3]='lanes';},
    d=>{d.rms[1][2][0]='sqrt';},
    d=>{d.rms.pop();},
    d=>{d.delta.splice(1,1);},
    d=>{d.delta.splice(2,1);},
    d=>{d.delta.at(-1)[1].reverse();},
    d=>{d.delta.at(-1)[1].pop();},
    d=>{d.delta.at(-1)[1][1][2][1][2][2]='queries';},
    d=>{d.delta.at(-1)[1][2][2][2]='queries';},
    d=>{d.delta.push(['write','state']);},
  ]){
    const invalid=structuredClone(domain);
    alter(invalid);
    assert.throws(()=>compile(invalid),String(alter));
  }
});

import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {plan,verify,deployed} from '../tools/equations/verify.mjs';
import {verifyBrowser} from '../tools/equations/browser.mjs';
import {check} from '../tools/qualify-flows.mjs';
import {host} from '../tools/equations/host.mjs';
import receipt from '../prism/equations/equivalence.json' with {type:'json'};
import observed from '../prism/equations/browser.json' with {type:'json'};

test('the joint receipt requires numerical checks, physical execution on both targets and restoration',()=>{
  const dir='prism/equations';
  assert.equal(verify(dir),receipt.checkpoint.checkpointKappa);
  const graph=plan(dir);
  graph.steps.at(-1).requires.pop();
  assert.throws(()=>check(graph,receipt));
  const changed=structuredClone(observed);
  changed.runs.prefill.scores[0][1][0][1]+=1;
  assert.throws(()=>verifyBrowser(changed,deployed()));
  assert.throws(()=>host(Buffer.from('unverified host')));
});
test('the measured Linux source tree is reconstructible with both admission boundaries',t=>{
  const tmp=mkdtempSync(join(tmpdir(),'prism-equations-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const tree=join(tmp,'tree');
  execFileSync(process.execPath,['tools/equations/materialize.mjs',tree]);
  const script=readFileSync(join(tree,'native/assemble.sh'),'utf8');
  assert.match(script,/native\/ordering\/lower\.sh/);
  assert.match(script,/native\/equations\/lower\.sh/);
});
