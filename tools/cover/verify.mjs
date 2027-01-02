import pin from '../../prism/volume/pin.json' with {type:'json'};
import {verifyBrowser} from './browser.mjs';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {identity} from '../../src/prism/intent.mjs';
import {read,bound,runs,decide} from './decision.mjs';
import {check,writeRecord} from '../qualify-flows.mjs';
import {compile} from '../arrival/site.mjs';
import * as pass from '../settle/lower.mjs';
import {lower} from './site.mjs';
import {verifyPins} from '../pins/sample.mjs';
import {inspect} from '../package-source/verify.mjs';
import previous from '../../prism/linear-use/lifecycle.json' with {type:'json'};
import authority from '../../prism/package-source/equivalence.json' with {type:'json'};
import {envelope} from '../visit-price/receipt.mjs';

export function verifyCases(dir){
  const lifecycle=read(dir,'lifecycle');
  assert.deepEqual(Object.keys(lifecycle).sort(),Object.keys(previous.runs).sort());
  for(const [name,old] of Object.entries(previous.runs)){
    const row=lifecycle[name];
    for(const key of ['usage','scores'])assert.deepEqual(row[key],old[key]);
    assert(Number.isSafeInteger(row.sourceBytes)&&row.sourceBytes>=0);
    if(old.sourceBytes===0)assert.equal(row.sourceBytes,0);
  }
  const damage=read(dir,'damage'),gap=read(dir,'gap'),missing=read(dir,'missing');
  assert.equal(damage.reason,'Weight frame address mismatch');
  assert(damage.bytes>0);
  assert.equal(gap.reason,'Fixed extent identity mismatch');
  assert.equal(missing.reason,'Incomplete fixed cover');
  const withdraw=read(dir,'withdraw');
  assert.equal(withdraw.aborted,true);
  assert.equal(withdraw.queued,'AbortError');
  assert.equal(withdraw.outcome,'cancelled');
  assert.equal(withdraw.wasmSha256,previous.wasmSha256);
  assert.deepEqual(withdraw.worker,previous.worker);
  for(const key of ['usage','scores'])assert.deepEqual(withdraw[key],previous.runs.cold[key]);
  for(const pin of [withdraw.withdrawn,withdraw.survivor]){
    verifyPins(pin);
    assert(pin.operandPins>0);
  }
  const chat=read(dir,'chat');
  inspect(chat);
  return {damage,gap,missing,lifecycle,withdraw,chat};
}

export async function plan(dir){
  const protocol=bound(dir);
  const cover=read(dir,'cover'),layout=read(dir,'layout'),record=read(dir,'binding');
  const {compiled,binding}=await compile(pass);
  assert.deepEqual(binding,previous.binding);
  const derived=lower(compiled,layout,cover);
  assert.deepEqual(derived.binding,record);
  const initial=runs(dir,'initial'),confirmation=runs(dir,'confirm');
  const result=decide(initial,confirmation,record,cover);
  assert.deepEqual(result,read(dir,'decision'));
  const {damage,gap,missing,lifecycle,withdraw,chat}=verifyCases(dir);
  const browser=verifyBrowser(read(dir,'browser'),cover.key);
  const grant=read(dir,'grant');
  assert.deepEqual(grant.certificate,chat.certificate);
  assert.equal(grant.root,pin.root);
  assert.equal(grant.fileBytes,pin.volume.size+pin.catalogBytes+pin.headerBytes);
  assert.equal(grant.logicalBytes,pin.volume.bytes+pin.headerBytes);
  const files=['tools/image/check.mjs','tools/cover/browser.mjs','tools/worker-identity.mjs','tools/continuous/check-site.mjs','test/browser-cover.test.mjs','test/browser-cover-receipt.test.mjs',
    'tools/cover/qualify.sh','tools/cover/independent.sh','tools/cover/withdraw.mjs','tools/cover/verify.mjs',
    'tools/interleave/withdraw.mjs','tools/package-source/chat.mjs','tools/package-source/site.mjs',
    'src/prism/transport.mjs','tools/loader/directory.mjs','tools/extent-team/catalog.mjs'];
  const source=identity(files.map(path=>[path,identity(readFileSync(path,'utf8'))]));
  const parent=check(read('prism/package-source','graph'),authority);
  const selected=result.gate.eligible?record:binding;
  return envelope({source,provider:identity({parent,worker:previous.worker,wasm:previous.wasmSha256}),
    frontier:identity({cover,layout}),capacity:identity({record,damage,gap,missing}),
    visits:identity({lifecycle,withdraw}),dispatch:identity({protocol,initial}),
    lifecycle:identity({browser,grant,chat}),fresh:identity(confirmation),comparison:identity(result),
    delivery:identity({selected,gate:result.gate})});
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
