// The original release expected all fixed bytes before delivery. A joined
// representation has the same total obligation with two distinct owners.
// Specialize the expectation. Never change the observed row or its clocks.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {read} from '../headers/verify.mjs';
import {replace} from '../ready/lower.mjs';
import {phases,tasks} from '../proof-owner/protocol.mjs';
import cover from '../../prism/cover/cover.json' with {type:'json'};

const site=new URL('../proof-owner/verify.mjs?activation-join',import.meta.url);
const hook=registerHooks({load(url,ctx,next){
  const r=next(url,ctx);
  if(url!==site.href)return r;
  const line="const ref=read('prism/ordered',task);";
  const source=replace(Buffer.from(r.source).toString(),line,line+`
  if(arm==='candidate'){
    const {binding}=read('prism/cover','cover');
    assert.equal(ref.preflight,binding.source);
    ref.preflight=binding.preflight;
    ref.joint=binding.joint;
  }`);
  return {...r,source};
}});
const {audit,price}=await import(site).finally(()=>hook.deregister());

export function reconcile(row,arm,task,owner){
  const evidence=audit(row,arm,task,owner);
  const candidate=arm==='candidate';
  const c=row.counters,reference=read('prism/ordered',task);
  assert.equal(row.preflight+row.joint,cover.binding.source);
  assert.equal(row.verificationBytes,reference.verificationBytes+(candidate?owner.coverBytes:0));
  for(const k of ['mountMs','verifyMs','loadMs'])assert(row[k]>0&&row[k]<=row.readyMs);
  assert.equal(c.siblingIssuedBytes,c.siblingJoinedBytes+c.siblingWithdrawnBytes);
  if(candidate){
    assert(c.relatedGrants>0&&c.grantBatches>0);
    assert.equal(c.dictionaryTransfers,c.grantBatches+c.relatedGrants);
    assert.equal(c.dictionarySelections,c.firstSelections+c.dictionaryReuses);
  }
  return {...evidence,preflightBytes:row.preflight,receiverBytes:row.joint,
    verificationBytes:row.verificationBytes,transportWaitMicros:c.transportWaitMicros,
    mountMs:row.mountMs,verifyMs:row.verifyMs,loadMs:row.loadMs,readyMs:row.readyMs};
}
export function compare(dir){
  const owner=read(dir,'owner'),rows={},ledger=[];
  for(const [phase,arms] of Object.entries(phases)){
    const block=rows[phase]=[];
    for(const task of tasks){
      const pair=arms.map(arm=>{
        const row=read(dir,[phase,arm,task].join('-'));
        ledger.push({phase,arm,task,...reconcile(row,arm,task,owner)});
        block.push(row);
        return row.counters.dictionaryTransfers;
      });
      assert.equal(new Set(pair).size,1);
    }
  }
  return {rows,decision:{ledger,...price(rows)}};
}
