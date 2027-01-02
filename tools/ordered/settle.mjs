import assert from 'node:assert/strict';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {read,graph,sources} from '../headers/verify.mjs';
import {block} from '../occupancy/verify.mjs';
import {traffic} from '../../prism/obligations/traffic.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {history} from '../occupancy/settle.mjs';
import {verify,compare} from './verify.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {inspect} from '../package-source/verify.mjs';
import {stalls} from '../residual/pressure.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import prefill from '../../prism/occupancy/control-prefill.json' with {type:'json'};
import stream from '../../prism/occupancy/control-stream.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};

export function audit(row,binding){
  assert.equal(row.arm,'candidate');
  assert.equal(row.binding,identity(binding));
  assert.deepEqual(binding.worker,prior.worker);
  assert.equal(binding.wasm,prior.wasmSha256);
  assert.equal(binding.plan.root,pin.root);
  assert.equal(row.provider,prior.activation.providerKappa);
  assert(['prefill','stream'].includes(row.task));
  const reference=row.task==='prefill'?prefill:stream;
  for(const key of ['usage','workers','available','routing','unconfirmed','loaderBytes','preflight','joint'])
    assert.deepEqual(row[key],reference[key]);
  if(row.task==='prefill'){
    assert.deepEqual(row.scores,prefill.scores);
    assert.equal(row.sourceBytes,prefill.sourceBytes);
  }else assert.equal(row.text,stream.text);
  const c=row.counters;
  for(const key of ['routeMacs','routeCoefficients','transportColumns','proofLanes','proofJobs'])
    assert.equal(c[key],reference.counters[key]);
  verifyPins(c);
  assert.equal(c.operandAbandonedBytes,0);
  assert.equal(c.proofTransfers,c.proofReturns);
  assert(c.poolPeakBytes<=c.poolCapacityBytes);
  for(const key of ['runtimePeakBytes','verificationBytes','transportPeakBytes','sourceBytes','leafReads'])
    assert(Number.isSafeInteger(row[key])&&row[key]>0);
}
export function costs(binding){
  const bytes=binding.plan.files.reduce((n,f)=>n+f.size,0);
  assert.equal(bytes,pin.headerBytes+pin.volume.bytes);
  return {logicalBytes:bytes,ordered:{logicalSources:binding.plan.files.length,operandSlices:0,
    mountMetadataBytes:0,fileBytes:bytes},volume:{logicalSources:pin.runs.length,
    operandSlices:pin.runs.reduce((a,b)=>a+b,0),mountMetadataBytes:pin.catalogBytes+pin.headerBytes,
    fileBytes:pin.volume.size+pin.catalogBytes+pin.headerBytes}};
}
export async function settle(dir,action){
  const protocol=await verify(dir),binding=read(dir,'binding');
  const first=block(dir,'first'),reverse=block(dir,'reverse');
  const decision=compare(first,reverse);
  const rejected=['gap','damage'].map(key=>{
    const result=read(dir,key);
    assert.deepEqual(result,read('prism/headers',key));
    return result;
  });
  const arithmetic=['prefill','stream'].map(key=>{
    const result=read(dir,key);
    assert.equal(result.task,key);
    audit(result,binding);
    return result;
  });
  const {key,resolve}=traffic();
  const ledger={key,records:arithmetic.map(r=>({task:r.task,
    ...resolve({...r.counters,sourceBytes:r.sourceBytes,leafReads:r.leafReads})}))};
  const lifecycle=read(dir,'lifecycle');
  history(lifecycle);
  const volume=read(dir,'volume');
  const candidate=read(dir,'candidate');
  assert.equal(volume.address,candidate.address);
  assert.equal(volume.arm,'candidate');
  inspect(volume.chat);
  assert.equal(volume.chat.appCacheEntries,candidate.files);
  stalls(volume);
  const placement=costs(binding);
  const code=sources(['prism/obligations/traffic.mjs','tools/ordered/snapshot.mjs','tools/ordered/probe.mjs','tools/ordered/settle.mjs','tools/ordered/qualify.sh',
    'tools/occupancy/settle.mjs','tools/probe-browser.mjs','tools/cover/trial.mjs',
    'test/browser-ordered-source.test.mjs','test/browser-ordered-receipt.test.mjs']);
  const snapshot=read(dir,'snapshot');
  for(const key of ['file','part','assembled']){
    assert.equal(snapshot.initial[key].bytes,'initial');
    assert.equal(snapshot.reopened[key].bytes,'changed');
    for(const phase of ['revised','removed']){
      const v=snapshot[phase][key];
      assert(v.bytes===snapshot[phase==='revised'?'initial':'reopened'][key].bytes||typeof v.error==='string');
    }
  }
  const plan=graph([
    ['placement',[],{binding,placement,code,projection:read(dir,'projection')}],
    ['integrity',['placement'],{rejected,snapshot}],
    ['numerical',['integrity'],{arithmetic,lifecycle,ledger}],
    ['protocol',['placement'],protocol],
    ['compatibility',['integrity'],volume],
    ['observations',['numerical','protocol'],{first,reverse}],
    ['decision',['compatibility','observations'],decision]
  ]);
  if(action==='issue'){
    writeRecord(join(dir,'equivalence.json'),await issue(plan));
    writeRecord(join(dir,'decision.json'),decision);
    writeRecord(join(dir,'placement.json'),placement);
    writeRecord(join(dir,'traffic.json'),ledger);
  }
  assert.deepEqual(read(dir,'traffic'),ledger);
  assert.deepEqual(read(dir,'placement'),placement);
  assert.deepEqual(read(dir,'decision'),decision);
  return check(plan,read(dir,'equivalence'));
}
if(import.meta.main)console.log(await settle(...process.argv.slice(2)));
