// Numerical trials replace one module inside a fixed browser worker.
// The target supplies its typed permission and realization witnesses.
// Ownership, process order, lifecycle checks and prices are shared.
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {graph,read,sources} from '../headers/verify.mjs';
import {writeRecord} from '../qualify-flows.mjs';
import {seal} from '../graph-cost/protocol.mjs';
import {tasks,phases,clocks} from '../proof-owner/protocol.mjs';
import prior from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import grant from '../../prism/cover/grant.json' with {type:'json'};
const {comparison}=await import('../proof-owner/verify.mjs');
const {history}=await import('../occupancy/settle.mjs');
const files=['tools/platform/numerical-trial.mjs','tools/graph-cost/protocol.mjs','tools/headers/verify.mjs',
  'tools/image/check.mjs','tools/coefficient-grant/probe.mjs','tools/grid-translation/probe.mjs',
  'tools/proof-owner/measure.sh','tools/proof-owner/protocol.mjs','tools/proof-owner/verify.mjs',
  'tools/column-domain/resolve.mjs','tools/column-domain/settle.mjs','tools/occupancy/probe.mjs',
  'tools/occupancy/settle.mjs','tools/cover/trial.mjs','tools/probe-browser.mjs','tools/lanes/browser.sh'];

export const trials=Object.entries(phases).flatMap(([phase,arms])=>
  tasks.flatMap(task=>arms.map(arm=>[phase,arm,task].join('-'))));
export const checks=['lifecycle','gap','damage'].map(k=>'check-candidate-'+k);

export function numerical({admit,inputs,realize}){
  async function protocol(dir,publish=false,platform){
    const permission=await admit(undefined,platform);
    assert.deepEqual(read(dir,'grant'),grant);
    const {witness,owner}=realize(dir,publish);
    assert.deepEqual(owner.worker,prior.worker);
    assert.equal(owner.base,prior.wasmSha256);
    assert.match(owner.wasm,/^[0-9a-f]{64}$/);
    assert.notEqual(owner.wasm,owner.base);
    if(publish){
      for(const name of [...trials,...checks,'decision','equivalence','protocol'])
        assert(!existsSync(join(dir,name+'.json')));
      for(const [arm,id] of [['control',owner.base],['candidate',owner.wasm]]){
        const bytes=readFileSync(join(dir,'..',arm,'esm/wasm/wllama.wasm'));
        assert.equal(createHash('sha256').update(bytes).digest('hex'),id);
      }
      const file=join(dir,'owner.json');
      if(!existsSync(file))writeRecord(file,owner);
    }
    assert.deepEqual(read(dir,'owner'),owner);
    return seal(dir,'protocol',graph([
      ['grant',[],{permission,grant,code:sources([...files,...inputs])}],
      ['realization',['grant'],witness],
      ['provider',['realization'],owner],
      ['observation',['provider'],{tasks,phases,clocks}]
    ]),publish);
  }
  return async (dir,mode='check',platform)=>{
    assert(['check','commit','issue'].includes(mode));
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
    const {wasm,base}=read(dir,'owner');
    const decision={...price,ledger,selected:price.gate.eligible?wasm:base};
    const result=await seal(dir,'equivalence',graph([
      ['protocol',[],agreement],
      ['integrity',['protocol'],{lifecycle,errors}],
      ['execution',['protocol'],{rows,ledger}],
      ['selection',['integrity','execution'],decision]
    ]),mode==='issue');
    if(mode==='issue')writeRecord(join(dir,'decision.json'),decision);
    assert.deepEqual(read(dir,'decision'),decision);
    return result;
  };
}
