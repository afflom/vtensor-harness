import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {plan,validate,verify} from '../tools/readiness/verify.mjs';
import {check} from '../tools/qualify-flows.mjs';
import {provider} from '../tools/readiness/operand.mjs';
import result from '../prism/readiness/result.json' with {type:'json'};
import receipt from '../prism/readiness/equivalence.json' with {type:'json'};
import emission from '../prism/readiness/emission.json' with {type:'json'};

const dir='prism/readiness';
const base=emission.validation.prismModel.facets.desiredState.execution.context.parallelSequences;

test('the input layout and a fresh physical binding precede delivery',()=>{
  assert.equal(verify(dir),receipt.checkpoint.checkpointKappa);
  const proposal=plan(dir);
  proposal.steps.find(step=>step.id==='actual-demand').requires.shift();
  assert.throws(()=>check(proposal,receipt));
  assert.throws(()=>provider(Buffer.from('unverified numerical implementation')));
});

test('activation evidence cannot be replaced by an execution hit or an unrelated plan',()=>{
  for(const corrupt of [
    rows=>rows.shift(),
    rows=>rows[0].reused=1,
    rows=>rows.find(row=>row.width>base).compiled=0,
    rows=>rows.find(row=>row.reused).descriptors++,
    rows=>rows.filter(row=>row.width===base&&row.reused).forEach(row=>row.compiled++),
    rows=>rows[0].us=-1
  ]){
    const trial=structuredClone(result.teams);
    corrupt(trial.layouts);
    assert.throws(()=>validate(trial,base));
  }
});

test('the admitted application records planning separately from memory and inference',async t=>{
  const tmp=mkdtempSync(join(tmpdir(),'prism-ready-'));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const tree=join(tmp,'tree');
  execFileSync(process.execPath,['tools/readiness/materialize.mjs',tree]);
  assert.match(readFileSync(join(tree,'native/host.sh'),'utf8'),/native\/readiness\/host.diff/);
  const {createTelemetry}=await import(pathToFileURL(join(tree,'src/telemetry.mjs')));
  const sdk=createTelemetry();
  try{
    const {layouts}=result.teams;
    const {modelKappa:providerKappa}=result.build;
    for(const layout of layouts)sdk.providerLayout(layout,{providerKappa});
    const {metrics}=await sdk.snapshot();
    const metric=name=>metrics.find(m=>m.descriptor.name==='vtensor.'+name).dataPoints;
    const counts=metric('layout.count');
    const total=key=>layouts.reduce((n,r)=>n+r[key],0);
    for(const [label,key] of [['compiled','compiled'],['position.reused','reused']])
      assert.equal(counts.find(p=>p.attributes['prism.layout']===label).value,total(key));
    assert.equal(metric('layout.width')[0].value,layouts.at(-1).width);
    assert.equal(Math.round(metric('layout.duration')[0].value*1e6),total('us'));
    assert.equal(metric('provider.memory').find(p=>p.attributes['vtensor.memory.kind']==='layout.descriptors').value,
      layouts.at(-1).descriptors);
  }finally{await sdk.shutdown();}
});
