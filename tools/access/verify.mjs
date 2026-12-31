import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../successors/verify.mjs';
import {verify as linux} from '../overlap/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {deployed} from '../equations/verify.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {lower as previous} from '../successors/site.mjs';
import {lower} from './site.mjs';
import report from '../../prism/verification.json' with {type:'json'};
import parent from '../../prism/successors/browser.json' with {type:'json'};
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));

export function validate(runs,[before,after]){
  const names=['cold','advance','resample'];
  assert.notEqual(before,after);
  assert.deepEqual(runs.map(r=>r.host),[before,after,after,before]);
  const scores=runs[0].rows.map(r=>r.scores);
  assert.deepEqual(scores[0],report.coding.native);
  assert.deepEqual(scores[1][0],scores[0][0]);
  assert.notEqual(scores[0][0][0],scores[2][0][0]);
  const positions=report.coding.prompt.length;
  for(const {host,concurrent,workers,rows,order,wallMs,elapsedMs} of runs){
    assert.equal(concurrent,true);
    assert.equal(workers,parent.activation.workers);
    assert.deepEqual(rows.map(r=>r.name),names);
    assert.deepEqual(rows.map(r=>r.scores),scores);
    assert.deepEqual(order,host===before?names:['cold','resample','advance']);
    assert(wallMs>=elapsedMs&&elapsedMs>0);
    let end=0;
    for(const name of order){
      const row=rows[names.indexOf(name)];
      assert.equal(row.providerKappa,parent.activation.providerKappa);
      assert.equal(row.outcome,'ok');
      assert.equal(row.unconfirmed,0);
      assert(row.waitMs>=0&&row.computeMs>0&&row.throughMs>=end&&elapsedMs>=row.throughMs);
      end=row.throughMs;
      const generated=name==='advance'?2:1;
      const prefill=name==='cold'||(host===before&&name==='resample')?positions:0;
      assert.deepEqual(row.usage,{prompt:positions,prefill,cached:positions-prefill,generated,remaining:0});
      assert.equal(row.scores.length,generated);
      for(const field of ['sourceBytes','leafReads','hashMicros','localMicros','transportPeakBytes']){
        assert(Number.isSafeInteger(row[field])&&row[field]>=0);
        if(!prefill&&generated===1)assert.equal(row[field],0);
      }
    }
  }
}
export async function plan(dir,live=false){
  const {coding,site}=read(dir,'trials');
  const browser=read(dir,'browser');
  const {compiled,...binding}=await lower();
  assert.deepEqual(browser.binding,binding);
  if(live){
    assert.deepEqual(site,current());
    const owners=Object.keys(site).filter(file=>file.endsWith('.js')).map(file=>readFileSync(file,'utf8'))
      .filter(text=>text.includes('Browser execution authority expired'));
    assert.equal(owners.length,1);
    for(const marker of ['.job.units===1','.members.delete(','.readers.add('])
      assert(owners[0].includes(marker),marker);
    verifyBrowser(browser,deployed());
  }else verifyOutcomes(browser);
  assert.deepEqual(browser.headers,parent.headers);
  assert.equal(browser.activation.providerKappa,parent.activation.providerKappa);
  assert.equal(browser.wasmSha256,parent.wasmSha256);
  const hosts=[identity((await previous()).compiled),identity(compiled)];
  validate(coding,hosts);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const base=add('single-slot',await prior('prism/successors'));
  const native=add('independent-exports',await linux('prism/overlap'));
  const law=add('successor-effects',['prism/frontier.patch','src/prism/context.mjs',
    'src/prism/grant.mjs','src/prism/row-access.mjs'].map(source),base);
  const host=add('dispatch',[binding,hosts,site,source('tools/access/site.mjs')],law);
  const outcomes=add('worker',[browser,source('tools/access/suite.mjs')],host);
  const trials=coding.map((sample,i)=>{
    const prefix='trial-'+i+'-';
    let prior=add(prefix+'input',[sample.host,report.coding.prompt],host);
    for(const name of sample.order){
      prior=add(prefix+name,sample.rows.find(row=>row.name===name),prior);
    }
    return add(prefix+'complete',sample,prior);
  });
  add('release',['measure.mjs','verify.mjs','reproduce.sh'].map(f=>source('tools/access/'+f)),
    native,outcomes,...trials);
  return {action:'create',initialCredits:read('prism/overlap','result').build.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,file]=process.argv.slice(2);
  if(file){
    const coding=readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
    writeRecord(join(dir,'trials.json'),{coding,site:current()});
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,true)));
  }
  console.log(await verify(dir,true));
}
