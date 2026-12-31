import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {check,issue,writeRecord} from '../qualify-flows.mjs';
import {verify as predecessor} from '../origin/verify.mjs';
import {validate as chain} from '../chain/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {deployed} from '../equations/verify.mjs';
import {lower as prior} from '../origin/site.mjs';
import {lower} from './site.mjs';
import parent from '../../prism/origin/browser.json' with {type:'json'};
import oracle from '../../prism/origin/trials.json' with {type:'json'};
import linux from '../../prism/rows/result.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
export function validate(runs,hosts,key){
  chain(runs,hosts,key==='point');
  for(const run of runs){
    const [settled,...followers]=run.rows;
    for(const row of run.rows){
      const control=oracle[key][0].rows.find(r=>r.name===row.name);
      assert.deepEqual(row.scores,control.scores);
    }
    for(const row of followers){
      // The two intervals start at submission. They must fit entirely
      // after the producer's return, even on a coarsened browser clock.
      assert(row.waitMs+row.computeMs<=row.throughMs-settled.throughMs);
    }
  }
}
export async function plan(dir,live=false){
  const {site,point,coding}=read(dir,'trials'),browser=read(dir,'browser');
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
  const law=add('idle-row',[await predecessor('prism/origin'),source('src/prism/row-idle.mjs'),source('tools/idle/site.mjs'),hosts,binding]);
  const worker=add('admission',[site,browser,source('tools/idle/suite.mjs')],law);
  const comparisons=[];
  for(const [key,runs] of Object.entries({point,coding})){
    validate(runs,hosts,key);
    const inputs=add(key+'-inputs',[oracle[key][0].rows,source('tools/idle/measure.mjs')],law);
    for(const [i,trial] of runs.entries()){
      let prior=inputs;
      for(const name of trial.order){
        prior=add(key+'-'+i+'-'+name,trial.rows.find(r=>r.name===name),prior);
        if(name===trial.rows[0].name)prior=add(key+'-'+i+'-idle',trial.host,prior);
      }
      comparisons.push(add(key+'-'+i,trial,prior));
    }
  }
  add('delivery',['verify.mjs','reproduce.sh'].map(name=>source('tools/idle/'+name)),worker,...comparisons);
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
