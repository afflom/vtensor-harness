import assert from 'node:assert/strict';
import {existsSync,readFileSync,writeFileSync,cpSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {seal} from '../graph-cost/protocol.mjs';
import {admit} from './admit.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import grant from '../../prism/cover/grant.json' with {type:'json'};
const {build,relation,fields,prelude}=await import('./lower.mjs');
const {comparison}=await import('../proof-owner/verify.mjs');
const {phases,clocks,tasks}=await import('../proof-owner/protocol.mjs');
const {history}=await import('../occupancy/settle.mjs');

const files=['tools/graph-cost/protocol.mjs','prism/obligations/support.mjs','prism/obligations/transport-credit.mjs',
  'tools/port-source/qualify.sh','tools/settle/site.mjs','tools/ready/lower.mjs','tools/segments/telemetry.mjs',
  'tools/coefficient-grant/probe.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs','tools/image/check.mjs',
  'tools/grid-translation/probe.mjs','tools/occupancy/probe.mjs','tools/occupancy/settle.mjs',
  'tools/proof-owner/measure.sh','test/browser-transport-credit.test.mjs',
  ...['lower.mjs','trial.mjs','qualify.sh','verify.mjs'].map(f=>'tools/transport-credit/'+f)];

async function stage(dir){
  const root=join(dir,'..'),control=join(root,'control'),target=join(root,'candidate');
  const {output,reader,telemetry,owner}=await build(control);
  const wasm=readFileSync(join(control,'esm/wasm/wllama.wasm'));
  assert.equal(createHash('sha256').update(wasm).digest('hex'),prior.wasmSha256);
  assert(!existsSync(target));
  cpSync(control,target,{recursive:true,errorOnExist:true,force:false});
  writeFileSync(join(target,'esm/index.js'),output);
  for(const tree of ['overlay','.build/ui/apps/chat']){
    const base=join(target,'examples/main',tree,'src/lib/wllama');
    for(const [name,source,expected] of [['weight-reader',reader,prior.binding.modules['weight-reader']],
      ['telemetry',telemetry,prior.binding.operand.telemetry.next]]){
      const file=join(base,name+'.mjs');
      assert.equal(identity(readFileSync(file,'utf8')),expected);
      writeFileSync(file,source);
    }
  }
  writeRecord(join(dir,'owner.json'),owner);
}

export async function protocol(dir,publish=false,platform){
  const permission=await admit(undefined,platform);
  assert.deepEqual(read(dir,'grant'),grant);
  if(publish){
    for(const [phase,arms] of Object.entries(phases))for(const arm of arms)for(const task of tasks)
      assert(!existsSync(join(dir,[phase,arm,task].join('-')+'.json')));
    await stage(dir);
  }
  const owner=read(dir,'owner');
  assert.equal(owner.wasm,prior.wasmSha256);
  assert.deepEqual(owner.base,prior.worker);
  assert.equal(owner.worker.modelKappa,prior.worker.modelKappa);
  for(const id of ['moduleSha256','workerSha256']){
    assert.match(owner.worker[id],/^[0-9a-f]{64}$/);
    assert.notEqual(owner.worker[id],prior.worker[id]);
  }
  assert.deepEqual(owner.relation,relation);
  assert.deepEqual(owner.fields,fields);
  assert.equal(owner.program,createHash('sha256').update(await prelude()).digest('hex'));
  return seal(dir,'protocol',graph([
    ['grant',[],{permission,grant,code:sources(files)}],
    ['support',['grant'],relation],
    ['worker',['support'],owner],
    ['observation',['worker'],{tasks,phases,clocks}]
  ]),publish);
}

export function charge(row){
  const c=row.counters;
  for(const k of ['issuedBytes','joinedBytes','withdrawnBytes','transportReservedBytes',...Object.values(fields)])
    assert(Number.isSafeInteger(c[k])&&c[k]>=0,k);
  assert(c.recycledBytes<=c.issuedBytes);
  assert.equal(c.recycledBytes===0,c.recycledJobs===0);
  assert(c.livePeakBytes>0&&c.livePeakBytes<=c.transportReservedBytes);
  return {jobs:c.recycledJobs,bytes:c.recycledBytes,peak:c.livePeakBytes,reserved:c.transportReservedBytes};
}
export async function verify(dir,mode='check',platform){
  const agreement=await protocol(dir,mode==='commit',platform);
  if(mode==='commit')return agreement;
  const lifecycle=read(dir,'check-candidate-lifecycle');
  history(lifecycle);
  const errors=['damage','gap'].map(task=>{
    const result=read(dir,'check-candidate-'+task);
    assert.deepEqual(result,read('prism/headers',task));
    return result;
  });
  const {rows,ledger,price}=comparison(dir);
  const live=Object.values(rows).flat().filter(r=>r.arm==='candidate').map(charge);
  assert(live.some(r=>r.jobs>0));
  const decision={...price,ledger,selected:price.gate.eligible?read(dir,'owner').worker:prior.worker};
  const plan=graph([
    ['protocol',[],agreement],
    ['integrity',['protocol'],{lifecycle,errors}],
    ['execution',['protocol'],{rows,ledger,live}],
    ['selection',['integrity','execution'],decision]
  ]);
  const result=await seal(dir,'equivalence',plan,mode==='issue');
  if(mode==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(read(dir,'decision'),decision);
  return result;
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
