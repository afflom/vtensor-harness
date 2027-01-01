import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {verify as predecessor} from '../linear-use/verify.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {hash} from '../pins/lower.mjs';
import {prelude as prior} from '../settle/lower.mjs';
import {compile} from '../arrival/site.mjs';
import baseline from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import authority from '../../prism/linear-use/equivalence.json' with {type:'json'};
import {plan as domain} from '../critical/lower.mjs';
import {grant,expression} from './grant.mjs';
import * as pass from './lower.mjs';
import {evaluate} from './observe.mjs';

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export async function plan(dir,live=false){
  const sample=read(dir,'lifecycle');
  const {binding,compiled,next}=await compile(pass);
  assert.deepEqual(binding,sample.binding);
  const emission=read(dir,'emission');
  assert.deepEqual(pass.derive(emission),pass.alternatives);
  const launches={generation:read(dir,'generation'),prefill:read(dir,'prefill')};
  const selection=evaluate(sample,launches);
  const {stream,withdrawal,site}=await verifyDelivery(dir,live&&selection.promote,sample,compiled,binding,
    pass.prelude,prior,baseline,['Unbound transport receipt','Unbound proof result']);
  for(const key of ['usage','text','request'])assert.deepEqual(stream[key],read('prism/linear-use','stream')[key]);
  if(!selection.promote)assert.deepEqual(site,read('prism/linear-use','site'));
  if(live){
    assert.deepEqual(current(),site);
    const worker=embeddedWorker(Object.keys(site).filter(k=>k.endsWith('.js')).map(k=>readFileSync(k,'utf8')));
    const control=await prior(),active=selection.promote?next:control;
    assert(worker.startsWith(active));
    const tail=worker.slice(active.length);
    assert.equal(hash(control+tail),selection.control);
    assert.equal(hash(next+tail),selection.candidate);
    assert.equal(hash(worker),selection.selected);
  }
  const steps=[];
  function add(id,requires,value,files){
    const sources=files.map(file=>[file,identity(readFileSync(file,'utf8'))]);
    steps.push({id,requires,payloadKappa:identity({value,sources})});
  }
  add('provider',[],{baseline,seal:predecessor('prism/linear-use')},['tools/linear-use/verify.mjs','tools/settle/lower.mjs']);
  add('frontier',['provider'],{domain,emission,alternatives:pass.alternatives},
    ['prism/obligations/cuts.mjs','tools/critical/lower.mjs','tools/frontier/verify.mjs','tools/cut-price/lower.mjs']);
  add('capacity',['provider'],{grant,expression:expression()},['prism/obligations/support.mjs','tools/cut-price/grant.mjs']);
  add('dispatch',['frontier','capacity'],{binding,prices:pass.prices(),dispatch:pass.dispatch(),worker:sample.worker},
    ['tools/cut-price/site.mjs','tools/arrival/site.mjs','src/prism/join-cost.mjs','src/prism/route-frontier.mjs']);
  add('lifecycle',['dispatch'],{sample,withdrawal,stream},
    ['tools/cut-price/suite.mjs','tools/ready/suite.mjs','tools/ready/stream.mjs','tools/interleave/withdraw.mjs']);
  add('fresh',['dispatch'],launches,['tools/cut-price/trial.mjs','tools/cut-price/measure.sh','tools/pins/trial.mjs',
    'tools/settle/trial.mjs','tools/arrival/trial.mjs','tools/probe-browser.mjs']);
  add('comparison',['fresh','lifecycle'],selection,
    ['tools/critical/observe.mjs','tools/settle/observe.mjs','tools/column-domain/settle.mjs','tools/column-domain/resolve.mjs',
      'bare-metal/context/system/algebra.mjs','prism/obligations/resolution.mjs','tools/cut-price/observe.mjs','tools/cut-price/settlement.mjs']);
  add('delivery',['comparison'],site,['tools/cut-price/qualify.sh','tools/cut-price/verify.mjs',
    'tools/cut-price/report.mjs','test/browser-cut-price.test.mjs','test/browser-cut-price-receipt.test.mjs']);
  return {graph:{action:'create',initialCredits:authority.checkpoint.credits,steps},selection};
}
export async function verify(dir,live=false){
  const {graph,selection}=await plan(dir,live);
  assert.deepEqual(read(dir,'selection'),selection);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const {graph,selection}=await plan(dir,true);
    const receipt=await issue(graph);
    console.log(check(graph,receipt));
    writeRecord(join(dir,'selection.json'),selection);
    writeRecord(join(dir,'equivalence.json'),receipt);
  }else console.log(await verify(dir,true));
}
