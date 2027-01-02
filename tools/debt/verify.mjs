// Bind the counterfactual comparison before launching either timed arm.
// The Console gets dependency edges and digests only.
import assert from 'node:assert/strict';
import {cpSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {recovery,reentry} from '../../prism/obligations/reentry.mjs';
import {hash} from '../pins/lower.mjs';
import {project,inspect} from './events.mjs';
import {build,compiled,shadow} from './lower.mjs';
import {price} from './price.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import pin from '../../prism/volume/pin.json' with {type:'json'};
const {graph,read,sources}=await import('../headers/verify.mjs');
const {phases,clocks,tasks}=await import('../proof-owner/protocol.mjs');
const {comparison,audit}=await import('../proof-owner/verify.mjs');
const {history}=await import('../occupancy/settle.mjs');

async function seal(dir,name,plan,publish){
  const file=join(dir,name+'.json');
  if(publish){
    assert(!existsSync(file));
    writeRecord(file,await issue(plan));
  }
  return check(plan,read(dir,name));
}
const relation=[recovery().key,reentry().key];
const source=['test/browser-debt.test.mjs','src/prism/placement.mjs','src/prism/residency.mjs','src/prism/executable.mjs','src/prism/demand.mjs',
  'src/prism/gather.mjs','src/prism/lifetime.mjs','prism/obligations/reentry.mjs','prism/obligations/support.mjs',
  'tools/ready/lower.mjs','tools/settle/lower.mjs','tools/occupancy/probe.mjs','tools/grid-translation/probe.mjs',
  'tools/coefficient-grant/probe.mjs','tools/cover/trial.mjs','tools/proof-owner/measure.sh','tools/proof-owner/verify.mjs',
  'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs',
  ...['lower.mjs','events.mjs','price.mjs','trial.mjs','probe.mjs','qualify.sh','verify.mjs'].map(f=>'tools/debt/'+f)];

async function stage(dir){
  const root=join(dir,'..'),control=join(root,'control'),target=join(root,'candidate');
  const diag=join(root,'shadow/results');
  const record=read(diag,'owner');
  assert.deepEqual(record.worker,(await build(control,shadow)).proof);
  const {output,proof}=await build(control,price);
  assert(!output.includes('prismLedger'));
  cpSync(control,target,{recursive:true,errorOnExist:true,force:false});
  writeFileSync(join(target,'esm/index.js'),output);
  writeRecord(join(dir,'owner.json'),{worker:proof,wasm:prior.wasmSha256,base:prior.worker,relation});
  writeRecord(join(dir,'diagnostic.json'),record);
  writeRecord(join(dir,'observed.json'),read(diag,'stream'));
  const events=project(JSON.parse(readFileSync(join(diag,'stream.json.events'))));
  writeFileSync(join(dir,'events.json.gz'),gzipSync(JSON.stringify(events)),{flag:'wx'});
  writeRecord(join(dir,'exposure.json'),inspect(events));
}
export async function protocol(dir,publish=false){
  if(publish){
    for(const phase of Object.keys(phases))for(const arm of phases[phase])for(const task of tasks)
      assert(!existsSync(join(dir,[phase,arm,task].join('-')+'.json')));
    await stage(dir);
  }
  const owner=read(dir,'owner'),observer=read(dir,'diagnostic');
  const program=await compiled(price),auditCode=await compiled(shadow);
  assert(!program.includes('prismLedger')&&auditCode.includes('prismLedger'));
  const control=await compiled((name,text)=>text);
  assert.equal(hash(control),prior.binding.operand.prelude);
  assert.deepEqual(owner.relation,relation);
  for(const b of [owner,observer]){
    assert.deepEqual(b.base,prior.worker);
    assert.equal(b.wasm,prior.wasmSha256);
    assert.equal(b.worker.modelKappa,b.base.modelKappa);
  }
  for(const k of ['workerSha256','moduleSha256']){
    const digests=[owner.worker[k],observer.worker[k],prior.worker[k]];
    assert.equal(new Set(digests).size,digests.length);
    for(const v of digests)assert.match(v,/^[a-f0-9]{64}$/);
  }
  const sample=read(dir,'observed'),work=audit(sample,'candidate','stream',observer);
  const bytes=gunzipSync(readFileSync(join(dir,'events.json.gz')));
  const evidence=inspect(JSON.parse(bytes));
  assert.deepEqual(evidence,read(dir,'exposure'));
  for(const [k,v] of Object.entries(evidence.totals))assert.equal(v,sample.counters[k],k);
  const plan=graph([
    ['baseline',[],{pin,worker:prior.worker,wasm:prior.wasmSha256,source:sources(source)}],
    ['price',['baseline'],{recovery:recovery(),reentry:reentry()}],
    ['observer',['price'],{observer,code:hash(auditCode)}],
    ['ledger',['observer'],{events:hash(bytes),evidence,sample,work}],
    ['candidate',['price'],{owner,code:hash(program)}],
    ['comparison',['candidate','ledger'],{phases,tasks,clocks,rule:'no regression on any endpoint with improvement per order and combined'}]
  ]);
  return seal(dir,'protocol',plan,publish);
}
export async function verify(dir,action){
  const agreement=await protocol(dir,action==='commit');
  if(action==='commit')return agreement;
  const lifecycle=read(dir,'check-candidate-lifecycle');
  history(lifecycle);
  const errors=['damage','gap'].map(task=>{
    const r=read(dir,'check-candidate-'+task);
    assert.deepEqual(r,read('prism/headers',task));
    return r;
  });
  const {rows,ledger,price:cost}=comparison(dir);
  const choice={...cost,ledger,selected:cost.gate.eligible?read(dir,'owner').worker:prior.worker};
  const plan=graph([
    ['protocol',[],agreement],['integrity',['protocol'],{errors,lifecycle}],
    ['execution',['protocol'],{rows,ledger}],['selection',['integrity','execution'],choice]
  ]);
  const receipt=await seal(dir,'equivalence',plan,action==='issue');
  if(action==='issue')writeRecord(join(dir,'decision.json'),choice);
  assert.deepEqual(choice,read(dir,'decision'));
  return receipt;
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
