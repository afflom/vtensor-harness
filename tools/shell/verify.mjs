import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {assets,inspect,validate} from '../package-source/verify.mjs';
import {previousAssets} from './history.mjs';
import {paths,verify} from './compile.mjs';
import {compileGate} from '../column-domain/resolve.mjs';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {envelope} from '../visit-price/receipt.mjs';

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const pairs=['initial','confirmation'];
const body=path=>readFileSync(path==='./'?'index.html':path);
const hash=path=>createHash('sha256').update(body(path)).digest('hex');

export function compare(trials){
  const workload='fresh isolated browser page';
  const clocks=['readyMs','isolatedMs'];
  const measurements=clocks.map(clock=>{
    const mean=arm=>trials.reduce((a,v)=>a+v[arm][clock],0)/trials.length;
    return {workload,clock,control:mean('control'),candidate:mean('candidate'),pairs:trials.length};
  });
  const evidence={startup:measurements};
  const decision=compileGate(evidence)(evidence);
  return {measurements,decision};
}

export async function plan(dir){
  const prior=await validate('prism/package-source');
  const parent=check(read('prism/incidence','graph'),read('prism/incidence','equivalence'));
  const compiled=verify('.');
  assert.deepEqual(compiled,read(dir,'compiled'));
  const site=assets();
  const entries=paths(readFileSync('service-worker.js','utf8')).map(path=>[path,hash(path)]).sort();
  const cache={entries:entries.length,digest:identity(entries)};
  const trials=pairs.map(key=>({control:read(dir,key+'-control'),candidate:read(dir,key)}));
  const version=trials[0].candidate.version;
  function inspectTrial(t,control=false,fault=null){
    assert.equal(t.version,version);
    assert.equal(t.fault,fault);
    assert.equal(t.script,(control?previousAssets:site)['service-worker.js']);
    assert(Number.isFinite(t.isolatedMs)&&t.isolatedMs>=t.readyMs&&t.readyMs>0);
    for(const k of ['requests','bodyBytes'])assert(Number.isSafeInteger(t.delivery[k])&&t.delivery[k]>0);
    if(!control)assert.deepEqual(t.cache,cache);
    if(fault){
      assert.equal(t.terminal,'redundant');
      assert.deepEqual(t.retained,[]);
    }
  }
  for(const {control,candidate} of trials){
    inspectTrial(control,true);
    inspectTrial(candidate);
    assert.deepEqual(control.cache,trials[0].control.cache);
    for(const k of ['requests','bodyBytes'])assert(candidate.delivery[k]<control.delivery[k]);
  }
  const failures=['image','direct'].map(key=>{
    const trial=read(dir,'corrupt-'+key);
    inspectTrial(trial,false,key);
    return trial;
  });
  const comparison=compare(trials);
  assert(comparison.decision.eligible);
  const chat=read(dir,'chat');
  inspect(chat);
  assert.equal(chat.appCacheEntries,entries.length);
  const files=['prism/obligations/shell.mjs','src/prism/activation-gate.mjs','src/prism/shell.mjs',
    'tools/column-domain/resolve.mjs','tools/package-source/chat.mjs','tools/package-source/site.mjs',
    ...Object.keys(read(dir,'predecessor').edges),
    ...['archive.mjs','build.sh','compile.mjs','history.mjs','lower.mjs','stage.sh','trial.mjs','verify.mjs']
      .map(name=>'tools/shell/'+name),'test/browser-shell.test.mjs','test/browser-shell-receipt.test.mjs'];
  return envelope({
    source:identity({prior,parent,inputs:files.map(path=>[path,hash(path)])}),
    provider:identity({version,worker:read('prism','worker'),predecessor:read(dir,'predecessor')}),
    frontier:identity({entries,compiled}),
    capacity:identity({cache,storage:chat.storage}),
    visits:identity(trials.map(({control,candidate})=>[control.delivery,candidate.delivery])),
    dispatch:identity(trials),
    lifecycle:identity(failures),
    fresh:identity({chat,stream:read(dir,'stream'),withdraw:read(dir,'withdraw')}),
    comparison:identity(comparison),delivery:identity(site)
  });
}
export async function replay(dir){
  const graph=await plan(dir);
  assert.deepEqual(graph,read(dir,'graph'));
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='prepare')writeRecord(join(dir,'graph.json'),await plan(dir));
  else console.log(await replay(dir));
}
