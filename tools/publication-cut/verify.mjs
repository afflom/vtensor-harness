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
const {audit}=await import('../proof-owner/verify.mjs');
const {tasks}=await import('../proof-owner/protocol.mjs');
const {history}=await import('../occupancy/settle.mjs');

const files=['tools/graph-cost/protocol.mjs','prism/obligations/support.mjs','prism/obligations/publication-cut.mjs',
  'tools/port-source/qualify.sh','tools/settle/site.mjs','tools/ready/lower.mjs','tools/segments/telemetry.mjs',
  'tools/coefficient-grant/probe.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs','tools/image/check.mjs',
  'tools/grid-translation/probe.mjs','tools/occupancy/probe.mjs','tools/occupancy/settle.mjs',
  'tools/proof-owner/protocol.mjs','tools/settle/lower.mjs','tools/pins/lane.mjs',
  'tools/pins/lanes.mjs','tools/publication-cut/observe.mjs','tools/publication-cut/price.mjs','test/browser-publication-cut.test.mjs',
  ...['lower.mjs','trial.mjs','qualify.sh','verify.mjs'].map(f=>'tools/publication-cut/'+f)];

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
    for(const key of [...tasks,'protocol','lifecycle','gap','damage','decision','equivalence'])
      assert(!existsSync(join(dir,key+'.json')));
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
    ['observation',['worker'],{tasks,clocks:['prefill','first','remaining'],scope:'observation'}]
  ]),publish);
}

const {partition}=await import('./price.mjs');
export async function verify(dir,mode='check',platform){
  assert(['commit','issue','check'].includes(mode));
  const agreement=await protocol(dir,mode==='commit',platform);
  if(mode==='commit')return agreement;
  const owner=read(dir,'owner'),lifecycle=read(dir,'lifecycle');
  history(lifecycle);
  const errors=['damage','gap'].map(k=>{
    const observed=read(dir,k);
    assert.deepEqual(observed,read('prism/headers',k));
    return observed;
  });
  const observations={},costs={};
  for(const task of tasks){
    const row=read(dir,task),ledger=audit(row,'candidate',task,owner);
    observations[task]={row,ledger};
    Object.assign(costs,partition(row));
  }
  const decision={selected:prior.worker,diagnostic:owner.worker,wasm:owner.wasm,costs};
  const result=await seal(dir,'equivalence',graph([
    ['protocol',[],agreement],
    ['integrity',['protocol'],{lifecycle,errors}],
    ['execution',['integrity'],observations],
    ['observation',['execution'],decision]
  ]),mode==='issue');
  if(mode==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(read(dir,'decision'),decision);
  return result;
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
