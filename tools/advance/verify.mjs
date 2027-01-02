import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {envelope} from '../visit-price/receipt.mjs';
import {compile} from '../arrival/site.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {hash} from '../pins/lower.mjs';
import control from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import * as pass from './lower.mjs';
const {decide,protocol}=await import('./confirm.mjs');
const {report}=await import('./account.mjs');
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const digest=path=>identity(readFileSync(path,'utf8'));
const scripts=['account.mjs','lower.mjs','site.mjs','trial.mjs','suite.mjs','qualify.sh','measure.sh','confirm.sh',
  'confirm.mjs','observe.mjs','verify.mjs'];
const files=['prism/obligations/advance.mjs','prism/obligations/destination.mjs','tools/destination/lower.mjs','prism/obligations/demand.mjs',
  'prism/obligations/support.mjs','tools/pins/ingress.mjs','tools/pins/owner.mjs',
  'tools/settle/lower.mjs','tools/settle/trial.mjs','tools/arrival/site.mjs',
  'tools/column-domain/settle.mjs','tools/column-domain/resolve.mjs','tools/cut-price/observe.mjs',
  'test/browser-advance.test.mjs','test/browser-advance-receipt.test.mjs',
  ...scripts.map(name=>'tools/advance/'+name)];

export async function graph(dir){
  // The launch design and selection law are sealed upstream. Only the
  // bound stage, its indexed relation and the observable partition change.
  for(const name of ['site.mjs','suite.mjs','measure.sh','trial.mjs','confirm.sh','confirm.mjs','qualify.sh']){
    const previous=readFileSync('tools/destination/'+name,'utf8');
    const derived=previous.replaceAll('tools/destination/','tools/advance/')
      .replaceAll('obligations/destination.mjs','obligations/advance.mjs')
      .replaceAll('?destination','?advance').replaceAll("'destination'","'advance'");
    assert.equal(readFileSync('tools/advance/'+name,'utf8'),derived,name);
  }
  const sample=read(dir,'lifecycle');
  const {binding,compiled,next}=await compile(pass);
  assert.deepEqual(binding,sample.binding);
  const parent=check(read('prism/shell','graph'),read('prism/shell','equivalence'));
  const site=read('prism/shell','site');
  assert.deepEqual(read(dir,'site'),site);
  const worker=embeddedWorker(Object.keys(site).filter(p=>p.endsWith('.js')).map(p=>readFileSync(p,'utf8')));
  const prefix=await pass.prior();
  assert(worker.startsWith(prefix));
  assert.equal(hash(worker),control.worker.workerSha256);
  assert.equal(hash(next+worker.slice(prefix.length)),sample.worker.workerSha256);
  assert.equal(sample.wasmSha256,control.wasmSha256);
  const {stream,withdrawal}=await verifyDelivery(dir,false,sample,compiled,binding,pass.prelude,pass.prior,control);
  for(const k of ['usage','text','request'])assert.deepEqual(stream[k],read('prism/shell','stream')[k]);
  assert.deepEqual(read(dir,'protocol-graph'),protocol(dir));
  const prices=decide(dir);
  assert.deepEqual(prices,read(dir,'selection'));
  const balance=report(dir,prices);
  assert.deepEqual(balance,read(dir,'balance'));
  const launches=['forward','mirror'].flatMap(order=>['generation','prefill'].map(task=>{
    const filename=order+'-'+task+'.jsonl';
    return [filename,digest(join(dir,filename))];
  }));
  return envelope({
    source:identity(files.map(p=>[p,digest(p)])),
    provider:identity({parent,site,control:control.worker,wasm:control.wasmSha256}),
    frontier:identity(pass.plan),
    capacity:identity({allocator:pass.ingress(),owner:pass.team()}),
    visits:identity({worker:pass.worker(),transport:pass.transport()}),
    dispatch:identity({binding,worker:sample.worker}),
    lifecycle:identity({sample,withdrawal,stream}),
    fresh:prices.commitment,
    comparison:identity({prices,balance,launches}),
    delivery:identity({eligible:prices.gate.eligible,selected:prices.selected,baseline:control.worker})
  });
}
export async function verify(dir){
  const input=await graph(dir);
  assert.deepEqual(input,read(dir,'graph'));
  return check(input,read(dir,'equivalence'));
}
if(import.meta.main){
  const [dir,op]=process.argv.slice(2);
  if(op==='prepare'){
    writeRecord(join(dir,'balance.json'),report(dir,read(dir,'selection')));
    writeRecord(join(dir,'site.json'),read('prism/shell','site'));
    writeRecord(join(dir,'graph.json'),await graph(dir));
  }else console.log(await verify(dir));
}
