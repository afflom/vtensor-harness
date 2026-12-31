import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as previous} from '../cohort/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {deployed} from '../equations/verify.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {lower as prior} from '../activation/site.mjs';
import {lower} from './site.mjs';
import {product} from '../../src/prism/qwen.mjs';
import report from '../../prism/verification.json' with {type:'json'};
import control from '../../prism/activation/browser.json' with {type:'json'};

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));
const parent='prism/cohort';

export function validate(rows,fixture,hosts){
  const {prompt,native}=fixture;
  const expected=rows[0].rows.map(r=>r.scores);
  assert.deepEqual(expected[0],native??control.runs.cold.scores);
  assert.notEqual(expected[0][0][0],expected[2][0][0]);
  assert.deepEqual(rows.map(r=>r.concurrent),[false,true,true,false]);
  for(const run of rows){
    const {concurrent,order,workers,host,elapsedMs,wallMs}=run;
    assert.equal(host,hosts[Number(concurrent)]);
    assert.equal(workers,control.activation.workers);
    assert(wallMs>=elapsedMs&&elapsedMs>0);
    const names=['cold','extend','resample'];
    assert.deepEqual(run.rows.map(r=>r.name),names);
    assert.deepEqual(order,concurrent?['cold','resample','extend']:names);
    let last=0;
    for(const key of order){
      const index=names.indexOf(key),row=run.rows[index];
      assert.equal(row.outcome,'ok');
      assert.equal(row.providerKappa,control.activation.providerKappa);
      assert.equal(row.unconfirmed,0);
      assert.deepEqual(row.scores,expected[index]);
      if(!native)assert.deepEqual(row.scores,control.runs[key].scores);
      assert(row.waitMs>=0&&row.computeMs>0&&row.throughMs>=last&&elapsedMs>=row.throughMs);
      last=row.throughMs;
      const total=prompt.length+Number(key==='extend');
      const cached=key==='extend'||(key==='resample'&&concurrent)?prompt.length:0;
      assert.deepEqual(row.usage,{prompt:total,cached,prefill:total-cached,generated:1,remaining:0});
      for(const field of ['sourceBytes','leafReads','hashMicros','localMicros','transportPeakBytes']){
        assert(Number.isSafeInteger(row[field])&&row[field]>=0);
        if(cached===total)assert.equal(row[field],0);
      }
    }
  }
}

export async function plan(dir,live=false){
  const {site,point,coding}=read(dir,'trials');
  const browser=read(dir,'browser');
  if(live){
    verifyBrowser(browser,deployed());
    assert.deepEqual(site,current());
    const scripts=Object.keys(site).filter(f=>f.endsWith('.js')).map(f=>readFileSync(f,'utf8'));
    for(const marker of ['Browser execution authority expired','Missing verified page layout','Incompatible verification demand'])
      assert(scripts.some(s=>s.includes(marker)),marker);
  }else verifyOutcomes(browser);
  const {compiled,...binding}=await lower();
  assert.deepEqual(browser.binding,binding);
  assert.equal(browser.wasmSha256,control.wasmSha256);
  assert.equal(browser.activation.providerKappa,control.activation.providerKappa);
  const {headers}=browser;
  assert.equal(headers.sources,product.shards.length);
  assert.equal(headers.sources,headers.prepared);
  assert(headers.sources>0&&headers.control>headers.prepared&&headers.sizes.every(s=>s>0));
  assert.equal(headers.reload,0);
  const hosts=[identity((await prior()).compiled),identity(compiled)];
  validate(point,report.vector,hosts);
  validate(coding,report.coding,hosts);
  const steps=[];
  function add(id,payload,...requires){
    steps.push({id,payloadKappa:identity(payload),requires});
    return id;
  }
  const base=add('provider',await previous(parent));
  const stages=add('checkpoint-layout',[headers,source('src/prism/checkpoint-stages.mjs')],base);
  const leases=add('consumer-leases',[binding,hosts,source('src/prism/successors.mjs')],base);
  const web=add('browser-lowering',[site,source('tools/successors/site.mjs'),source('tools/successors/stage.sh'),source('tools/successors/reproduce.sh')],stages,leases);
  const suite=add('browser-suite',[browser,source('tools/successors/suite.mjs')],web);
  const pairs=Object.entries({point,coding}).map(([name,runs])=>{
    const trials=runs.map((run,i)=>add(name+'-'+i,run,web));
    return add(name+'-agreement',[runs.map(r=>r.order),source('tools/successors/measure.mjs')],...trials);
  });
  add('qualified',[source('tools/successors/verify.mjs'),source('test/successors.test.mjs')],suite,...pairs);
  return {action:'create',initialCredits:read(parent,'result').build.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,scratch]=process.argv.slice(2);
  if(scratch){
    const trials=name=>readFileSync(join(scratch,name+'.jsonl'),'utf8').trim().split('\n').map(JSON.parse);
    writeRecord(join(dir,'trials.json'),{point:trials('point'),coding:trials('coding'),site:current()});
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,true)));
  }
  console.log(await verify(dir,true));
}
