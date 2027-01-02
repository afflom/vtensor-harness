import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {seal} from '../graph-cost/protocol.mjs';
import {admit} from './admit.mjs';
import {lower} from './lower.mjs';
import {compare} from './history.mjs';
import {oracle} from './oracle.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import grant from '../../prism/cover/grant.json' with {type:'json'};
const {linked}=await import('../coefficient-grant/verify.mjs');
const {comparison}=await import('../proof-owner/verify.mjs');
const {phases,clocks,tasks}=await import('../proof-owner/protocol.mjs');
const {history}=await import('../occupancy/settle.mjs');

const files=['tools/graph-cost/protocol.mjs','tools/interleave/lower.mjs','tools/interleave/check.rs','tools/coefficient-grant/oracle.mjs',
  'tools/coefficient-grant/inspect.sh','tools/coefficient-grant/rows.mjs','tools/coefficient-grant/probe.mjs',
  'tools/coefficient-grant/verify.mjs','tools/coefficient-grant/lower.mjs','tools/ready/lower.mjs',
  'tools/scaled/rows.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs','tools/image/operands.mjs',
  'tools/grid-translation/probe.mjs','tools/occupancy/probe.mjs','tools/occupancy/settle.mjs',
  'tools/proof-owner/measure.sh','tools/linear-use/build.sh','tools/lanes/browser.sh',
  ...['lower.mjs','history.mjs','oracle.mjs','linked.mjs','build.sh','qualify.sh','verify.mjs'].map(f=>'tools/scoped-operand/'+f)];
export function agreement({program,rows,sweep,image,permission}){
  const {proof}=lower();
  assert.deepEqual(program.proof,proof);
  assert.equal(program.permission,permission);
  assert.match(program.program,/^blake3:[0-9a-f]{64}$/);
  assert.notEqual(program.program,proof.prior);
  const coverage=linked(rows);
  const references=compare(rows);
  const [base,wasm]=rows.modules.map(p=>p.module);
  assert.equal(image.module,wasm);
  const keys=proof.symbols.map(([name])=>name).sort();
  assert.deepEqual(Object.keys(image.sites).sort(),keys);
  for(const key of keys){
    const site=image.sites[key];
    assert.match(site.body,/^blake3:[0-9a-f]{64}$/);
    assert(site.calls.every(x=>/^call \$"?core::panicking::/.test(x)));
    assert.deepEqual(site.stats,rows.modules[1].stats[key]);
  }
  assert.deepEqual(sweep,read('prism/coefficient-grant','oracle'));
  const owner={base,wasm,worker:prior.worker,relation:identity(proof),program:program.program};
  return {coverage,references,owner};
}

export async function protocol(dir,publish=false,platform){
  const permission=await admit(undefined,platform);
  assert.deepEqual(read(dir,'grant'),grant);
  const program=read(dir,'program'),rows=read(dir,'rows'),sweep=read(dir,'oracle'),image=read(dir,'linked');
  const {coverage,references,owner}=agreement({program,rows,sweep,image,permission});
  if(publish){
    for(const phase of Object.keys(phases))for(const arm of phases[phase])for(const task of tasks)
      assert(!existsSync(join(dir,[phase,arm,task].join('-')+'.json')));
    assert.deepEqual(sweep,await oracle());
    writeRecord(join(dir,'owner.json'),owner);
  }
  assert.deepEqual(read(dir,'owner'),owner);
  const plan=graph([
    ['grant',[],{permission,grant,code:sources(files)}],
    ['borrow',['grant'],program],
    ['oracle',['borrow'],sweep],
    ['linked',['borrow'],image],
    ['reference',['linked','oracle'],{references,rows,coverage}],
    ['provider',['reference'],owner],
    ['observation',['provider'],{tasks,phases,clocks}]
  ]);
  return seal(dir,'protocol',plan,publish);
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
  const decision={...price,ledger,selected:price.gate.eligible?read(dir,'owner').wasm:prior.wasmSha256};
  const plan=graph([
    ['protocol',[],agreement],
    ['integrity',['protocol'],{lifecycle,errors}],
    ['execution',['protocol'],{rows,ledger}],
    ['selection',['integrity','execution'],decision]
  ]);
  const result=await seal(dir,'equivalence',plan,mode==='issue');
  if(mode==='issue')writeRecord(join(dir,'decision.json'),decision);
  assert.deepEqual(read(dir,'decision'),decision);
  return result;
}
// Give subsequent reviews the results of this exact verified comparison.
// No raw inputs, content, user state or local environment enter peer evidence.
export async function review(published){
  const {review:previous}=await import('../graph-cost/verify.mjs');
  const platform=await previous(published);
  const dir='prism/scoped-operand';
  const keys=['proposal','admission','permission','program','rows','oracle','linked','owner','protocol',
    'grant','decision','equivalence',...['gap','damage','lifecycle'].map(t=>'check-candidate-'+t)];
  for(const [phase,order] of Object.entries(phases))for(const arm of order)for(const task of tasks)
    keys.push([phase,arm,task].join('-'));
  for(const k of keys)assert.deepEqual(published(dir+'/'+k+'.json'),read(dir,k),k);
  const receipt=await verify(dir,'check',platform);
  const {selected,gate,results}=read(dir,'decision');
  const {modules}=read(dir,'rows');
  return {...platform,scopedTrial:{receipt,selected,modules,eligible:gate.eligible,failed:gate.missing,
    means:results.combined.endpoints}};
}
if(import.meta.main)console.log(await verify(...process.argv.slice(2)));
