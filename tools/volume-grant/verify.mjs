import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {replace} from '../ready/lower.mjs';
import {relation as grant} from '../../prism/obligations/family-grant.mjs';
import {relation as coordinates} from '../../prism/obligations/pitch.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import volume from '../../prism/volume/pin.json' with {type:'json'};
import {phases,clocks,tasks} from '../proof-owner/protocol.mjs';
const {audit,price}=await import('../proof-owner/verify.mjs');
const {history}=await import('../occupancy/settle.mjs');
const {graph,sources,read}=await import('../headers/verify.mjs');
const {compile}=await import('./site.mjs');

// Preserve the entire sealed numerical oracle. The file arm must prove
// it actually ran without a volume. Never relabel its observations.
const filesURL=new URL('../proof-owner/verify.mjs?files',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==filesURL.href)return r;
  return {...r,source:replace(Buffer.from(r.source).toString(),
    'assert.equal(row.volume,true);','assert.equal(row.volume,false);')};
}});
const {audit:filesAudit}=await import(filesURL).finally(()=>hook.deregister());
const audits={image:audit,files:filesAudit};

const inputs=['tools/volume-grant/verify.mjs','tools/volume-grant/probe.mjs','tools/volume-grant/site.mjs',
  'tools/volume-grant/qualify.sh','test/browser-volume-grant.test.mjs','src/prism/physical-view.mjs',
  'prism/obligations/pitch.mjs','tools/pitch/lower.mjs','tools/image-grant/site.mjs',
  'tools/image-grant/scope.mjs','tools/image-grant/probe.mjs','tools/family-grant/views.mjs',
  'tools/family-grant/lower.mjs','prism/obligations/family-grant.mjs','tools/ready/lower.mjs',
  'tools/arrival/site.mjs','src/prism/route-frontier.mjs','tools/proof-owner/verify.mjs',
  'tools/proof-owner/protocol.mjs','tools/occupancy/settle.mjs','tools/occupancy/probe.mjs',
  'tools/cover/trial.mjs','tools/probe-browser.mjs','tools/column-domain/resolve.mjs',
  'tools/column-domain/settle.mjs','src/prism/volume.mjs','prism/obligations/proof-ledger.mjs',
  'prism/obligations/support.mjs','tools/headers/site.sh','pages/shards.mjs'];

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
  if(action==='issue')assert(!existsSync(join(dir,'image-forward-candidate-prefill.json')));
  return seal(dir,'protocol',graph([
    ['domain',[],{volume,prior:prior.wasmSha256,worker:prior.worker,code:sources(inputs)}],
    ['coordinates',['domain'],coordinates()],
    ['authority',['domain'],grant()],
    ['reader',['authority','coordinates'],binding.modules],
    ['worker',['authority','coordinates'],{worker,operand:binding.operand}],
    ['browser',['reader','worker'],{binding,shell:read(dir,'candidate')}],
    ['observation',['browser'],{tasks,phases,clocks,layouts:Object.keys(audits)}]
  ]),action);
}
export function compare(dir,layout){
  const owner=read(dir,'owner'),rows={},ledger=[];
  for(const [phase,order] of Object.entries(phases)){
    const block=rows[phase]=[];
    for(const task of tasks)for(const arm of order){
      const r=read(dir,[layout,phase,arm,task].join('-'));
      const proof=audits[layout](r,arm,task,owner);
      const c=r.counters;
      assert.equal(c.siblingIssuedBytes,c.siblingJoinedBytes+c.siblingWithdrawnBytes);
      if(arm==='candidate'){
        assert(c.relatedGrants>0&&c.grantBatches>0);
        assert.equal(c.dictionaryTransfers,c.grantBatches+c.relatedGrants);
        assert.equal(c.dictionarySelections,c.firstSelections+c.dictionaryReuses);
      }
      for(const key of ['mountMs','verifyMs','loadMs'])assert(r[key]>0&&r[key]<=r.readyMs);
      ledger.push({phase,arm,task,...proof});
      block.push(r);
    }
    for(const task of tasks){
      const [a,b]=block.filter(r=>r.task===task);
      assert.equal(a.counters.dictionaryTransfers,b.counters.dictionaryTransfers);
    }
  }
  return {rows,decision:{ledger,...price(rows)}};
}
export async function verify(dir,action){
  const agreement=await protocol(dir);
  const steps=[['protocol',[],agreement]],decisions={};
  for(const layout of Object.keys(audits)){
    const lifecycle=read(dir,layout+'-lifecycle');
    history(lifecycle);
    const errors=['damage','gap'].map(task=>{
      const r=read(dir,layout+'-'+task);
      assert.deepEqual(r,read('prism/headers',task));
      return r;
    });
    const {rows,decision}=compare(dir,layout);
    steps.push([layout,['protocol'],{lifecycle,errors,rows}]);
    decisions[layout]=decision;
  }
  const eligible=Object.values(decisions).every(d=>d.gate.eligible);
  const decision={decisions,eligible,selected:eligible?read(dir,'owner').worker:prior.worker};
  steps.push(['selection',Object.keys(audits),decision]);
  const receipt=await seal(dir,'equivalence',graph(steps),action);
  if(action==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(read(dir,'decision'),decision);
  return receipt;
}
if(import.meta.main){
  const [dir,mode]=process.argv.slice(2);
  console.log(mode==='commit'?await protocol(dir,'issue'):await verify(dir,mode));
}
