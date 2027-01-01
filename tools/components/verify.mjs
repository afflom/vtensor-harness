import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verify as predecessor} from '../idle/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {deployed} from '../equations/verify.mjs';
import {lower as prior} from '../idle/site.mjs';
import {lower} from './site.mjs';
import parent from '../../prism/idle/browser.json' with {type:'json'};
import oracle from '../../prism/idle/trials.json' with {type:'json'};
import linux from '../../prism/dependencies/result.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
// The first completed prompt has a different first token. The remaining
// consumers have disjoint delivery and one exact shared input prefix.
const control=['other','extend','cold'];
const target=['other','cold','extend'];
const samples=new Map(control.map(name=>{
  const fixture=name==='other'?oracle.point:oracle.coding;
  return [name,fixture[0].rows.find(row=>row.name===(name==='other'?'cold':name))];
}));
export function validate(runs,hosts){
  const [before,after]=hosts;
  assert.notEqual(before,after);
  assert.deepEqual(runs.map(r=>r.host),[before,after,after,before]);
  for(const run of runs){
    assert.equal(run.workers,parent.activation.workers);
    assert.equal(run.concurrent,true);
    assert.deepEqual(run.order,run.host===before?control:target);
    assert.deepEqual(run.rows.map(r=>r.name),control);
    assert(run.wallMs>=run.elapsedMs&&run.elapsedMs>0);
    let last=0;
    for(const name of run.order){
      const row=run.rows.find(item=>item.name===name);
      const {usage:{prompt},scores}=samples.get(name);
      assert.deepEqual(row.scores,scores);
      assert.equal(row.providerKappa,parent.activation.providerKappa);
      assert.equal(row.outcome,'ok');
      assert.equal(row.unconfirmed,0);
      assert(row.computeMs>0&&row.waitMs>=0&&row.throughMs>last&&row.throughMs<=run.elapsedMs);
      if(name!=='other')assert(row.waitMs+row.computeMs<=row.throughMs-run.rows[0].throughMs);
      for(const field of ['sourceBytes','leafReads','hashMicros','localMicros','transportPeakBytes']){
        assert(Number.isSafeInteger(row[field])&&row[field]>=0);
      }
      const cached=run.host===after&&name==='extend'?samples.get('cold').usage.prompt:0;
      assert.deepEqual(row.usage,{prompt,cached,prefill:prompt-cached,generated:1,remaining:0});
      last=row.throughMs;
    }
  }
}
export async function plan(dir,live=false){
  const {site,coding}=read(dir,'trials'),browser=read(dir,'browser');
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
  const law=add('independent-rows',[await predecessor('prism/idle'),source('src/prism/row-idle.mjs'),source('tools/components/site.mjs'),hosts,binding]);
  const worker=add('admission',[site,browser,source('tools/components/suite.mjs')],law);
  const comparisons=[];
  for(const [key,runs] of Object.entries({coding})){
    validate(runs,hosts);
    const inputs=add(key+'-inputs',[[...samples],source('tools/components/measure.mjs')],law);
    for(const [i,trial] of runs.entries()){
      let prior=inputs;
      for(const name of trial.order){
        prior=add(key+'-'+i+'-'+name,trial.rows.find(r=>r.name===name),prior);
        if(name===trial.rows[0].name)prior=add(key+'-'+i+'-idle',trial.host,prior);
      }
      comparisons.push(add(key+'-'+i,trial,prior));
    }
  }
  add('delivery',['verify.mjs','reproduce.sh'].map(name=>source('tools/components/'+name)),worker,...comparisons);
  return {action:'create',initialCredits:linux.build.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,coding]=process.argv.slice(2);
  if(coding){
    const records=file=>readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
    writeRecord(join(dir,'trials.json'),{coding:records(coding),site:current()});
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,true)));
  }
  console.log(await verify(dir,true));
}
