import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as prior} from '../prefix/verify.mjs';
import {verify as linux} from '../rows/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {deployed} from '../equations/verify.mjs';
import {verifyBrowser,verifyOutcomes} from '../equations/browser.mjs';
import {lower as previous} from '../prefix/site.mjs';
import {lower} from './site.mjs';
import report from '../../prism/verification.json' with {type:'json'};
import parent from '../../prism/prefix/browser.json' with {type:'json'};
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const source=path=>identity(readFileSync(path,'utf8'));

export function validate(runs,[before,after],point=false){
  const names=['cold','descendant','extend'];
  assert.notEqual(before,after);
  assert.deepEqual(runs.map(r=>r.host),point?[after,before]:[before,after,after,before]);
  const scores=runs[0].rows.map(r=>r.scores);
  const positions=(point?report.vector:report.coding).prompt.length;
  const oracle=read('prism/prefix','trials')[point?'point':'coding'][0].rows;
  for(const name of ['cold','extend']){
    assert.deepEqual(scores[names.indexOf(name)],oracle.find(x=>x.name===name).scores);
  }
  if(point)assert.deepEqual(scores[1],[parent.runs.trial.scores[2]]);
  const depth={cold:0,extend:1,descendant:2};
  for(const score of scores)for(const [winner,top] of score){
    assert.equal(winner,top[0][0]);
    assert(top.length===report.vector.logprobs&&top.every(([id,p])=>Number.isSafeInteger(id)&&Number.isFinite(p)));
  }
  for(const {host,concurrent,workers,rows,order,wallMs,elapsedMs} of runs){
    assert.equal(concurrent,true);
    assert.equal(workers,parent.activation.workers);
    assert.deepEqual(rows.map(r=>r.name),names);
    assert.deepEqual(rows.map(r=>r.scores),scores);
    assert.deepEqual(order,host===before?names:['cold','extend','descendant']);
    assert(wallMs>=elapsedMs&&elapsedMs>0);
    let end=0,live=0;
    for(const name of order){
      const row=rows[names.indexOf(name)];
      assert.equal(row.providerKappa,parent.activation.providerKappa);
      assert.equal(row.outcome,'ok');
      assert.equal(row.unconfirmed,0);
      assert(row.waitMs>=0&&row.computeMs>0&&row.throughMs>=end&&elapsedMs>=row.throughMs);
      end=row.throughMs;
      const generated=1;
      const prompt=positions+depth[name];
      // Recurrent state cannot rewind to the missing intermediate.
      const cached=live<prompt?live:0;
      live=prompt;
      const prefill=prompt-cached;
      assert.deepEqual(row.usage,{prompt,prefill,cached,generated,remaining:0});
      assert.equal(row.scores.length,generated);
      for(const field of ['sourceBytes','leafReads','hashMicros','localMicros','transportPeakBytes']){
        assert(Number.isSafeInteger(row[field])&&row[field]>=0);
        if(!prefill&&generated===1)assert.equal(row[field],0);
      }
    }
  }
}
export async function plan(dir,live=false){
  const {coding,point,site}=read(dir,'trials');
  const browser=read(dir,'browser');
  const {compiled,...binding}=await lower();
  assert.deepEqual(browser.binding,binding);
  if(live){
    assert.deepEqual(site,current());
    const owners=Object.keys(site).filter(file=>file.endsWith('.js')).map(file=>readFileSync(file,'utf8'))
      .filter(text=>text.includes('Browser execution authority expired'));
    assert.equal(owners.length,1);
    for(const marker of ['.job.units===1','.members.delete(','.readers.add(','.tokens', '.operands.head.key'])
      assert(owners[0].includes(marker),marker);
    verifyBrowser(browser,deployed());
  }else verifyOutcomes(browser);
  assert.deepEqual(browser.headers,parent.headers);
  assert.equal(browser.activation.providerKappa,parent.activation.providerKappa);
  assert.equal(browser.wasmSha256,parent.wasmSha256);
  const hosts=[identity((await previous()).compiled),identity(compiled)];
  validate(coding,hosts);
  validate(point,hosts,true);
  const steps=[];
  function add(id,value,...requires){
    steps.push({id,payloadKappa:identity(value),requires});
    return id;
  }
  const base=add('prefix-scheduling',await prior('prism/prefix'));
  const native=add('verified-rows',await linux('prism/rows'));
  const law=add('read-predecessors',['prism/frontier.patch','src/prism/context.mjs',
    'src/prism/grant.mjs','src/prism/row-access.mjs','src/prism/row-successor.mjs','src/prism/row-chain.mjs'].map(source),base);
  const host=add('dispatch',[binding,hosts,site,source('tools/chain/site.mjs')],law);
  const outcomes=add('worker',[browser,source('tools/chain/suite.mjs')],host);
  const trials=[...point,...coding].map((sample,i)=>{
    const prefix='trial-'+i+'-';
    let prior=add(prefix+'input',[sample.host,i<point.length?report.vector.prompt:report.coding.prompt],host);
    const coordinates=[...(i<point.length?report.vector.prompt:report.coding.prompt)];
    const outputs=new Map(sample.rows.map(row=>[row.name,row.scores[0][0]]));
    const prompts={cold:[...coordinates],extend:[...coordinates,outputs.get('cold')],
      descendant:[...coordinates,outputs.get('cold'),outputs.get('extend')]};
    for(const name of sample.order){
      prior=add(prefix+name,[prompts[name],sample.rows.find(row=>row.name===name)],prior);
    }
    return add(prefix+'complete',sample,prior);
  });
  add('release',['measure.mjs','verify.mjs','reproduce.sh'].map(f=>source('tools/chain/'+f)),
    native,outcomes,...trials);
  return {action:'create',initialCredits:read('prism/rows','result').build.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,file,pointFile]=process.argv.slice(2);
  if(file){
    const coding=readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
    const point=readFileSync(pointFile,'utf8').trim().split('\n').map(JSON.parse);
    writeRecord(join(dir,'trials.json'),{coding,point,site:current()});
    writeRecord(join(dir,'equivalence.json'),await issue(await plan(dir,true)));
  }
  console.log(await verify(dir,true));
}
