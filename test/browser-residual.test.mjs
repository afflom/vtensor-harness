import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../src/prism/intent.mjs';
import {factors,partition} from '../prism/obligations/factor-cost.mjs';
import {compose} from '../tools/residual/lower.mjs';
import {histogram,meter} from '../tools/residual/meter.mjs';
import {stalls} from '../tools/residual/pressure.mjs';
import {read,tasks} from '../tools/residual/compare.mjs';
import {counts,boundary,coverage} from '../tools/residual/verify.mjs';
import {report} from '../tools/residual/report.mjs';
import {derive} from '../tools/linear-use/lower.mjs';
import {lower} from '../tools/scaled/lower.mjs';

const dir='prism/residual';
const evidence=k=>read(dir,k);
const proof=evidence('residual');
test('finite and borrowed programs consume the same admitted law, scales and grid',()=>{
  const projection=evidence('projection'),emission=evidence('emission');
  const {target}=derive(emission),scaled=lower();
  const compiled=compose(emission,projection);
  assert.deepEqual(compiled.proof,proof);
  assert.equal(identity(compiled.source),proof.output);
  assert(compiled.source.startsWith(scaled.source));
  const unit=compiled.source.slice(scaled.source.length);
  assert(unit&&target.endsWith(unit));
  assert.equal(identity(unit),proof.unit);
  for(const key of ['integer','admission','consumer','decision','grid']){
    const changed=structuredClone(projection);
    changed.linear[key]=identity({key});
    assert.throws(()=>compose(emission,changed));
  }
  projection.plan.relation.scope.reads[0].sharedOver.length=0;
  assert.throws(()=>compose(emission,projection));
});

test('multiplication counts follow the coefficient and consumer supports independently of prices',()=>{
  const {price}=factors();
  const {groups,lanes,words:partials}=proof;
  const {originalBytes:unit,scaledBytes:scaled}=evidence('layout');
  const {plan:{placement}}=evidence('projection');
  const inputs={prepared:groups,blocks:1,lanes,partials,unit,scaled};
  for(let width=1;width<=placement.width;width++){
    const {fold,expand,dependent,before,after,floor}=price({...inputs,consumed:width*groups});
    assert.equal(fold,groups*width*partials);
    assert.equal(expand,groups*lanes);
    assert.equal(dependent,expand*width);
    assert.equal(floor,Math.min(fold,expand));
    assert.equal(before,unit);
    assert.equal(after,scaled);
  }
  for(const consumed of [0,-1,0.25,Number.MAX_SAFE_INTEGER])
    assert.throws(()=>price({...inputs,consumed}));
  assert.throws(()=>price({...inputs,consumed:groups,partials:lanes+1}));
});

test('the diagnostic accounts for every compact visit including calibration and singleton demand',()=>{
  assert.deepEqual(meter().proof,evidence('meter'));
  const selection=evidence('selection');
  for(const task of tasks){
    const sample=evidence('exposure-'+task),size=proof.groups*proof.lanes;
    const {buckets}=histogram(sample,size);
    assert.deepEqual(buckets,selection.widths[task]);
    const calculated=counts(proof,selection.observed[task],evidence('layout'));
    assert.deepEqual(calculated,selection.activity[task].candidate);
    for(const phase of Object.keys(buckets)){
      for(const {columns} of buckets[phase]){
        const key=phase+columns;
        const support={...sample.support,[key]:sample.support[key]+size};
        assert.throws(()=>histogram({...sample,support},size));
      }
    }
  }
});

test('shared work and independent work partition every executed product exactly once',()=>{
  const {resolve}=partition();
  assert.throws(()=>resolve(1,1,2,0,1));
  assert.throws(()=>resolve(1,1,0,2,1));
  assert.throws(()=>resolve(0,Number.MAX_SAFE_INTEGER,0,0,2));
  assert.deepEqual(resolve(0,0,0,0,1),{total:0,exposed:0,other:0});
  const {observed,widths,reach}=evidence('selection');
  for(const k of tasks){
    const check=()=>coverage(proof,observed[k],widths[k],evidence('layout'));
    const row=check();
    assert.deepEqual(row,reach[k]);
    assert.equal(row.other+row.exposed,observed[k].demand.executedProducts);
    for(const {floor,fold,expand} of Object.values(row.phases))assert(floor<=Math.min(fold,expand));
    observed[k].demand.executedProducts++;
    assert.throws(check);
    observed[k].demand.executedProducts--;
    const [first]=widths[k].calibration;
    widths[k].calibration.push(first);
    assert.throws(check);
  }
});

test('all row digests and both finite scale domains are required together',()=>{
  const rows=evidence('rows'),unit=evidence('scales'),shared=evidence('shared');
  const check=()=>boundary(rows,unit,shared,evidence('layout'),proof);
  assert.deepEqual(check(),evidence('selection').limits);
  const accepted=shared.observations[0].accepted;
  shared.observations[0].accepted--;
  assert.throws(check);
  shared.observations[0].accepted=accepted;
  rows.observations.at(-1).digest=identity('changed');
  assert.throws(check);
});

test('host pressure is independent and malformed observation intervals fail closed',()=>{
  for(const task of tasks)for(const row of evidence(task)){
    const before=stalls(row);
    for(const k of Object.keys(before)){
      const r=structuredClone(row);
      r.after.pressure[k]=r.before.pressure[k]-1;
      assert.throws(()=>stalls(r));
      delete r.after.pressure[k];
      assert.throws(()=>stalls(r));
    }
  }
});

test('Console binds the composition and complete execution decision',()=>{
  assert.equal(report(dir),readFileSync(dir+'/README.md','utf8'));
});
