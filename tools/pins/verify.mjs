import {predecessor} from '../interleave/history.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {comparison} from './comparison.mjs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as history} from '../segments/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {publishedWorker} from '../worker-identity.mjs';
import {deployed} from '../equations/verify.mjs';
import {lower} from './site.mjs';
import {fields} from './telemetry.mjs';
import {baseline,verifyPreviousDelivery} from './control.mjs';
import {program} from './program.mjs';
import {verifySample,verifyPins} from './sample.mjs';
import {hash,bundle} from './lower.mjs';
import parent from '../../prism/segments/lifecycle.json' with {type:'json'};
import authority from '../../prism/segments/equivalence.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function validate(pairs,browser){
  const order=[browser,baseline,baseline,browser,baseline,browser,browser,baseline];
  assert.equal(pairs.length,order.length);
  for(const [i,p] of pairs.entries()){
    const source=order[i];
    for(const snapshot of [p.before,p.after]){
      assert(snapshot.load.length>0&&snapshot.load.every(v=>Number.isFinite(v)&&v>=0));
      assert(Number.isSafeInteger(snapshot.freeBytes)&&snapshot.freeBytes>=0);
    }
    assert.deepEqual(p.worker,source.worker);
    assert.equal(p.binding,identity(source.binding.modules));
    assert.deepEqual(p.scores,parent.runs.prefill.scores);
    assert.deepEqual(p.usage,parent.runs.prefill.usage);
    for(const key of ['routingWidth','workers','loaderBytes','verifiedBytes','transportPeakBytes','rowProofBytes'])
      assert.equal(p[key],pairs[0][key],key);
    for(const key of ['readyMs','elapsedMs','verifyMs','wallMs','sourceBytes','leafReads'])
      assert(Number.isFinite(p[key])&&p[key]>0,key);
    assert(p.verifyMs<=p.readyMs&&p.readyMs+p.elapsedMs<=p.wallMs);
    const peers=Math.min(p.routingWidth,p.workers)-1;
    assert(Number.isSafeInteger(peers)&&peers>=0);
    const extra=source===browser?peers*browser.binding.operand.laneBytes:0;
    assert.equal(p.verificationBytes-pairs[1].verificationBytes,
      source.binding.operand.memory-baseline.binding.operand.memory+extra);
    verifyPins(p.pins,source.binding.operand.telemetry.fields);
    const {expertReplies,tableBytes}=p.traffic;
    assert(Number.isSafeInteger(expertReplies)&&expertReplies>0);
    if(source===browser){
      assert.equal(p.pins.proofJobs,p.leafReads);
      assert(p.pins.proofLanes<=peers);
      if(peers)assert(p.pins.proofTransfers>0);
      assert.equal(expertReplies,p.pins.dictionaryTransfers);
      assert.equal(tableBytes,p.pins.dictionaryBytes);
      assert(tableBytes>0&&tableBytes<=browser.binding.operand.directory.bytes);
      assert(p.pins.dictionaryReuses>0);
      // In the fresh worker the only other source reads are the verified
      // embedding groups. Every expert byte must enter a private offer.
      assert.equal(p.pins.operandEarlyBytes,p.sourceBytes-p.rowProofReads);
      assert.equal(p.pins.operandCommittedBytes,p.pins.operandReservedBytes);
      assert.equal(p.pins.operandPlacedBytes,p.pins.operandCommittedBytes);
    }else{
      assert.deepEqual(p.traffic,pairs[0].traffic);
    }
    for(const key of ['operandAcquires','operandShares','operandPins','operandDrains'])
      assert.equal(p.pins[key],source.runs.prefill.pins[key]);
  }
}
export async function plan(dir,live=false){
  const browser=read(dir,'lifecycle'),site=read(dir,'site'),pairs=read(dir,'pairs');
  const {compiled,...binding}=await lower();
  for(const [name,text] of Object.entries(compiled))assert.equal(identity(text),binding.modules[name]);
  assert.deepEqual(browser.binding,binding);
  verifySample(browser);
  validate(pairs,browser);
  const report=comparison(pairs,browser);
  assert.equal(readFileSync(join(dir,'comparison.md'),'utf8'),report);
  const withdrawal=read(dir,'withdraw');
  assert.deepEqual(withdrawal.worker,browser.worker);
  assert.equal(withdrawal.aborted,true);
  assert.equal(withdrawal.survivor.operandPrepares,0);
  assert.equal(withdrawal.survivor.proofJobs,0);
  assert.equal(withdrawal.survivor.proofLanes,0);
  assert.equal(withdrawal.queued,'AbortError');
  assert.equal(withdrawal.outcome,'cancelled');
  assert.deepEqual(withdrawal.scores,parent.runs.cold.scores);
  assert.deepEqual(withdrawal.usage,parent.runs.cold.usage);
  for(const key of ['withdrawn','survivor']){
    verifyPins(withdrawal[key]);
    assert(withdrawal[key].operandPins>0);
  }
  if(live){
    assert.deepEqual(site,current());
    assert.deepEqual(browser.worker,read('prism','worker'));
    assert.equal(browser.worker.workerSha256,publishedWorker());
    assert.equal(browser.wasmSha256,hash(deployed()));
    const chunks=Object.keys(site).filter(f=>f.endsWith('.js')).map(f=>readFileSync(f,'utf8'));
    const scripts=chunks.filter(s=>s.includes('Unsettled browser operand lease'));
    assert.equal(scripts.length,1);
    const [script]=scripts;
    for(const term of ['Unsettled verification lane','Invalid verification receipt','Invalid dictionary authority','Unbound expert dictionary','Invalid dictionary receipt',
      'Missing verified row binding','Indexed row identity mismatch',
      'Invalid browser operand lease','Descriptor overlaps provider lease','transferToFixedLength',binding.operand.record.key,binding.operand.record.wasm,...Object.keys(fields)])
      assert(script.includes(term),term);
    // Recover the exact worker string. Both the new prelude and every
    // retained byte of the original worker body have independent witnesses.
    const [match]=script.matchAll(/`(var PrismFrame=(?:[^\\`]|\\[\s\S])*)`/g);
    const worker=match[1].replace(/\\([\s\S])/g,'$1');
    assert.equal(hash(worker),browser.worker.workerSha256);
    const first=(await bundle(program())).length;
    assert.equal(hash(worker.slice(0,first)),binding.operand.prelude);
    const control=(await bundle())+worker.slice(first).replace('PrismFrame.receiveFixed(','PrismFrame.receive(');
    assert.equal(hash(control),parent.worker.workerSha256);
  }
  const steps=[];
  function add(id,value,paths,...requires){
    const inputs=paths.map(path=>[path,predecessor(path)]);
    steps.push({id,payloadKappa:identity({value,inputs}),requires});
    return id;
  }
  const prior=add('history',await history('prism/segments'),['tools/pins/history.mjs',
    'prism/pins/predecessor.json','tools/segments/verify.mjs','tools/equations/browser.mjs']);
  const control=add('control',await verifyPreviousDelivery(),['tools/pins/control.mjs','prism/pins/control.json'],prior);
  const guest=add('incidence',binding.operand,['prism/obligations/equations.json',
    'prism/obligations/compile.mjs','prism/obligations/instance.mjs','tools/build-obligations.mjs',
    'prism/obligations/demand.mjs','tools/pins/program.mjs'],control);
  const projection=add('dictionary',binding.operand.directory,['prism/experts.json','src/prism/intent.mjs',
    'prism/obligations/observation.mjs','prism/obligations/observation.test.mjs',
    'tools/pins/dictionary.mjs','tools/pins/resolve.mjs','tools/pins/receipts.mjs'],control);
  const verification=add('parallel-verify',binding.operand.laneBytes,
    ['prism/verifier.json','src/prism/payload.mjs','tools/pins/lane.mjs','tools/pins/lanes.mjs'],projection);
  const owner=add('leases',binding,['tools/pins/lower.mjs','tools/pins/owner.mjs','tools/pins/ingress.mjs',
    'tools/pins/site.mjs','tools/pins/telemetry.mjs','test/browser-pins.test.mjs'],guest,verification);
  const inference=add('lifecycle',browser,['tools/pins/sample.mjs','tools/pins/suite.mjs'],owner);
  const release=add('withdrawal',withdrawal,['tools/pins/withdraw.mjs'],owner);
  const measurements=add('orders',{pairs,report},['tools/pins/trial.mjs','tools/pins/comparison.mjs'],owner);
  add('delivery',site,['tools/pins/verify.mjs','tools/pins/seal.mjs','test/pages.test.mjs',
    'test/delivery.test.mjs','tools/pins/package.mjs','tools/pins/reproduce.sh'],inference,measurements,release);
  return {action:'create',initialCredits:authority.checkpoint.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    writeFileSync(join(dir,'comparison.md'),comparison(read(dir,'pairs'),read(dir,'lifecycle')));
    const graph=await plan(dir,true);
    writeRecord(join(dir,'equivalence.json'),await issue(graph));
  }
  console.log(await verify(dir,true));
}
