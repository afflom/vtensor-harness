import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {current} from '../continuous/check-site.mjs';
import {hash} from '../pins/lower.mjs';
import {prelude as prior} from '../settle/lower.mjs';
import {compile} from '../arrival/site.mjs';
import baseline from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import {envelope,validate} from './receipt.mjs';
import {plan as domain} from '../critical/lower.mjs';
import {grant,expression} from '../cut-price/grant.mjs';
import * as pass from './lower.mjs';
import {evaluate,witness} from './observe.mjs';

const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
export function sourceDigest(){
  const sources=[
    'prism/obligations/learning.mjs','prism/obligations/visits.mjs',
    'test/browser-visit-price.test.mjs','test/browser-visit-price-receipt.test.mjs',
    ...['lower.mjs','measure.sh','observe.mjs','qualify.sh','receipt.mjs','report.mjs',
        'site.mjs','suite.mjs','trial.mjs','verify.mjs'].map(name=>'tools/visit-price/'+name)
  ].map(path=>[path,identity(readFileSync(path,'utf8'))]);
  return identity({sources,program:pass.derive(),checks:witness()});
}
export function publicVerify(dir){
  const graph=validate(read(dir,'graph'));
  assert.equal(graph.steps.find(s=>s.id==='source').payloadKappa,sourceDigest());
  return check(graph,read(dir,'equivalence'));
}
export async function plan(dir,live=false){
  const {verify:predecessor}=await import("../cut-price/verify.mjs");
  const sample=read(dir,'lifecycle');
  const {binding,compiled,next}=await compile(pass);
  assert.deepEqual(binding,sample.binding);
  const emission=read(dir,'emission');
  const program=pass.derive(emission);
  assert.deepEqual(program,pass.derive());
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
  const payloads={source:sourceDigest()};
  function add(id,value,files){
    const sources=files.map(file=>[file,identity(readFileSync(file,'utf8'))]);
    payloads[id]=identity({value,sources});
  }
  add('provider',{baseline,seal:await predecessor('prism/cut-price')},['tools/cut-price/verify.mjs','tools/settle/lower.mjs']);
  add('frontier',{domain,emission,alternatives:program.alternatives},
    ['prism/obligations/cuts.mjs','tools/critical/lower.mjs','tools/frontier/verify.mjs','tools/cut-price/lower.mjs']);
  add('capacity',{grant,expression:expression()},['prism/obligations/support.mjs','tools/cut-price/grant.mjs']);
  add('visits',{program,checks:witness()},['prism/obligations/visits.mjs',
    'prism/obligations/linear.mjs','prism/linear-use/projection.json','tools/column-domain/lower.mjs',
    'tools/visit-price/lower.mjs','tools/browser-ranks.patch','src/prism/executable.mjs','src/prism/gather.mjs']);
  add('dispatch',{binding,prices:pass.prices(),dispatch:pass.dispatch(),worker:sample.worker},
    ['tools/visit-price/site.mjs','tools/arrival/site.mjs','src/prism/join-cost.mjs','src/prism/route-frontier.mjs']);
  add('lifecycle',{sample,withdrawal,stream},
    ['tools/visit-price/suite.mjs','tools/ready/suite.mjs','tools/ready/stream.mjs','tools/interleave/withdraw.mjs']);
  add('fresh',launches,['tools/visit-price/trial.mjs','tools/visit-price/measure.sh','tools/pins/trial.mjs',
    'tools/settle/trial.mjs','tools/arrival/trial.mjs','tools/probe-browser.mjs']);
  add('comparison',selection,
    ['tools/critical/observe.mjs','tools/settle/observe.mjs','tools/column-domain/settle.mjs','tools/column-domain/resolve.mjs',
      'bare-metal/context/system/algebra.mjs','prism/obligations/resolution.mjs','prism/obligations/learning.mjs','tools/cut-price/observe.mjs','tools/cut-price/settlement.mjs','tools/visit-price/observe.mjs']);
  add('delivery',site,['tools/visit-price/qualify.sh','tools/visit-price/verify.mjs',
    'tools/visit-price/report.mjs','test/browser-visit-price.test.mjs','test/browser-visit-price-receipt.test.mjs']);
  return {graph:envelope(payloads),selection};
}
export async function verify(dir,live=false){
  const {graph,selection}=await plan(dir,live);
  assert.deepEqual(graph,read(dir,'graph'));
  assert.deepEqual(read(dir,'selection'),selection);
  return check(graph,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='prepare'){
    writeRecord(join(dir,'site.json'),current());
    const {graph,selection}=await plan(dir,true);
    writeRecord(join(dir,'graph.json'),graph);
    writeRecord(join(dir,'selection.json'),selection);
  }else console.log(await verify(dir,true));
}
