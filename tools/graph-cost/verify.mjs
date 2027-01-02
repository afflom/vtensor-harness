import assert from 'node:assert/strict';
import {identity} from '../../src/prism/intent.mjs';
import {graph,read,sources} from '../headers/verify.mjs';
import {account,graphs,programs} from './account.mjs';
import {protocol,seal,tasks} from './protocol.mjs';
import {preflight} from '../platform/review.mjs';

const {audit}=await import('../proof-owner/verify.mjs');
const archive='prism/graph-cost';
const code=['tools/graph-cost/verify.mjs','test/browser-elapsed.test.mjs','test/browser-proposal.test.mjs'];
function summarize(part){
  const {clocks,...timing}=part;
  const ranked=clocks.flatMap(({name,dispatch,gather,join})=>
    Object.entries({dispatch,gather,join}).filter(([,us])=>us>0)
      .map(([component,us])=>({name,component,us}))).sort((a,b)=>b.us-a.us);
  assert.equal(ranked.reduce((n,r)=>n+r.us,part.other),part.total);
  const dense=clocks.filter(r=>r.name.startsWith('MUL_MAT/'));
  const sum=key=>dense.reduce((n,r)=>n+r[key],0);
  return {...timing,denseDispatch:sum('dispatch'),denseJoin:sum('join'),ranked};
}
export function inspect(dir){
  const owner=read(dir,'owner'),observations={};
  for(const task of tasks){
    const trial=read(dir,task);
    const receipt=audit(trial.row,'candidate',task,owner);
    const phases=account(trial);
    const {row}=trial;
    const metric=graphs(trial.events);
    // Routed products and physical descriptor acquisitions are separate.
    // Check the descriptor count against the independent address history.
    if(task==='stream'){
      const comparison=read('prism/continuity-bound','control');
      const routed=metric.map(g=>g.rows.find(r=>r.name==='MUL_MAT_ID')?.gathers??0);
      assert.equal(routed.slice(0,phases.before.graphs).reduce((a,b)=>a+b,0),comparison.groups);
      assert.equal(trial.first,comparison.first.routeMacs);
    }
    observations[task]={receipt,record:identity(trial),observerTableBytes:metric[0].bytes,
      elapsedMs:row.elapsedMs,phases:Object.fromEntries(Object.entries(phases).map(([k,p])=>[k,summarize(p)]))};
  }
  return observations;
}
export async function verify(dir=archive,create=false,platform){
  const gate=await protocol(dir,false,platform??await preflight());
  const observations=inspect(dir);
  const plan=graph([
    ['gate',[],gate],
    ['accounting',['gate'],{programs,code:sources(code)}],
    ...tasks.map(k=>[k,['accounting'],observations[k]]),
    ['observed',tasks,{scope:'diagnostic',release:false,selected:read('prism/linear-use','lifecycle').wasmSha256}]
  ]);
  const result=await seal(dir,'equivalence',plan,create);
  return {result,observations};
}
export async function review(published){
  const {review:prior}=await import("../continuity-bound/verify.mjs");
  const platform=await prior(published);
  for(const f of ['admission','permission','proposal','owner','dispatch','protocol',...tasks,'equivalence'])
    assert.deepEqual(published(archive+'/'+f+'.json'),read(archive,f));
  const {result,observations}=await verify(archive,false,platform);
  const costs={};
  for(const {phases} of Object.values(observations)){
    for(const [key,{ranked,...times}] of Object.entries(phases)){
      const components={};
      for(const {name,component,us} of ranked)
        (components[component]??={})[name]=us;
      costs[key]={...times,components};
    }
  }
  return {...platform,diagnostic:{result,costs}};
}
if(import.meta.main){
  const {result,observations}=await verify(process.argv[2],process.argv[3]==='issue');
  console.log(result);
  for(const {phases} of Object.values(observations))for(const [key,{ranked,...costs}] of Object.entries(phases))
    console.log(key,costs);
}
