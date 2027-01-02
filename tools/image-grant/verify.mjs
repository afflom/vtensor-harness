import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {relation} from '../../prism/obligations/family-grant.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import volume from '../../prism/volume/pin.json' with {type:'json'};
import {phases,clocks,tasks} from '../proof-owner/protocol.mjs';
const {comparison}=await import('../proof-owner/verify.mjs');
const {history}=await import('../occupancy/settle.mjs');
const {graph,sources,read}=await import('../headers/verify.mjs');
const {compile}=await import('./site.mjs');

const files=['tools/image-grant/verify.mjs','tools/image-grant/qualify.sh','tools/image-grant/site.mjs',
  'tools/image-grant/scope.mjs','tools/image-grant/probe.mjs','test/browser-image-grant.test.mjs',
  'tools/family-grant/views.mjs','tools/family-grant/lower.mjs','prism/obligations/family-grant.mjs',
  'tools/ready/lower.mjs','tools/ready/site.mjs','tools/arrival/site.mjs','src/prism/route-frontier.mjs',
  'tools/proof-owner/measure.sh','tools/proof-owner/verify.mjs','tools/proof-owner/protocol.mjs',
  'tools/occupancy/settle.mjs','tools/occupancy/probe.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs',
  'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs','src/prism/volume.mjs',
  'prism/obligations/proof-ledger.mjs','prism/obligations/support.mjs'];

async function seal(dir,name,plan,action){
  if(action==='issue'){
    const file=join(dir,name+'.json');
    assert(!existsSync(file));
    writeRecord(file,await issue(plan));
  }
  return check(plan,read(dir,name));
}
export async function protocol(dir,action){
  const {worker,...expected}=read(dir,'owner');
  const {binding}=await compile();
  assert.deepEqual(binding,expected);
  assert.equal(worker.modelKappa,prior.worker.modelKappa);
  for(const k of ['moduleSha256','workerSha256']){
    assert.match(worker[k],/^[0-9a-f]{64}$/);
    assert.notEqual(worker[k],prior.worker[k]);
  }
  if(action==='issue')assert(!existsSync(join(dir,'forward-candidate-prefill.json')));
  return seal(dir,'protocol',graph([
    ['domain',[],{volume,prior:prior.wasmSha256,worker:prior.worker,code:sources(files)}],
    ['authority',['domain'],relation()],
    ['reader',['authority'],binding.modules],
    ['worker',['authority'],{worker,operand:binding.operand}],
    ['observation',['reader','worker'],{binding,tasks,phases,clocks}]
  ]),action);
}
export async function verify(dir,action){
  const agreement=await protocol(dir);
  const lifecycle=read(dir,'check-candidate-lifecycle');
  history(lifecycle);
  const errors=['damage','gap'].map(task=>{
    const r=read(dir,'check-candidate-'+task);
    assert.deepEqual(r,read('prism/headers',task));
    return r;
  });
  const {rows,ledger,price}=comparison(dir);
  for(const block of Object.values(rows))for(const row of block){
    const c=row.counters;
    assert.equal(c.siblingIssuedBytes,c.siblingJoinedBytes+c.siblingWithdrawnBytes);
    if(row.arm==='candidate'){
      assert(c.relatedGrants>0&&c.grantBatches>0);
      assert.equal(c.dictionaryTransfers,c.grantBatches+c.relatedGrants);
      assert.equal(c.dictionarySelections,c.firstSelections+c.dictionaryReuses);
      const control=block.find(r=>r.task===row.task&&r.arm==='control');
      assert.equal(c.dictionaryTransfers,control.counters.dictionaryTransfers);
    }
  }
  const decision={...price,ledger,selected:price.gate.eligible?read(dir,'owner').worker:prior.worker};
  const plan=graph([
    ['protocol',[],agreement],
    ['integrity',['protocol'],{errors,lifecycle}],
    ['demand',['protocol'],{rows,ledger}],
    ['selection',['integrity','demand'],decision]
  ]);
  const receipt=await seal(dir,'equivalence',plan,action);
  if(action==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(read(dir,'decision'),decision);
  return receipt;
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  console.log(mode==='commit'?await protocol(dir,'issue'):await verify(dir,mode));
}
