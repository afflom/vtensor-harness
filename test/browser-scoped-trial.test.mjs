import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {qualify,reconciliation} from '../tools/scoped-operand/review.mjs';
import {agreement} from '../tools/scoped-operand/verify.mjs';
const read=file=>JSON.parse(readFileSync(file));
const evidence=key=>read('prism/scoped-operand/'+key+'.json');

test('browser grant, historical executables, clocks and decision replay together',async()=>{
  const {exposure,scopedTrial,diagnostic}=await qualify(read);
  assert.equal(exposure.reference,diagnostic.result);
  for(const [k,p] of Object.entries(exposure.phases)){
    const cost=diagnostic.costs[k];
    assert(p.coveredUs>0&&p.coveredUs<=cost.denseDispatch);
    assert.equal(p.otherUs+p.coveredUs,cost.total);
  }
  const {eligible,failed,selected,modules}=scopedTrial;
  assert.equal(eligible,!failed.length);
  assert.equal(selected,modules[Number(eligible)].module);
  const result={scopedTrial,diagnostic};
  const owner=evidence('owner'),observer=read('prism/graph-cost/owner.json');
  assert.throws(()=>reconciliation(result,owner,owner));
  assert.throws(()=>reconciliation(result,{...owner,base:observer.wasm},observer));
  assert.throws(()=>reconciliation(result,owner,{...observer,worker:{}}));
  assert.throws(()=>reconciliation({...result,scopedTrial:{...scopedTrial,eligible:!eligible}},owner,observer));
  const trial={program:evidence('program'),rows:evidence('rows'),image:evidence('linked'),
    permission:evidence('permission').checkpoint.checkpointKappa,sweep:evidence('oracle')};
  assert.deepEqual(agreement(trial).owner,evidence('owner'));
  for(const mutate of [
    r=>r.program.permission=r.program.program,
    r=>r.program.proof.fields.pop(),
    r=>r.rows.records.pop(),
    r=>r.rows.records[0].widths.reverse(),
    r=>r.sweep.scales--,
    r=>r.image.module=r.rows.modules[0].module,
    r=>Object.values(r.image.sites)[0].stats.copies++,
    r=>Object.values(r.image.sites)[0].calls.push('call $other')
  ]){
    const changed=structuredClone(trial);
    mutate(changed);
    assert.throws(()=>agreement(changed));
  }
});
