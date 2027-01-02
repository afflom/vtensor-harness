import {source,measurementSite} from '../package-source/history.mjs';
import {edge} from './lineage.mjs';
// Bind the selected arithmetic image to the established host contract.
// Historical workers and their verification inputs retain their addresses.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../../src/prism/intent.mjs';
import {issue,check,writeRecord} from '../qualify-flows.mjs';
import {current} from '../continuous/check-site.mjs';
import {verifyDelivery,embeddedWorker} from '../ready/verify.mjs';
import {compile} from '../arrival/site.mjs';
import * as pass from '../settle/lower.mjs';
import parent from '../../prism/settle/lifecycle.json' with {type:'json'};
import {verify as arithmetic} from './verify.mjs';
import {createHash} from 'node:crypto';
const read=(dir,key)=>JSON.parse(readFileSync(join(dir,key+'.json')));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function predecessor(dir){
  const blobs=read(dir,'assets'),site=read('prism/settle','site'),scripts=[];
  assert.deepEqual(Object.keys(blobs).sort(),Object.keys(site).sort());
  for(const [path,id] of Object.entries(blobs)){
    assert.match(id,/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
    const size=Number(execFileSync('git',['cat-file','-s',id]));
    const bytes=execFileSync('git',['cat-file','blob',id],{maxBuffer:size});
    assert.equal(bytes.length,size);
    assert.equal(sha(bytes),site[path]);
    if(path.endsWith('.js'))scripts.push(bytes.toString());
  }
  assert.equal(sha(embeddedWorker(scripts)),parent.worker.workerSha256);
  assert.deepEqual(Object.entries(site).filter(([p])=>p.endsWith('.wasm')).map(([,v])=>v),[parent.wasmSha256]);
  return {site,blobs};
}

export async function plan(dir,live=false){
  assert.deepEqual(read(dir,'lineage'),edge());
  const seal=arithmetic(dir),{decision,selection}=read(dir,'selection');
  assert(decision.eligible&&selection.promote);
  const sample=read(dir,'lifecycle');
  assert.equal(decision.selected,sample.wasmSha256);
  assert.equal(selection.combined.control,parent.wasmSha256);
  execFileSync(process.execPath,['tools/linear-use/lifecycle.mjs','replay',join(dir,'lifecycle.json')]);
  const {binding,compiled}=await compile(pass);
  assert.deepEqual(sample.binding,binding);
  const {stream,withdrawal,site}=await verifyDelivery(dir,false,sample,compiled,binding,
    pass.prelude,pass.prelude,parent,['Unbound transport receipt','Unbound proof result']);
  for(const key of ['usage','text','request'])assert.deepEqual(stream[key],read('prism/settle','stream')[key]);
  if(live){
    assert.deepEqual(measurementSite(),site);
    const next=await verifyDelivery('prism/package-source',true,sample,compiled,binding,
      pass.prelude,pass.prelude,parent,['Unbound transport receipt','Unbound proof result']);
    for(const key of ['usage','text','request'])assert.deepEqual(next.stream[key],stream[key]);
  }
  const steps=[];
  function add(id,requires,value,files){
    const inputs=files.map(path=>[path,source(path)]);
    steps.push({id,requires,payloadKappa:identity({value,inputs})});
  }
  add('selection',[],{seal,decision},['tools/linear-use/verify.mjs','prism/linear-use/equivalence.json']);
  add('host',[],{prior:predecessor(dir),binding},['tools/linear-use/lineage.mjs','prism/linear-use/lineage.json','tools/linear-use/archive.mjs','tools/linear-use/history.mjs',
    'prism/linear-use/predecessor.json','tools/settle/archive.mjs','tools/settle/lower.mjs','tools/arrival/site.mjs',
    ...Object.keys(read(dir,'predecessor')).sort()]);
  add('continuity',['selection','host'],sample,['tools/linear-use/lifecycle.mjs','tools/settle/suite.mjs',
    'tools/settle/observe.mjs','tools/ready/observe.mjs','tools/ready/suite.mjs']);
  add('delivery',['continuity'],{stream,withdrawal},['tools/ready/verify.mjs','tools/ready/stream.mjs',
    'tools/interleave/withdraw.mjs','tools/linear-use/deliver.sh']);
  add('pages',['delivery'],site,['tools/linear-use/delivery.mjs','tools/linear-use/seal.sh',
    'tools/continuous/check-site.mjs','pages/stage.sh','test/browser-linear-delivery.test.mjs']);
  return {action:'create',initialCredits:read(dir,'equivalence').checkpoint.credits,steps};
}
export async function verify(dir,live=false){
  return check(await plan(dir,live),read(dir,'delivery'));
}
if(import.meta.main){
  const [dir,action]=process.argv.slice(2);
  if(action==='issue'){
    writeRecord(join(dir,'site.json'),current());
    const graph=await plan(dir,true);
    const receipt=await issue(graph);
    check(graph,receipt);
    writeRecord(join(dir,'delivery.json'),receipt);
  }
  console.log(await verify(dir,true));
}
