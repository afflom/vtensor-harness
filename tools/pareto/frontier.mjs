// Evidence belongs to a particular executable and measured workload.
// No byte-to-time conversion. A benefit on any observed coordinate,
// or useful execution on the separate service trace, preserves eligibility.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {rights} from '../../prism/obligations/observation.mjs';
import {witnesses} from '../prices/demand.mjs';
import {extent} from '../strip/grant.mjs';
import rows from '../../prism/strip/rows.json' with {type:'json'};
import dispatch from '../../prism/dispatch/binding.json' with {type:'json'};
import {history} from '../acquired/observe.mjs';
import leaves from '../../prism/strip/quotes.json' with {type:'json'};
import tiles from '../../prism/acquired/tiles.json' with {type:'json'};
import service from '../../prism/acquired/diagnostic.json' with {type:'json'};
import binding from '../../prism/acquired/binding.json' with {type:'json'};
import prior from '../../prism/joins/lifecycle.json' with {type:'json'};

export function frontier({programs,incumbent},samples,needs,uses){
  assert(programs.includes(incumbent)&&new Set(programs).size===programs.length);
  assert(samples.length);
  for(const row of samples){
    assert.equal(row.length,programs.length);
    for(const ms of row)assert(Number.isFinite(ms)&&ms>0);
  }
  const dominated={};
  for(const [i,name] of programs.entries()){
    assert(Number.isSafeInteger(uses[name])&&uses[name]>=0);
    assert(Array.isArray(needs[name]));
    if(name===incumbent||uses[name])continue;
    const better=programs.filter((other,j)=>needs[other].every(k=>needs[name].includes(k))&&
      samples.every(row=>row[j]<row[i]));
    if(better.length)dominated[name]=better;
  }
  const grants=programs.map(p=>({reads:needs[p],invokes:[p]}));
  const selected=programs.flatMap((p,i)=>Object.hasOwn(dominated,p)?[]:[i]);
  const {invokes:active,reads:dependencies}=rights(selected,{grants});
  return {active,dominated,dependencies};
}
export function paired(trial,module,geometry){
  const indexes=trial.providers.flatMap((p,i)=>p.module===module?[i]:[]);
  assert.equal(indexes.length,1);
  const [index]=indexes;
  assert.equal(trial.providers[index].grantBytes,extent);
  assert.deepEqual(trial.observations.map(({times,digest,...shape})=>shape),geometry);
  return trial.observations.flatMap(({times})=>{
    assert.equal(times.length,trial.providers.length);
    const costs=times[index];
    for(const pair of costs)assert.equal(pair.length,2);
    return costs[0].map((_,pass)=>costs.map(pair=>pair[pass]));
  });
}
// Recover the consumers of the graph span from the browser row definitions.
// Every linked codec must close over exactly the same storage relationship.
export function ownership(plan,stats,definitions){
  const consumers=new Map();
  const macros=[...definitions.matchAll(/macro_rules! (\w+) \{[^]*?^\}/gm)];
  for(const [body,name] of macros){
    const deps=body.includes('contributions()')?['prism_terms']:[];
    for(const [,symbol] of definitions.matchAll(new RegExp('^'+name+'!\\((prism_\\w+),','gm'))){
      assert(!consumers.has(symbol));
      consumers.set(symbol,deps);
    }
  }
  const suffixes=new Set(rows.observations.map(r=>r.suffix));
  const needs={};
  for(const op of plan.programs){
    for(const suffix of suffixes){
      const symbol='prism_'+(op===plan.incumbent?'iq3':op)+'_'+suffix;
      assert(Object.hasOwn(stats,symbol)&&consumers.has(symbol),symbol);
      const deps=consumers.get(symbol);
      if(Object.hasOwn(needs,op))assert.deepEqual(needs[op],deps);
      needs[op]=deps;
    }
  }
  assert.equal(Object.keys(stats).length,plan.programs.length*suffixes.size);
  assert(Object.values(needs).some(d=>d.length),'Missing graph span owner');
  return needs;
}
export function resolve(){
  const plan=witnesses();
  assert.deepEqual(plan,binding.plan);
  const module=prior.wasmSha256;
  const trials=[leaves,tiles];
  const geometry=rows.observations.map(({times,digest,...shape})=>shape);
  const {columns,rows:pitch}=dispatch.input;
  const adjacent=geometry.filter(r=>r.columns===1).flatMap(r=>
    Array.from({length:columns},(_,i)=>({...r,pitch,columns:i+1})));
  const samples=[...paired(leaves,module,geometry),...paired(tiles,module,adjacent)];
  const timeline=Object.values(history(service));
  const uses=Object.fromEntries(plan.programs.map(k=>[k,timeline.reduce((n,r)=>n+r.difference[k],0)]));
  const read=path=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
  const definitions=read('pages/activations/src/lib.rs')+'\n'+read('tools/browser-fold.patch')
    .split('\n').filter(line=>line.startsWith('+')).map(line=>line.slice(1)).join('\n');
  const [before,after]=trials.map(t=>t.providers.find(p=>p.module===module));
  assert.deepEqual(before.stats,after.stats);
  const needs=ownership(plan,before.stats,definitions);
  const decision=frontier(plan,samples,needs,uses);
  const grantBytes=decision.dependencies.includes('prism_terms')?extent:0;
  const proof={module,trials:trials.map(t=>identity(t)),service:identity(service),
    operation:plan.key,observations:samples.length,needs,uses,...decision,originalBytes:extent,grantBytes};
  return {...plan,programs:decision.active,key:identity(proof),frontier:proof};
}
