import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verify as predecessor} from '../chain/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {deployed} from '../equations/verify.mjs';
import {lower as prior} from '../chain/site.mjs';
import {lower} from './site.mjs';
import parent from '../../prism/chain/browser.json' with {type:'json'};
import oracle from '../../prism/chain/trials.json' with {type:'json'};
import linux from '../../prism/rows/result.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
export function validate(runs,hosts,reference){
  const {rows}=reference[0];
  const path=rows.toSorted((a,b)=>a.usage.prompt-b.usage.prompt).map(x=>x.name);
  const submitted=path.toReversed();
  assert.deepEqual(new Set(runs.map(r=>r.host)),new Set(hosts));
  assert.notEqual(hosts[0],hosts[1]);
  for(const run of runs){
    assert(run.concurrent&&run.wallMs>=run.elapsedMs&&run.elapsedMs>0);
    assert.equal(run.workers,parent.activation.workers);
    assert.deepEqual(run.rows.map(r=>r.name),submitted);
    assert.deepEqual(run.order,run.host===hosts[0]?submitted:path);
    let live=0,time=0;
    for(const name of run.order){
      const row=run.rows.find(r=>r.name===name);
      const baseline=rows.find(r=>r.name===name);
      assert.deepEqual(row.scores,baseline.scores);
      const {prompt,generated,remaining}=baseline.usage;
      const cached=live<prompt?live:0;
      assert.deepEqual(row.usage,{prompt,generated,remaining,cached,prefill:prompt-cached});
      assert.equal(row.outcome,'ok');
      assert.equal(row.providerKappa,parent.activation.providerKappa);
      assert.equal(row.unconfirmed,0);
      assert(row.waitMs>=0&&row.computeMs>0&&row.throughMs>=time&&run.elapsedMs>=row.throughMs);
      for(const k of ['sourceBytes','leafReads','hashMicros','localMicros','transportPeakBytes'])
        assert(Number.isSafeInteger(row[k])&&row[k]>=0);
      time=row.throughMs;
      live=prompt;
    }
  }
}
export async function plan(dir,live=false){
  const {site,point,coding}=read(dir,'trials'),browser=read(dir,'browser');
  assert.deepEqual(coding.map(s=>s.host),[coding[0].host,coding[1].host,coding[1].host,coding[0].host]);
  const {compiled,...binding}=await lower();
  const hosts=[identity((await prior()).compiled),identity(compiled)];
  assert.deepEqual(browser.binding,binding);
  for(const key of ['headers','wasmSha256','worker','weights'])assert.deepEqual(browser[key],parent[key]);
  assert.equal(browser.activation.providerKappa,parent.activation.providerKappa);
  if(live){
    assert.deepEqual(site,current());
    verifyBrowser(browser,deployed());
    const modules=Object.keys(site).filter(f=>f.endsWith('.js')).map(f=>readFileSync(f,'utf8'))
      .filter(s=>s.includes('Browser execution authority expired'));
    assert.equal(modules.length,1);
    assert(modules[0].includes('.job.units===1')&&modules[0].includes('queueMicrotask('));
  }else verifyOutcomes(browser);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const law=add('empty-cut',[await predecessor('prism/chain'),source('tools/origin/site.mjs'),hosts,binding]);
  const worker=add('admission',[site,browser,source('tools/origin/suite.mjs')],law);
  const comparisons=[];
  for(const [key,runs] of Object.entries({point,coding})){
    validate(runs,hosts,oracle[key]);
    const inputs=add(key+'-inputs',[oracle[key][0].rows,source('tools/origin/measure.mjs')],law);
    for(const [i,trial] of runs.entries()){
      let prior=inputs;
      for(const name of trial.order)
        prior=add(key+'-'+i+'-'+name,trial.rows.find(r=>r.name===name),prior);
      comparisons.push(add(key+'-'+i,trial,prior));
    }
  }
  add('delivery',['verify.mjs','reproduce.sh'].map(name=>source('tools/origin/'+name)),worker,...comparisons);
  return {action:'create',initialCredits:linux.build.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,point,coding]=process.argv.slice(2);
  if(point){
    const samples=file=>readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
    writeRecord(join(dir,'trials.json'),{point:samples(point),coding:samples(coding),site:current()});
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,true)));
  }
  console.log(await verify(dir,true));
}
